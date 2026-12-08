import type { Finding } from '../schema';
import { SLOT_DEFINITIONS, SLOT_IDS } from '../slots';
import type { PreScanResult } from './prescan';

function spansOverlap(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Merges verified AI findings (or deterministic fallback findings) with deterministic
 * vague-term and relative-deadline flags, then computes Missing items from the fixed
 * 12-slot decision taxonomy.
 */
export function computeSlotCoverage(
  prescan: PreScanResult,
  aiVerifiedFindings: Finding[] | null
): Finding[] {
  const findings: Finding[] = [];

  if (aiVerifiedFindings !== null) {
    findings.push(...aiVerifiedFindings);
  } else {
    findings.push(...prescan.deterministicConfirmed);
  }

  // Always include deterministic vague-term and relative-deadline flags unless already represented
  for (const ruleFlag of [...prescan.vagueFindings, ...prescan.relativeDeadlineFindings]) {
    const duplicate = findings.some(
      (f) =>
        f.slot === ruleFlag.slot &&
        f.status === 'unclear' &&
        f.quote &&
        ruleFlag.quote &&
        spansOverlap(f.quote, ruleFlag.quote)
    );
    if (!duplicate) {
      findings.push(ruleFlag);
    }
  }

  // Fixed 12-slot checklist: any slot not backed by a Confirmed or Unclear finding is Missing.
  // (Slots with only Unclear findings remain Unclear and still print "To be confirmed" in the brief.)
  for (const slotId of SLOT_IDS) {
    const hasConfirmedOrUnclear = findings.some(
      (f) => f.slot === slotId && (f.status === 'confirmed' || f.status === 'unclear')
    );

    if (!hasConfirmedOrUnclear) {
      const def = SLOT_DEFINITIONS[slotId];
      findings.push({
        id: `missing-${slotId}`,
        slot: slotId,
        status: 'missing',
        label: def.missingLabel,
        reason: def.missingReason,
        question: {
          text: def.defaultQuestion,
          priority: def.priority,
        },
        source: 'rules',
      });
    }
  }

  // Sort cleanly: Confirmed first, then Unclear, then Missing (preserving order within status)
  const order: Record<Finding['status'], number> = {
    confirmed: 0,
    unclear: 1,
    missing: 2,
  };

  return findings.sort((a, b) => order[a.status] - order[b.status]);
}
