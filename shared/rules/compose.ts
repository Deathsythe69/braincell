import type {
  AnalysisCounts,
  BriefDraft,
  BriefField,
  ChecklistItem,
  Finding,
  PrioritizedQuestion,
} from '../schema';
import { SLOT_DEFINITIONS, SLOT_IDS } from '../slots';

const TO_BE_CONFIRMED = 'To be confirmed';

function cleanConfirmedLabel(label: string): string {
  // Strip common "Prefix: " labels like "Project type: " or "Feature: " for crisp brief display
  const colonIdx = label.indexOf(':');
  if (colonIdx > 0 && colonIdx < 24) {
    const rest = label.slice(colonIdx + 1).trim();
    if (rest.length > 0) {
      return rest.charAt(0).toUpperCase() + rest.slice(1);
    }
  }
  return label.trim();
}

/**
 * Pure deterministic template composer (no AI).
 * Enforces the core invariant:
 *   brief.fields ⊆ findings where status === 'confirmed'
 * Every slot without at least one Confirmed finding prints "To be confirmed".
 */
export function composeBrief(findings: Finding[]): BriefDraft {
  const confirmedBySlot = new Map<string, Finding[]>();

  for (const finding of findings) {
    if (finding.status !== 'confirmed') continue;
    const list = confirmedBySlot.get(finding.slot) ?? [];
    list.push(finding);
    confirmedBySlot.set(finding.slot, list);
  }

  // 1. Compose Brief Fields strictly from Confirmed findings
  const fields: BriefField[] = SLOT_IDS.map((slotId) => {
    const def = SLOT_DEFINITIONS[slotId];
    const confirmedItems = confirmedBySlot.get(slotId) ?? [];

    if (confirmedItems.length === 0) {
      return {
        slot: slotId,
        title: def.briefLabel,
        value: TO_BE_CONFIRMED,
        isConfirmed: false,
        findingIds: [],
      };
    }

    const combinedValue = Array.from(
      new Set(confirmedItems.map((item) => cleanConfirmedLabel(item.label)))
    ).join(', ');

    return {
      slot: slotId,
      title: def.briefLabel,
      value: combinedValue,
      isConfirmed: true,
      findingIds: confirmedItems.map((item) => item.id),
    };
  });

  // 2. Compose Checklist (confirmed deliverables first, then pending client items)
  const checklist: ChecklistItem[] = [];

  for (const finding of findings) {
    if (
      finding.status === 'confirmed' &&
      (finding.slot === 'features' ||
        finding.slot === 'design_branding' ||
        finding.slot === 'project_type' ||
        finding.slot === 'pages_screens')
    ) {
      checklist.push({
        id: `chk-${finding.id}`,
        text: `${cleanConfirmedLabel(finding.label)} built / delivered`,
        pendingClient: false,
        findingId: finding.id,
        checked: false,
      });
    }
  }

  for (const slotId of SLOT_IDS) {
    const hasConfirmed = (confirmedBySlot.get(slotId)?.length ?? 0) > 0;
    if (!hasConfirmed) {
      checklist.push({
        id: `chk-pending-${slotId}`,
        text: `${SLOT_DEFINITIONS[slotId].briefLabel} — pending client`,
        pendingClient: true,
        checked: false,
      });
    }
  }

  // 3. Compose Prioritized Client Questions (P1 -> P2 -> P3), deduplicated by slot
  const rawQuestions: PrioritizedQuestion[] = [];
  const seenPrompts = new Set<string>();

  for (const finding of findings) {
    if (finding.status === 'confirmed' || !finding.question) continue;
    const normPrompt = finding.question.text.trim().toLowerCase();
    if (seenPrompts.has(normPrompt)) continue;
    seenPrompts.add(normPrompt);

    rawQuestions.push({
      id: `q-${finding.id}`,
      slot: finding.slot,
      priority: finding.question.priority,
      text: finding.question.text.trim(),
      quoteText: finding.quote?.text,
      selected: false,
      findingId: finding.id,
    });
  }

  rawQuestions.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    // Prefer items with an explicit client quote (unclear) over generic missing items at the same priority
    const aHasQuote = a.quoteText ? 0 : 1;
    const bHasQuote = b.quoteText ? 0 : 1;
    return aHasQuote - bHasQuote;
  });

  // Select top 3 questions by default so the user can copy & send immediately
  const questions = rawQuestions.map((q, idx) => ({
    ...q,
    selected: idx < 3,
  }));

  return { fields, checklist, questions };
}

