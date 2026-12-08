import { RELATIVE_DEADLINE_PATTERNS, VAGUE_LEXICON } from '../lexicon';
import type { Finding } from '../schema';

export interface PreScanResult {
  vagueFindings: Finding[];
  relativeDeadlineFindings: Finding[];
  deterministicConfirmed: Finding[];
  detectedNumbersAndDates: string[];
}

function makeId(prefix: string, index: number): string {
  return `${prefix}-${index}`;
}

interface ExplicitPatternRule {
  id: string;
  slot: Finding['slot'];
  regex: RegExp;
  labelPrefix: string;
  stripPrefix?: RegExp;
}

const EXPLICIT_RULES: ExplicitPatternRule[] = [
  {
    id: 'project-type-for',
    slot: 'project_type',
    regex:
      /\b(?:website|web ?site|landing page|web ?app|mobile app|e-?commerce (?:store|site|website)|online store|portfolio(?: site)?|admin dashboard|dashboard|web portal|booking site)\s+for\s+(?:our|my|a|an|the)\s+[a-z0-9][a-z0-9 &'-]{1,40}?(?=[.,;!\n]|$|\s+(?:and|with|that|which|by|before|in|on|to|at|from|using)\b)/gi,
    labelPrefix: 'Project type: ',
  },
  {
    id: 'project-type-bare',
    slot: 'project_type',
    regex:
      /\b(?:e-?commerce (?:store|site|website)|online store|landing page|mobile app|web ?app|admin dashboard|portfolio website|company website|website|web ?site|logo design)\b/gi,
    labelPrefix: 'Project type: ',
  },
  {
    id: 'feature-known',
    slot: 'features',
    regex:
      /\b(?:online ordering|contact form|booking system|appointment booking|table reservation|shopping cart|cart and checkout|checkout|payment gateway|stripe integration|razorpay|card payments|user login|user authentication|sign up|admin panel|cms|blog|photo gallery|image gallery|newsletter|search bar|live chat|push notifications|analytics dashboard|dark mode|multi-language|inventory management|order tracking)\b/gi,
    labelPrefix: 'Feature: ',
  },
  {
    id: 'asset-known',
    slot: 'design_branding',
    regex:
      /\b(?:our logo|existing logo|company logo|brand guidelines|style guide|color palette|figma file|figma designs?|wireframes?)\b/gi,
    labelPrefix: 'Asset: ',
  },
  {
    id: 'pages-explicit-count',
    slot: 'pages_screens',
    regex: /\b\d{1,2}\s+(?:pages|screens|views)\b/gi,
    labelPrefix: 'Pages: ',
  },
  {
    id: 'pages-explicit-list',
    slot: 'pages_screens',
    regex:
      /\b(?:home|about|services|menu|products|pricing|gallery|portfolio|blog|faq|contact)\b(?:\s*,\s*(?:and\s+)?\b(?:home|about|services|menu|products|pricing|gallery|portfolio|blog|faq|contact)\b)+/gi,
    labelPrefix: 'Pages: ',
  },
  {
    id: 'content-provider-explicit',
    slot: 'content_provider',
    regex:
      /\b(?:we will provide|we'll provide|i will send|i'll send|we have|client provides|you will write|you'll write)\s+(?:all\s+)?(?:the\s+)?(?:text|copy|content|photos|images|menu|product details|descriptions)\b/gi,
    labelPrefix: 'Content provider: ',
  },
  {
    id: 'budget-explicit',
    slot: 'budget',
    regex:
      /(?:[$₹€£]\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?(?:\s*(?:[-–]|\bto\b)\s*[$₹€£]?\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?)?|\b(?:USD|INR|EUR|GBP)\s?\d[\d,]*(?:\.\d+)?(?:\s*[kKmM])?|\b\d[\d,]*(?:\.\d+)?\s*(?:USD|INR|rupees|dollars)\b)/gi,
    labelPrefix: 'Budget: ',
  },
  {
    id: 'deadline-exact-date',
    slot: 'deadline',
    regex:
      /\b(?:by\s+)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s+\d{4})?)\b/gi,
    labelPrefix: 'Deadline: ',
  },
  {
    id: 'platform-explicit',
    slot: 'platform_tech',
    regex:
      /\b(?:wordpress|shopify|webflow|wix|squarespace|next\.?js|react|vue|flutter|react native|ios and android|ios|android|woocommerce)\b/gi,
    labelPrefix: 'Platform / tech: ',
  },
  {
    id: 'hosting-explicit',
    slot: 'hosting_domain',
    regex:
      /\b(?:already have a domain|own the domain|host(?:ed|ing) on (?:vercel|netlify)|aws|hostinger|godaddy|namecheap|need domain and hosting|no domain yet)\b/gi,
    labelPrefix: 'Hosting & domain: ',
  },
  {
    id: 'revisions-explicit',
    slot: 'revisions_support',
    regex:
      /\b(?:\d+\s+(?:rounds?\s+of\s+)?revisions?|monthly maintenance|post-launch support)\b/gi,
    labelPrefix: 'Revisions & support: ',
  },
];

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

