import type { AIProposedItem, AnalysisMode, AnalyzeResponse } from '../schema';
import { composeBrief, countFindings } from './compose';
import { computeSlotCoverage } from './coverage';
import { normalizeInputText } from './normalise';
import { runPreScan } from './prescan';
import { verifyAIItems } from './verifier';

export { composeBrief, countFindings, formatBriefMarkdown, formatClientQuestionsMessage } from './compose';
export { computeSlotCoverage } from './coverage';
export { findVerifiedQuote, normalizeInputText } from './normalise';
export { runPreScan } from './prescan';
export { verifyAIItems } from './verifier';

export interface AnalyzePipelineInput {
  rawText: string;
  aiItems: AIProposedItem[] | null;
  mode: AnalysisMode;
  notice?: string;
  startedAtMs?: number;
}

/**
 * Runs the complete deterministic pipeline:
 * 1. Normalise input
 * 2. Pre-scan (vague-term lexicon, relative deadlines, explicit rules)
 * 3. Verify AI items (quote-or-nothing + downgrade vague/non-exact)
 * 4. Compute 12-slot coverage (Missing from fixed list)
 * 5. Compose Brief, Checklist, and Prioritised Questions (no AI)
 */
export function runDeterministicPipeline({
  rawText,
  aiItems,
  mode,
  notice,
  startedAtMs = Date.now(),
}: AnalyzePipelineInput): AnalyzeResponse {
  const text = normalizeInputText(rawText);
  const prescan = runPreScan(text);

  let droppedQuotes = 0;
  let downgradedQuotes = 0;
  let verifiedAI = null;

  if (aiItems !== null) {
    const verification = verifyAIItems(text, aiItems, prescan);
    verifiedAI = verification.verifiedFindings;
    droppedQuotes = verification.droppedQuotes;
    downgradedQuotes = verification.downgradedQuotes;
  }

  const findings = computeSlotCoverage(prescan, verifiedAI);
  const brief = composeBrief(findings);
  const counts = countFindings(findings);

  return {
    mode,
    notice,
    findings,
    brief,
    counts,
    stats: {
      charCount: text.length,
      durationMs: Math.max(1, Date.now() - startedAtMs),
      droppedQuotes,
      downgradedQuotes,
    },
  };
}