export function countFindings(findings: Finding[]): AnalysisCounts {
  let confirmed = 0;
  let unclear = 0;
  let missing = 0;

  for (const f of findings) {
    if (f.status === 'confirmed') confirmed += 1;
    else if (f.status === 'unclear') unclear += 1;
    else missing += 1;
  }

  return { confirmed, unclear, missing };
}

export function formatClientQuestionsMessage(
  questions: PrioritizedQuestion[],
  projectField?: BriefField
): string {
  if (questions.length === 0) {
    return 'No open client questions — all scope decisions are confirmed or resolved.';
  }

  const chosen = questions.filter((q) => q.selected);
  if (chosen.length === 0) {
    return '';
  }

  let projectPhrase = '';
  if (projectField && projectField.isConfirmed) {
    const val = projectField.value.trim();
    if (val) {
      const firstToken = val.split(/\s+/)[0];
      const preserveCase =
        /.[A-Z0-9]/.test(firstToken) || /[A-Za-z0-9]\.[A-Za-z0-9]/.test(firstToken);
      const formattedVal = preserveCase
        ? val
        : `${val.charAt(0).toLowerCase()}${val.slice(1)}`;
      projectPhrase = ` about the ${formattedVal}`;
    }
  }

  const lines = [
    `Hi! Thanks for reaching out${projectPhrase}.`,
    'Before I start, could you confirm a few things?',
    '',
    ...chosen.map((q, i) => `${i + 1}. ${q.text}`),
    '',
    'Once I have these I can send a clear scope.',
  ];

  return lines.join('\n');
}

export function formatBriefMarkdown(
  originalText: string,
  findings: Finding[],
  brief: BriefDraft
): string {
  const counts = countFindings(findings);
  const projectField = brief.fields.find((f) => f.slot === 'project_type');
  const replyMessage = formatClientQuestionsMessage(brief.questions, projectField);

  const lines: string[] = [
    '# BriefReady — Project Brief & Review',
    '',
    `Summary: **${counts.confirmed} Confirmed** · **${counts.unclear} Unclear** · **${counts.missing} Missing**`,
    '',
    '## Original Request',
    '',
    `> ${originalText.replace(/\n/g, '\n> ')}`,
    '',
    '## Editable Brief (Confirmed Details Only)',
    '',
    ...brief.fields.map((f) => `- **${f.title}:** ${f.value}`),
    '',
    '## Scope Checklist',
    '',
    ...brief.checklist.map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`),
    '',
    '## Prioritised Client Questions',
    '',
    ...(brief.questions.length > 0
      ? brief.questions.map((q, i) => `${i + 1}. **[P${q.priority}]** ${q.text}`)
      : ['_No open client questions._']),
    '',
    '## Ready-to-Send Client Reply',
    '',
    ...(replyMessage ? ['```text', replyMessage, '```'] : ['_No client questions selected._']),
    '',
    '## Review Breakdown',
    '',
    ...findings.map((f) => {
      const badge = f.status.toUpperCase();
      const quotePart = f.quote ? ` — "${f.quote.text}"` : '';
      const reasonPart = f.reason ? ` (${f.reason})` : '';
      return `- [${badge}] **${f.label}**${quotePart}${reasonPart}`;
    }),
    '',
  ];

  return lines.join('\n');
}