function isNegatedInLocalClause(
  text: string,
  rule: ExplicitPatternRule,
  verified: { text: string; start: number }
): boolean {
  // Keep explicit negative/need hosting phrases as valid hosting findings
  if (
    rule.slot === 'hosting_domain' &&
    /^(?:no domain yet|need domain and hosting)$/i.test(verified.text)
  ) {
    return false;
  }

  const windowStart = Math.max(0, verified.start - 48);
  let localPrefix = text.slice(windowStart, verified.start);

  // Truncate at the rightmost clause boundary punctuation
  const punctMatch = /[,.;!?\n]([^,.;!?\n]*)$/.exec(localPrefix);
  if (punctMatch) {
    localPrefix = punctMatch[1];
  }

  // Truncate at the rightmost local positive transition boundary
  // (Avoid treating "don't need a/an" or contrastive "instead of" as a positive transition)
  const transitionRegex =
    /\b(?:but|however|instead(?!\s+of\b)|just|only|we want|we need|(?:don['\u2019]t|do not|doesn['\u2019]t)\s+need\s+an?|(need\s+an?))\b/gi;
  let lastTransitionEnd = -1;
  let tMatch: RegExpExecArray | null;
  while ((tMatch = transitionRegex.exec(localPrefix)) !== null) {
    if (tMatch[1] || !/^(?:don['\u2019]t|do not|doesn['\u2019]t)\s+need/i.test(tMatch[0])) {
      lastTransitionEnd = tMatch.index + tMatch[0].length;
    }
  }
  if (lastTransitionEnd !== -1) {
    localPrefix = localPrefix.slice(lastTransitionEnd);
  }

  const negationCore =
    "(?:no|not|without|don['\\u2019]t|do not|doesn['\\u2019]t|haven['\\u2019]t|have no|lack|neither|never|instead of|rather than)";
  const fillerWords = '(?:have|want|need|use|got|include|require|to|for|a|an|the|any|our|my)';
  const directNegation = new RegExp(`\\b${negationCore}(?:\\s+${fillerWords}){0,5}\\s*$`, 'i');
  if (directNegation.test(localPrefix)) {
    return true;
  }

  // Also suppress items joined by "or"/"nor" after a negation in the same local clause
  const disjunctiveNegation = new RegExp(
    `\\b${negationCore}(?:\\s+${fillerWords}){0,5}\\s+[a-z0-9'\\u2019-]+(?:\\s+[a-z0-9'\\u2019-]+){0,3}\\s+(?:or|nor)(?:\\s+${fillerWords}){0,4}\\s*$`,
    'i'
  );
  return disjunctiveNegation.test(localPrefix);
}

