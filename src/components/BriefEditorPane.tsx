import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, Download } from 'lucide-react';
import type { BriefDraft, Finding } from '@shared/schema';
import { SLOT_DEFINITIONS } from '@shared/slots';
import {
  formatBriefMarkdown,
  formatClientQuestionsMessage,
} from '@shared/rules/compose';

interface BriefEditorPaneProps {
  hasAnalyzed: boolean;
  analyzedText: string;
  findings: Finding[];
  brief: BriefDraft | null;
  onUpdateField: (slot: string, value: string) => void;
  onToggleChecklist: (id: string) => void;
  onToggleQuestion: (id: string) => void;
  onUpdateQuestionText: (id: string, text: string) => void;
}

const CORE_BRIEF_SLOTS = new Set([
  'project_type',
  'features',
  'pages_screens',
  'design_branding',
  'deadline',
  'content_provider',
  'budget',
]);

const PRIORITY_STYLES: Record<1 | 2 | 3, string> = {
  1: 'bg-[#FDF0F2] text-[#881337] border-[#DE7A8D]',
  2: 'bg-[#FEF6E2] text-[#78350F] border-[#D99B26]',
  3: 'bg-[#EFECE4] text-[#44403C] border-[#78716C]',
};

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none;';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function sanitizeSingleLine(value: string): string {
  return value.replace(/\r?\n+/g, ' ');
}

