import type { Quote } from '../schema';

function normalizeChar(ch: string): string {
  switch (ch) {
    case '\u2018':
    case '\u2019':
    case '\u201A':
      return "'";
    case '\u201C':
    case '\u201D':
    case '\u201E':
      return '"';
    case '\u2013':
    case '\u2014':
      return '-';
    case '\u00A0':
      return ' ';
    default:
      return ch;
  }
}

/**
 * Builds a normalized version of `text` (collapsing whitespace runs to a single space,
 * normalizing smart quotes/dashes, lowercasing) while tracking each normalized character's
 * original index in `text`.
 */
function buildNormalizedIndexMap(text: string): { norm: string; map: number[] } {
  const chars: string[] = [];
  const map: number[] = [];
  let prevSpace = true;

  for (let i = 0; i < text.length; i++) {
    const ch = normalizeChar(text[i]);
    const isSpace = /\s/.test(ch);
    if (isSpace) {
      if (!prevSpace) {
        chars.push(' ');
        map.push(i);
        prevSpace = true;
      }
    } else {
      const lower = ch.toLowerCase();
      for (let j = 0; j < lower.length; j++) {
        chars.push(lower[j]);
        map.push(i);
      }
      prevSpace = false;
    }
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    map.pop();
  }

  return { norm: chars.join(''), map };
}

function normalizeQuery(query: string): string {
  return query
    .split('')
    .map(normalizeChar)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Verifies that `proposedQuote` appears word-for-word in `originalText`
 * (allowing exact, case-insensitive, or whitespace/smart-quote-normalized matching).
 * Returns the exact slice and `[start, end]` offsets in `originalText`, or `null` if unverified.
 */
export function findVerifiedQuote(originalText: string, proposedQuote: string): Quote | null {
  const trimmed = proposedQuote.trim().replace(/^[“"']+|[”"']+$/g, '').trim();
  const candidates = [proposedQuote.trim(), trimmed].filter((c) => c.length > 0);

  for (const candidate of candidates) {
    const exactIdx = originalText.indexOf(candidate);
    if (exactIdx !== -1) {
      return {
        text: originalText.slice(exactIdx, exactIdx + candidate.length),
        start: exactIdx,
        end: exactIdx + candidate.length,
      };
    }
  }

  const lowerOriginal = originalText.toLowerCase();
  if (originalText.length === lowerOriginal.length) {
    for (const candidate of candidates) {
      const lowerCandidate = candidate.toLowerCase();
      if (candidate.length !== lowerCandidate.length) continue;
      const lowerIdx = lowerOriginal.indexOf(lowerCandidate);
      if (lowerIdx !== -1) {
        return {
          text: originalText.slice(lowerIdx, lowerIdx + candidate.length),
          start: lowerIdx,
          end: lowerIdx + candidate.length,
        };
      }
    }
  }

  const { norm, map } = buildNormalizedIndexMap(originalText);
  for (const candidate of candidates) {
    const normQuery = normalizeQuery(candidate);
    if (!normQuery) continue;
    const normIdx = norm.indexOf(normQuery);
    if (normIdx !== -1) {
      const start = map[normIdx];
      const lastNormIdx = normIdx + normQuery.length - 1;
      const end = map[lastNormIdx] + 1;
      return {
        text: originalText.slice(start, end),
        start,
        end,
      };
    }
  }

  return null;
}

export function normalizeInputText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').trim();
}
