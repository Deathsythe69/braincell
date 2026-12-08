import type { VercelRequest, VercelResponse } from '@vercel/node';
import { AnalyzeRequestSchema } from '../shared/schema';
import { analyzeClientRequest } from './lib/extractor';
import { checkRateLimit } from './lib/rateLimit';

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST /api/analyze.' });
  }

  const rate = checkRateLimit(getClientIp(req));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    return res.status(429).json({
      error: `Rate limit exceeded. Please wait ${rate.retryAfterSeconds}s before analyzing another request.`,
    });
  }

  let body: unknown = req.body;
  if (typeof body === 'string') {
    try {
      body = body.trim() ? JSON.parse(body) : {};
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  }

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid request payload.';
    return res.status(400).json({ error: firstIssue });
  }

  try {
    const result = await analyzeClientRequest(parsed.data.text);
    return res.status(200).json(result);
  } catch {
    return res.status(500).json({
      error: 'Unexpected error while analyzing the request.',
    });
  }
}
