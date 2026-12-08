import { RELATIVE_DEADLINE_PATTERNS, VAGUE_LEXICON } from '../lexicon';
import type { AIProposedItem, Finding } from '../schema';
import { SLOT_DEFINITIONS } from '../slots';
import { findVerifiedQuote } from './normalise';
import type { PreScanResult } from './prescan';

export interface VerificationResult {
  verifiedFindings: Finding[];
  droppedQuotes: number;
  downgradedQuotes: number;
}

function findMatchingVagueTerms(quoteText: string): (typeof VAGUE_LEXICON)[number][] {
  const matches: (typeof VAGUE_LEXICON)[number][] = [];
  for (const entry of VAGUE_LEXICON) {
    const regex = new RegExp(entry.pattern, 'i');
    if (regex.test(quoteText)) {
      matches.push(entry);
    }
  }
  return matches;
}

function isRelativeDeadline(quoteText: string): boolean {
  return RELATIVE_DEADLINE_PATTERNS.some((pattern) => {
    const regex = new RegExp(pattern.source, pattern.flags);
    return regex.test(quoteText);
  });
}

/**
 * Trust-by-construction verifier:
 * 1. Every Confirmed / Unclear item MUST match an exact substring in `originalText`.
 *    If not found -> DROPPED (never shown as Confirmed).
 * 2. If the AI marks a quote as `confirmed`, but the quote is a vague lexicon term
 *    or a relative/non-exact deadline -> DOWNGRADED to `unclear`.
 */
export function verifyAIItems(
  originalText: string,
  items: AIProposedItem[],
  prescan: PreScanResult
): VerificationResult {
  const verifiedFindings: Finding[] = [];
  let droppedQuotes = 0;
  let downgradedQuotes = 0;

  items.forEach((item, index) => {
    const quote = findVerifiedQuote(originalText, item.quote);
    if (!quote) {
      droppedQuotes += 1;
      return;
    }

    let status = item.proposedStatus;
    let label = item.label.trim();
    let reason = item.reason?.trim();
    let questionText = item.question?.trim();
    let priority: 1 | 2 | 3 = item.priority ?? SLOT_DEFINITIONS[item.slot].priority;

    if (status === 'confirmed') {
      // Check if quote is actually a vague term (e.g. "modern", "quickly")
      const vagueHits = findMatchingVagueTerms(quote.text);
      const wordCount = quote.text.trim().split(/\s+/).length;
      const slotMatch = vagueHits.find((hit) => hit.slot === item.slot);
      const vagueHit = slotMatch ?? (wordCount <= 4 ? vagueHits[0] : undefined);
      if (vagueHit) {
        status = 'unclear';
        downgradedQuotes += 1;
        label = vagueHit.label;
        reason = vagueHit.reason;
        questionText = vagueHit.question;
        priority = vagueHit.priority;
      } else if (item.slot === 'deadline' && isRelativeDeadline(quote.text)) {
        status = 'unclear';
        downgradedQuotes += 1;
        label = 'Deadline is not an exact date';
        reason = `"${quote.text}" does not specify an exact calendar date.`;
        questionText = `What is the exact launch date? (You mentioned "${quote.text}".)`;
        priority = 1;
      }
    }

    if (status === 'unclear') {
      const slotDef = SLOT_DEFINITIONS[item.slot];
      reason = reason || `The phrase "${quote.text}" is ambiguous and needs clarification.`;
      questionText = questionText || slotDef.defaultQuestion;
    }

    // Avoid duplicating a rule finding on the exact same slot & overlapping quote
    const overlapsExisting = verifiedFindings.some(
      (existing) =>
        existing.slot === item.slot &&
        existing.status === status &&
        existing.quote &&
        existing.quote.start < quote.end &&
        quote.start < existing.quote.end
    );
    if (overlapsExisting) return;

    // Also skip if prescan already produced a cleaner rule finding for this exact vague phrase
    const prescanDup =
      status === 'unclear' &&
      [...prescan.vagueFindings, ...prescan.relativeDeadlineFindings].some(
        (pf) =>
          pf.slot === item.slot &&
          pf.quote &&
          pf.quote.start <= quote.start &&
          pf.quote.end >= quote.end
      );
    if (prescanDup) return;

    verifiedFindings.push({
      id: `ai-${index + 1}`,
      slot: item.slot,
      status,
      label,
      quote,
      reason: status === 'unclear' ? reason : undefined,
      question:
        status === 'unclear' && questionText
          ? { text: questionText, priority }
          : undefined,
      source: 'ai',
    });
  });

  return {
    verifiedFindings,
    droppedQuotes,
    downgradedQuotes,
  };
}
