import { useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, FileSearch, Loader2, Lock, RotateCcw } from 'lucide-react';
import { MAX_REQUEST_CHARS, type AnalysisCounts, type Finding } from '@shared/schema';
import { SAMPLE_REQUESTS } from '../data/samples';

interface OriginalRequestPaneProps {
  requestText: string;
  onRequestTextChange: (text: string) => void;
  onAnalyze: (textOverride?: string) => void;
  isAnalyzing: boolean;
  hasAnalyzed: boolean;
  analyzedText: string;
  analysisVersion: number;
  findings: Finding[];
  counts: AnalysisCounts | null;
  selectedFindingId: string | null;
  onSelectFinding: (findingId: string) => void;
  errorMessage: string | null;
}

interface TextSegment {
  text: string;
  finding?: Finding;
}

function buildHighlightedSegments(text: string, findings: Finding[]): TextSegment[] {
  const quotedFindings = findings
    .filter(
      (f): f is Finding & { quote: NonNullable<Finding['quote']> } =>
        Boolean(f.quote) && f.status !== 'missing'
    )
    .sort((a, b) => {
      if (a.quote.start !== b.quote.start) return a.quote.start - b.quote.start;
      const aRank = a.status === 'confirmed' ? 0 : 1;
      const bRank = b.status === 'confirmed' ? 0 : 1;
      if (aRank !== bRank) return aRank - bRank;
      return a.quote.end - b.quote.end;
    });

  // Keep non-overlapping spans (if two overlap, keep the earlier / higher-signal one)
  const nonOverlapping: Array<Finding & { quote: NonNullable<Finding['quote']> }> = [];
  let cursor = 0;

  for (const finding of quotedFindings) {
    if (finding.quote.start < cursor) continue;
    if (finding.quote.end > text.length || finding.quote.start >= finding.quote.end) continue;
    nonOverlapping.push(finding);
    cursor = finding.quote.end;
  }

  const segments: TextSegment[] = [];
  let pos = 0;

  for (const finding of nonOverlapping) {
    if (finding.quote.start > pos) {
      segments.push({ text: text.slice(pos, finding.quote.start) });
    }
    segments.push({
      text: text.slice(finding.quote.start, finding.quote.end),
      finding,
    });
    pos = finding.quote.end;
  }

  if (pos < text.length) {
    segments.push({ text: text.slice(pos) });
  }

  return segments;
}