/**
 * Scans raw normalized text deterministically for:
 * 1. Vague lexicon terms (e.g. "modern", "simple", "quickly", "ASAP")
 * 2. Relative / non-exact deadlines (e.g. "before Diwali", "next month")
 * 3. Explicit deterministic matches (for rules-only fallback and date/number hints)
 */
export function runPreScan(text: string): PreScanResult {
  const vagueFindings: Finding[] = [];
  const relativeDeadlineFindings: Finding[] = [];
  const deterministicConfirmed: Finding[] = [];
  const detectedNumbersAndDates: string[] = [];

  // 1. Vague-term lexicon scan
  let vagueIdx = 0;
  for (const entry of VAGUE_LEXICON) {
    const regex = new RegExp(entry.pattern, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const matchedText = match[0];
      const end = start + matchedText.length;

      // Avoid double-flagging a sub-phrase if a more specific vague entry already matched this span
      const alreadyCovered = vagueFindings.some(
        (existing) => existing.quote && overlaps(existing.quote, { start, end })
      );
      if (alreadyCovered) continue;

      vagueFindings.push({
        id: makeId('rule-vague', ++vagueIdx),
        slot: entry.slot,
        status: 'unclear',
        label: entry.label,
        quote: { text: matchedText, start, end },
        reason: entry.reason,
        question: { text: entry.question, priority: entry.priority },
        source: 'rules',
      });
    }
  }

  // 2. Relative / non-exact deadlines
  let relIdx = 0;
  for (const pattern of RELATIVE_DEADLINE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const matchedText = match[0];
      const end = start + matchedText.length;

      const alreadyCovered = relativeDeadlineFindings.some(
        (f) => f.quote && overlaps(f.quote, { start, end })
      );
      if (alreadyCovered) continue;

      detectedNumbersAndDates.push(matchedText);
      relativeDeadlineFindings.push({
        id: makeId('rule-deadline', ++relIdx),
        slot: 'deadline',
        status: 'unclear',
        label: 'Deadline is not an exact date',
        quote: { text: matchedText, start, end },
        reason: `"${matchedText}" is not a fixed calendar date, so launch timing remains ambiguous.`,
        question: {
          text: `What is the exact target launch date? (You mentioned "${matchedText}".)`,
          priority: 1,
        },
        source: 'rules',
      });
    }
  }

  // 3. Explicit deterministic matches (used in rules-only mode & sanity hints)
  let expIdx = 0;
  for (const rule of EXPLICIT_RULES) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const rawSlice = match[0];
      const verified = {
        text: rawSlice,
        start: match.index,
        end: match.index + rawSlice.length,
      };

      // Do not mark negated explicit phrases as Confirmed
      if (isNegatedInLocalClause(text, rule, verified)) continue;

      // Do not duplicate an overlapping span on the same slot
      const dupSameSlot = deterministicConfirmed.some(
        (f) => f.slot === rule.slot && f.quote && overlaps(f.quote, verified)
      );
      if (dupSameSlot) continue;

      // Avoid matching a vague word alone if vague scan covered it
      const coveredByVague = vagueFindings.some(
        (f) => f.slot === rule.slot && f.quote && overlaps(f.quote, verified)
      );
      if (coveredByVague) continue;

      if (rule.slot === 'budget' || rule.slot === 'deadline' || rule.slot === 'pages_screens') {
        detectedNumbersAndDates.push(verified.text);
      }

      const cleanDisplay = verified.text.charAt(0).toUpperCase() + verified.text.slice(1);
      deterministicConfirmed.push({
        id: makeId('rule-exp', ++expIdx),
        slot: rule.slot,
        status: 'confirmed',
        label: `${rule.labelPrefix}${cleanDisplay}`,
        quote: verified,
        source: 'rules',
      });
    }
  }

  return {
    vagueFindings,
    relativeDeadlineFindings,
    deterministicConfirmed,
    detectedNumbersAndDates: Array.from(new Set(detectedNumbersAndDates)),
  };
}
