import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { AnalyzeRequestSchema } from './shared/schema';
import { analyzeClientRequest } from './api/lib/extractor';
import { checkRateLimit } from './api/lib/rateLimit';

// Load local .env if present (Node 20.12+/22+/24+)
const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // ignore invalid .env
  }
}

const MAX_BODY_BYTES = 64 * 1024;

function handleAnalyzeMiddleware(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed. Use POST /api/analyze.' }));
    return;
  }

  const ip = req.socket?.remoteAddress || '127.0.0.1';
  const rate = checkRateLimit(ip);
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.statusCode = 429;
    res.end(
      JSON.stringify({
        error: `Rate limit exceeded. Please wait ${rate.retryAfterSeconds}s before analyzing another request.`,
      })
    );
    return;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer | string) => {
    if (aborted) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      aborted = true;
      if (!res.writableEnded) {
        res.writeHead(413, { Connection: 'close' });
        res.end(JSON.stringify({ error: 'Request body too large (maximum 64 KB).' }));
      }
      req.destroy();
      return;
    }
    chunks.push(buf);
  });

  req.on('error', () => {
    if (aborted) return;
    aborted = true;
    if (!res.writableEnded) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Failed to read request body.' }));
    }
  });

  req.on('end', async () => {
    if (aborted || res.writableEnded) return;

    let jsonBody: unknown;
    try {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      jsonBody = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
      return;
    }

    const parsed = AnalyzeRequestSchema.safeParse(jsonBody);
    if (!parsed.success) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error: parsed.error.issues[0]?.message ?? 'Invalid request payload.',
        })
      );
      return;
    }

    try {
      const result = await analyzeClientRequest(parsed.data.text);
      if (!res.writableEnded) {
        res.statusCode = 200;
        res.end(JSON.stringify(result));
      }
    } catch {
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.end(
          JSON.stringify({
            error: 'Unexpected error while analyzing the request.',
          })
        );
      }
    }
  });
}

function localAnalyzeApiPlugin(): Plugin {
  return {
    name: 'briefready-local-api',
    configureServer(server) {
      server.middlewares.use('/api/analyze', handleAnalyzeMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/analyze', handleAnalyzeMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localAnalyzeApiPlugin()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@shared': resolve(__dirname, 'shared'),
    },
  },
});