export function OriginalRequestPane({
  requestText,
  onRequestTextChange,
  onAnalyze,
  isAnalyzing,
  hasAnalyzed,
  analyzedText,
  analysisVersion,
  findings,
  counts,
  selectedFindingId,
  onSelectFinding,
  errorMessage,
}: OriginalRequestPaneProps) {
  const [isEditingInput, setIsEditingInput] = useState(!hasAnalyzed);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Switch to annotated viewer automatically whenever a new analysis completes (even on identical text)
  useEffect(() => {
    if (hasAnalyzed) {
      setIsEditingInput(false);
    } else {
      setIsEditingInput(true);
    }
  }, [hasAnalyzed, analysisVersion]);

  // On validation error, switch to editor view and focus textarea
  useEffect(() => {
    if (!errorMessage) return;
    setIsEditingInput(true);
    const rafId = requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [errorMessage]);

  // Scroll highlighted phrase into view when user selects a finding in Pane 2
  useEffect(() => {
    if (!selectedFindingId || isEditingInput) return;
    const el = highlightRefs.current[selectedFindingId];
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [selectedFindingId, isEditingInput]);

  const segments = useMemo(
    () => (hasAnalyzed ? buildHighlightedSegments(analyzedText, findings) : []),
    [hasAnalyzed, analyzedText, findings]
  );

  const charCount = requestText.length;
  const isOverLimit = charCount > MAX_REQUEST_CHARS;
  const isEmpty = requestText.trim().length === 0;
  const describedByIds = [
    errorMessage ? 'request-error' : null,
    'request-char-count',
    'request-privacy-note',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      aria-labelledby="pane-original-heading"
      className="flex min-w-0 flex-col rounded-lg border border-[#D6D0C4] bg-white shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D0C4] px-4 py-3">
        <h2
          id="pane-original-heading"
          className="text-xs font-semibold tracking-wider text-[#44403C] uppercase"
        >
          <span className="font-mono text-[#163A5F]">01</span> · Original Request
        </h2>
        {hasAnalyzed && (
          <button
            type="button"
            onClick={() => setIsEditingInput((prev) => !prev)}
            className="touch-target inline-flex min-h-8 items-center gap-1.5 rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE4]"
          >
            <Edit3 className="h-3.5 w-3.5 text-[#44403C]" aria-hidden="true" />
            {isEditingInput ? 'View highlights' : 'Edit text'}
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        {/* Sample request pills */}
        <div className="min-w-0">
          <p className="mb-1.5 text-xs font-medium text-[#44403C]">
            Try a sample client request:
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sample client requests">
            {SAMPLE_REQUESTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  onRequestTextChange(sample.text);
                  setIsEditingInput(true);
                  onAnalyze(sample.text);
                }}
                className="touch-target min-h-8 rounded border border-[#78716C] bg-[#FAF8F3] px-3 py-1 text-left text-xs font-semibold text-[#18181B] transition hover:border-[#163A5F] hover:bg-[#EFECE4]"
              >
                {sample.title}
              </button>
            ))}
          </div>
        </div>

        {/* Input editor or annotated highlight viewer */}
        {isEditingInput || !hasAnalyzed ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label htmlFor="client-request-input" className="sr-only">
              Paste client request message
            </label>
            <textarea
              ref={textareaRef}
              id="client-request-input"
              value={requestText}
              onChange={(e) => onRequestTextChange(e.target.value)}
              placeholder='Paste a client email, WhatsApp, or chat message here (e.g. "Hi, we need a modern website for our bakery, and we need it quickly...")'
              rows={5}
              aria-invalid={Boolean(errorMessage) || isOverLimit}
              aria-describedby={describedByIds}
              className={`w-full min-w-0 flex-1 resize-y rounded border bg-[#FAF8F3] p-3 text-sm leading-relaxed text-[#18181B] placeholder:text-[#57534E] focus:bg-white ${
                isOverLimit || errorMessage
                  ? 'border-[#BE123C]'
                  : 'border-[#78716C] focus:border-[#163A5F]'
              }`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                id="request-char-count"
                className={`font-mono tabular-nums ${
                  isOverLimit ? 'font-semibold text-[#881337]' : 'text-[#57534E]'
                }`}
              >
                {charCount.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()} chars
                {isOverLimit && ' — too long, please shorten before analyzing'}
              </span>
              {requestText.length > 0 && (
                <button
                  type="button"
                  onClick={() => onRequestTextChange('')}
                  className="touch-target inline-flex min-h-8 items-center gap-1 rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#44403C] hover:bg-[#EFECE4] hover:text-[#18181B]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div
              role="region"
              aria-labelledby="highlight-viewer-heading"
              className="min-w-0 rounded border border-[#D6D0C4] bg-[#FAF8F3] p-3.5 text-[15px] leading-7 text-[#18181B] whitespace-pre-wrap break-words"
            >
              <span id="highlight-viewer-heading" className="sr-only">
                Original request with highlighted quotes
              </span>
              {segments.map((seg, idx) => {
                if (!seg.finding) {
                  return <span key={idx}>{seg.text}</span>;
                }
                const isSelected = selectedFindingId === seg.finding.id;
                const colorClass =
                  seg.finding.status === 'confirmed'
                    ? 'bg-[#EBF7F0] text-[#14532D] decoration-[#15803D]'
                    : 'bg-[#FEF6E2] text-[#78350F] decoration-[#B45309]';

                return (
                  <button
                    key={`${seg.finding.id}-${idx}`}
                    ref={(el) => {
                      if (seg.finding) {
                        highlightRefs.current[seg.finding.id] = el;
                      }
                    }}
                    type="button"
                    onClick={() => seg.finding && onSelectFinding(seg.finding.id)}
                    aria-pressed={isSelected}
                    className={`proof-highlight inline rounded px-1 py-0.5 text-left underline decoration-2 underline-offset-2 transition ${colorClass} ${
                      isSelected
                        ? 'ring-2 ring-[#163A5F] ring-offset-1 font-medium'
                        : 'hover:brightness-95'
                    }`}
                  >
                    {seg.text}
                    <span className="sr-only">
                      {' '}
                      ({seg.finding.status}: {seg.finding.label})
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[#57534E]">
              Click any highlighted phrase to jump to its finding in the review board (or click a
              finding to highlight it here).
            </p>
          </div>
        )}

        {/* Summary counts */}
        {counts && hasAnalyzed && (
          <div
            role="group"
            aria-label="Finding summary counts"
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            <span className="inline-flex items-center gap-1 rounded border border-[#6EB88D] bg-[#EBF7F0] px-2.5 py-1 text-xs font-semibold text-[#14532D] tabular-nums">
              {counts.confirmed} Confirmed
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[#D99B26] bg-[#FEF6E2] px-2.5 py-1 text-xs font-semibold text-[#78350F] tabular-nums">
              {counts.unclear} Unclear
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[#DE7A8D] bg-[#FDF0F2] px-2.5 py-1 text-xs font-semibold text-[#881337] tabular-nums">
              {counts.missing} Missing
            </span>
          </div>
        )}

        {/* Error banner */}
        {errorMessage && (
          <div
            id="request-error"
            role="alert"
            className="rounded border border-[#DE7A8D] bg-[#FDF0F2] px-3 py-2 text-xs font-medium text-[#881337]"
          >
            {errorMessage}
          </div>
        )}

        {/* Primary Analyze CTA */}
        <button
          type="button"
          disabled={isAnalyzing}
          onClick={() => {
            if (isEmpty || isOverLimit) {
              setIsEditingInput(true);
              requestAnimationFrame(() => {
                textareaRef.current?.focus();
              });
            }
            onAnalyze();
          }}
          className="touch-target inline-flex min-h-10 w-full items-center justify-center gap-2 rounded bg-[#163A5F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0F2A46] disabled:cursor-not-allowed disabled:bg-[#D6D0C4] disabled:text-[#44403C] sm:w-auto sm:self-start"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
              Reviewing request...
            </>
          ) : (
            <>
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              {hasAnalyzed ? 'Re-review Request' : 'Review Request'}
            </>
          )}
        </button>

        {/* Privacy reminder */}
        <p
          id="request-privacy-note"
          className="flex items-start gap-1.5 text-xs leading-snug text-[#57534E]"
        >
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#57534E]" aria-hidden="true" />
          <span>
            Privacy: nothing is stored server-side. If AI extraction is enabled, text is sent to
            the AI provider; do not paste passwords, keys, or private customer data.
          </span>
        </p>
      </div>
    </section>
  );
}