function syncFallbackHeight(el: HTMLTextAreaElement) {
  if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export function BriefEditorPane({
  hasAnalyzed,
  analyzedText,
  findings,
  brief,
  onUpdateField,
  onToggleChecklist,
  onToggleQuestion,
  onUpdateQuestionText,
}: BriefEditorPaneProps) {
  const [copiedTarget, setCopiedTarget] = useState<'questions' | 'brief' | 'checklist' | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [showAllFields, setShowAllFields] = useState(false);
  const [showAllChecklist, setShowAllChecklist] = useState(false);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLiveMsgRef = useRef('');

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const announceCopy = (msg: string) => {
    const next = msg === lastLiveMsgRef.current ? `${msg}\u00A0` : msg;
    lastLiveMsgRef.current = next;
    setLiveAnnouncement(next);
  };

  const copyText = async (
    target: 'questions' | 'brief' | 'checklist',
    label: string,
    text: string
  ) => {
    if (!text) return;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyError(null);

    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = legacyCopy(text);
      }
    } catch {
      ok = legacyCopy(text);
    }

    if (ok) {
      setCopiedTarget(target);
      announceCopy(`${label} copied to clipboard.`);
      copyTimerRef.current = setTimeout(() => {
        setCopiedTarget(null);
        setLiveAnnouncement('');
      }, 2000);
    } else {
      setCopiedTarget(null);
      const errMsg = `Could not copy ${label.toLowerCase()} automatically. Please select and copy manually.`;
      setCopyError(errMsg);
      announceCopy(errMsg);
      copyTimerRef.current = setTimeout(() => {
        setCopyError(null);
      }, 4000);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!brief) return;
    const md = formatBriefMarkdown(analyzedText, findings, brief);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'briefready-brief.md';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!hasAnalyzed || !brief) {
    return (
      <section
        aria-labelledby="pane-brief-heading"
        className="flex min-w-0 flex-col rounded-lg border border-[#D6D0C4] bg-white shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
      >
        <div className="flex items-center justify-between border-b border-[#D6D0C4] px-4 py-3">
          <h2
            id="pane-brief-heading"
            className="text-xs font-semibold tracking-wider text-[#44403C] uppercase"
          >
            <span className="font-mono text-[#163A5F]">03</span> · Brief &amp; Checklist
          </h2>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center p-5 text-center">
          <div className="w-full rounded border border-dashed border-[#78716C] bg-[#FAF8F3] p-6">
            <p className="text-sm font-semibold text-[#18181B]">
              Honest brief &amp; client questions
            </p>
            <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-[#57534E]">
              Confirmed items fill the brief automatically. Everything unconfirmed stays marked{' '}
              <span className="font-semibold text-[#78350F]">“To be confirmed”</span> until you get
              answers.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const projectField = brief.fields.find((f) => f.slot === 'project_type');
  const coreFields = brief.fields.filter((f) => f.isConfirmed || CORE_BRIEF_SLOTS.has(f.slot));
  const hiddenFieldCount = brief.fields.length - coreFields.length;
  const visibleFields = showAllFields ? brief.fields : coreFields;

  const visibleChecklist = showAllChecklist ? brief.checklist : brief.checklist.slice(0, 8);
  const hiddenChecklistCount = Math.max(0, brief.checklist.length - 8);

  const selectedQuestionsCount = brief.questions.filter((q) => q.selected).length;
  const readyMessage = formatClientQuestionsMessage(brief.questions, projectField);

  const handleCopyBrief = () => {
    const text = brief.fields.map((f) => `${f.title.toUpperCase()}: ${f.value}`).join('\n');
    void copyText('brief', 'Project brief', text);
  };

  const handleCopyChecklist = () => {
    const text = brief.checklist
      .map((c) => `[${c.checked ? 'x' : ' '}] ${c.text}`)
      .join('\n');
    void copyText('checklist', 'Scope checklist', text);
  };

  return (
    <section
      aria-labelledby="pane-brief-heading"
      className="flex min-w-0 flex-col rounded-lg border border-[#D6D0C4] bg-white shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D0C4] px-4 py-3">
        <h2
          id="pane-brief-heading"
          className="text-xs font-semibold tracking-wider text-[#44403C] uppercase"
        >
          <span className="font-mono text-[#163A5F]">03</span> · Brief &amp; Checklist
        </h2>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyBrief}
            aria-label="Copy project brief"
            className="touch-target inline-flex min-h-8 items-center gap-1 rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE4]"
          >
            {copiedTarget === 'brief' ? (
              <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#44403C]" aria-hidden="true" />
            )}
            {copiedTarget === 'brief' ? 'Copied' : 'Brief'}
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            aria-label="Download brief as Markdown"
            className="touch-target inline-flex min-h-8 items-center gap-1 rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE4]"
          >
            <Download className="h-3.5 w-3.5 text-[#44403C]" aria-hidden="true" />
            .md
          </button>
        </div>
      </div>

      {/* Screen-reader clipboard status announcer */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      <div className="min-w-0 flex-1 space-y-5 p-4">
        {copyError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded border border-[#DE7A8D] bg-[#FDF0F2] px-3 py-2 text-xs font-medium text-[#881337]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#BE123C]" aria-hidden="true" />
            <span>{copyError}</span>
          </div>
        )}

        {/* Editable Brief Fields */}
        <div className="min-w-0">
          <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-[#44403C] uppercase">
            Project Brief
          </h3>
          <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 sm:grid-cols-2">
            {visibleFields.map((field) => (
              <div key={field.slot} className="min-w-0 border-b border-dashed border-[#D6D0C4] pb-2">
                <label
                  htmlFor={`brief-field-${field.slot}`}
                  className="block font-mono text-[11px] font-semibold tracking-wider text-[#44403C] uppercase"
                >
                  {field.title}
                </label>
                <textarea
                  id={`brief-field-${field.slot}`}
                  rows={1}
                  value={field.value}
                  onChange={(e) => {
                    syncFallbackHeight(e.target);
                    onUpdateField(field.slot, sanitizeSingleLine(e.target.value));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      e.preventDefault();
                    }
                  }}
                  className={`auto-grow-field mt-1 rounded border border-[#78716C] bg-[#FAF8F3] px-2 py-1 text-[13px] font-medium leading-snug focus:bg-white ${
                    field.value.trim().toLowerCase() === 'to be confirmed'
                      ? 'text-[#78350F]'
                      : 'text-[#18181B]'
                  }`}
                />
              </div>
            ))}
          </div>

          {hiddenFieldCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllFields((prev) => !prev)}
              className="touch-target mt-2 inline-flex min-h-8 items-center rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#163A5F] hover:bg-[#EFECE4]"
            >
              {showAllFields
                ? 'Show core brief fields'
                : `Show all 12 decision slots (${hiddenFieldCount} more)`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Scope Checklist */}
          <div className="min-w-0 rounded border border-[#D6D0C4] bg-[#FAF8F3] p-3 lg:col-span-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#18181B]">Scope Checklist</h3>
            <button
              type="button"
              onClick={handleCopyChecklist}
              className="touch-target inline-flex min-h-8 items-center gap-1 rounded border border-[#78716C] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:bg-[#EFECE4]"
            >
              {copiedTarget === 'checklist' ? (
                <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#44403C]" aria-hidden="true" />
              )}
              {copiedTarget === 'checklist' ? 'Copied' : 'Copy checklist'}
            </button>
          </div>
          <ul className="space-y-1">
            {visibleChecklist.map((item) => (
              <li key={item.id} className="min-w-0">
                <label
                  htmlFor={`chk-${item.id}`}
                  className="touch-target-row flex min-h-8 cursor-pointer items-start gap-2.5 rounded px-1 py-1 text-xs hover:bg-[#EFECE4]/60"
                >
                  <input
                    id={`chk-${item.id}`}
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => onToggleChecklist(item.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#78716C]"
                  />
                  <span
                    className={`min-w-0 flex-1 leading-snug break-words ${
                      item.checked
                        ? 'text-[#57534E] line-through'
                        : item.pendingClient
                        ? 'text-[#44403C]'
                        : 'font-medium text-[#18181B]'
                    }`}
                  >
                    {item.text}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {brief.checklist.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllChecklist((prev) => !prev)}
              className="touch-target mt-2 inline-flex min-h-8 items-center rounded border border-[#78716C] bg-white px-2.5 py-1 text-xs font-medium text-[#163A5F] hover:bg-[#EFECE4]"
            >
              {showAllChecklist
                ? 'Show fewer checklist items'
                : `Show all checklist items (${hiddenChecklistCount} more)`}
            </button>
          )}
        </div>

        {/* Prioritised Questions to Send */}
        <div className="min-w-0 rounded border border-[#D6D0C4] bg-[#FAF8F3] p-3 lg:col-span-7">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-[#18181B]">
                Questions to send ({selectedQuestionsCount} of {brief.questions.length})
              </h3>
              <p className="text-[11px] text-[#57534E]">
                P1 blocks start · P2 affects estimate · P3 can wait
              </p>
            </div>
            <button
              type="button"
              disabled={selectedQuestionsCount === 0}
              onClick={() => void copyText('questions', 'Client reply', readyMessage)}
              className="touch-target inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded bg-[#163A5F] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0F2A46] disabled:cursor-not-allowed disabled:bg-[#D6D0C4] disabled:text-[#44403C]"
            >
              {copiedTarget === 'questions' ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy reply
                </>
              )}
            </button>
          </div>

          {brief.questions.length === 0 ? (
            <div className="rounded border border-[#6EB88D] bg-[#EBF7F0] p-3 text-xs font-medium text-[#14532D]">
              No open client questions — all scope decisions are confirmed or resolved.
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                {brief.questions.map((q, index) => {
                  const slotLabel = SLOT_DEFINITIONS[q.slot].briefLabel;
                  return (
                    <li
                      key={q.id}
                      className="flex min-w-0 items-start gap-2 rounded border border-[#D6D0C4] bg-white p-2"
                    >
                      <label
                        htmlFor={`q-select-${q.id}`}
                        className="touch-target flex min-h-8 min-w-8 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-[#FAF8F3]"
                      >
                        <input
                          id={`q-select-${q.id}`}
                          type="checkbox"
                          aria-label={`Question ${index + 1} of ${brief.questions.length}: Include P${q.priority} question for ${slotLabel}`}
                          checked={q.selected}
                          onChange={() => onToggleQuestion(q.id)}
                          className="h-4 w-4 rounded border-[#78716C]"
                        />
                      </label>
                      <span
                        className={`mt-1.5 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          PRIORITY_STYLES[q.priority]
                        }`}
                      >
                        P{q.priority}
                      </span>
                      <div className="min-w-0 flex-1">
                        <textarea
                          rows={2}
                          aria-label={`Question ${index + 1} of ${brief.questions.length}: Edit P${q.priority} question for ${slotLabel}`}
                          value={q.text}
                          onChange={(e) => {
                            syncFallbackHeight(e.target);
                            onUpdateQuestionText(q.id, sanitizeSingleLine(e.target.value));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                              e.preventDefault();
                            }
                          }}
                          className="auto-grow-field rounded border border-[#78716C] bg-[#FAF8F3] px-2 py-1 text-xs leading-snug text-[#18181B] focus:bg-white"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>

              {selectedQuestionsCount === 0 ? (
                <div className="mt-3 rounded border border-[#D99B26] bg-[#FEF6E2] p-2.5 text-xs font-medium text-[#78350F]">
                  No questions selected — check at least one question above to include in the client
                  reply.
                </div>
              ) : (
                <div className="mt-3 min-w-0 rounded border border-[#D6D0C4] bg-white p-2.5">
                  <p className="mb-1 font-mono text-[11px] font-semibold tracking-wider text-[#44403C] uppercase">
                    Ready-to-send client message preview
                  </p>
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#18181B]">
                    {readyMessage}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
        </div>
      </div>
    </section>
  );
}
