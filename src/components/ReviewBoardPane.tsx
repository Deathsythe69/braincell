import { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import type { Finding, Status } from '@shared/schema';
import { SLOT_DEFINITIONS } from '@shared/slots';
import { StatusBadge } from './StatusBadge';

export type FindingPatch = Partial<Pick<Finding, 'label' | 'status' | 'reason' | 'question'>>;

interface ReviewBoardPaneProps {
  findings: Finding[];
  hasAnalyzed: boolean;
  analysisVersion: number;
  selectedFindingId: string | null;
  onSelectFinding: (findingId: string) => void;
  onUpdateFinding: (id: string, patch: FindingPatch) => void;
  onDeleteFinding: (id: string) => void;
}

export function ReviewBoardPane({
  findings,
  hasAnalyzed,
  analysisVersion,
  selectedFindingId,
  onSelectFinding,
  onUpdateFinding,
  onDeleteFinding,
}: ReviewBoardPaneProps) {
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftStatus, setDraftStatus] = useState<Status>('confirmed');
  const [editError, setEditError] = useState<string | null>(null);

  const cardRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const editButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const filterTabRefs = useRef<Record<'all' | Status, HTMLButtonElement | null>>({
    all: null,
    confirmed: null,
    unclear: null,
    missing: null,
  });
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const restoreFocusIdRef = useRef<string | null>(null);
  const restoreFocusToFilterRef = useRef(false);
  const prevSelectedRef = useRef<string | null>(null);

  // Clear inline editing state whenever a new analysis completes or workspace resets
  useEffect(() => {
    setEditingId(null);
    setEditError(null);
    restoreFocusIdRef.current = null;
    restoreFocusToFilterRef.current = false;
  }, [analysisVersion]);

  // Auto-unfilter when a newly selected finding is hidden by the active filter
  useEffect(() => {
    if (!selectedFindingId) {
      prevSelectedRef.current = null;
      return;
    }
    const selectionChanged = prevSelectedRef.current !== selectedFindingId;
    prevSelectedRef.current = selectedFindingId;
    if (selectionChanged) {
      const target = findings.find((f) => f.id === selectedFindingId);
      if (target && filter !== 'all' && target.status !== filter) {
        setFilter('all');
      }
    }
  }, [selectedFindingId, findings, filter]);

  // Scroll selected finding card into view (respecting prefers-reduced-motion)
  useEffect(() => {
    if (!selectedFindingId) return;
    const el = cardRefs.current[selectedFindingId];
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [selectedFindingId, filter]);

  // Focus edit input when entering edit mode, and restore focus to Edit button or filter tab when exiting
  useEffect(() => {
    if (editingId) {
      const rafId = requestAnimationFrame(() => {
        editInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(rafId);
    } else if (restoreFocusToFilterRef.current) {
      restoreFocusToFilterRef.current = false;
      restoreFocusIdRef.current = null;
      const activeFilter = filter;
      const rafId = requestAnimationFrame(() => {
        filterTabRefs.current[activeFilter]?.focus();
      });
      return () => cancelAnimationFrame(rafId);
    } else if (restoreFocusIdRef.current) {
      const targetId = restoreFocusIdRef.current;
      restoreFocusIdRef.current = null;
      const activeFilter = filter;
      const rafId = requestAnimationFrame(() => {
        const btn = editButtonRefs.current[targetId];
        if (btn) {
          btn.focus();
        } else {
          filterTabRefs.current[activeFilter]?.focus();
        }
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [editingId, filter]);

  const filtered =
    filter === 'all' ? findings : findings.filter((f) => f.status === filter);

  const startEdit = (f: Finding) => {
    setEditingId(f.id);
    setDraftLabel(f.label);
    setDraftStatus(f.status);
    setEditError(null);
  };

  const cancelEdit = (id: string) => {
    restoreFocusToFilterRef.current = false;
    restoreFocusIdRef.current = id;
    setEditError(null);
    setEditingId(null);
  };

  const saveEdit = (f: Finding) => {
    const trimmed = draftLabel.trim();
    if (!trimmed) {
      setEditError('Finding label cannot be empty.');
      editInputRef.current?.focus();
      return;
    }

    // Never allow promoting a finding without a verified quote to Confirmed
    const nextStatus: Status =
      draftStatus === 'confirmed' && !f.quote ? 'unclear' : draftStatus;

    const patch: FindingPatch = {
      label: trimmed,
      status: nextStatus,
    };

    if (nextStatus === 'confirmed') {
      patch.reason = undefined;
      patch.question = undefined;
    } else {
      const slotDef = SLOT_DEFINITIONS[f.slot];
      if (!f.reason) {
        patch.reason = slotDef.missingReason;
      }
      if (!f.question) {
        patch.question = {
          text: slotDef.defaultQuestion,
          priority: slotDef.priority,
        };
      }
    }

    if (filter !== 'all' && nextStatus !== filter) {
      const currentIdx = filtered.findIndex((item) => item.id === f.id);
      const nextVisible = filtered[currentIdx + 1] ?? filtered[currentIdx - 1];
      if (nextVisible) {
        restoreFocusIdRef.current = nextVisible.id;
        restoreFocusToFilterRef.current = false;
      } else {
        restoreFocusIdRef.current = null;
        restoreFocusToFilterRef.current = true;
      }
    } else {
      restoreFocusIdRef.current = f.id;
      restoreFocusToFilterRef.current = false;
    }

    onUpdateFinding(f.id, patch);
    setEditError(null);
    setEditingId(null);
  };

  return (
    <section
      aria-labelledby="pane-review-heading"
      className="flex min-w-0 flex-col rounded-lg border border-[#D6D0C4] bg-white shadow-[0_1px_2px_rgba(24,24,27,0.05)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6D0C4] px-4 py-3">
        <h2
          id="pane-review-heading"
          className="text-xs font-semibold tracking-wider text-[#44403C] uppercase"
        >
          <span className="font-mono text-[#163A5F]">02</span> · Review
        </h2>
        {hasAnalyzed && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter findings">
            {(['all', 'confirmed', 'unclear', 'missing'] as const).map((tab) => (
              <button
                key={tab}
                ref={(el) => {
                  filterTabRefs.current[tab] = el;
                }}
                type="button"
                onClick={() => setFilter(tab)}
                aria-pressed={filter === tab}
                className={`touch-target min-h-8 rounded border px-2.5 py-1 text-xs font-medium capitalize transition ${
                  filter === tab
                    ? 'border-[#163A5F] bg-[#163A5F] text-white'
                    : 'border-[#78716C] bg-[#FAF8F3] text-[#18181B] hover:bg-[#EFECE4]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 p-4">
        {!hasAnalyzed ? (
          <div className="flex min-h-[140px] flex-col items-center justify-center rounded border border-dashed border-[#78716C] bg-[#FAF8F3] p-6 text-center">
            <p className="text-sm font-semibold text-[#18181B]">
              Evidence-first review appears here
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#57534E]">
              Every Confirmed or Unclear item must carry an exact quote from the client request.
              All 12 standard decision slots are checked so nothing slips through silently.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-[#57534E]">
            No findings match this filter.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2" aria-label="Review findings">
            {filtered.map((finding) => {
              const isSelected = selectedFindingId === finding.id;
              const isEditing = editingId === finding.id;
              const slotName = SLOT_DEFINITIONS[finding.slot].briefLabel;
              const editErrorId = `edit-error-${finding.id}`;

              return (
                <li
                  key={finding.id}
                  ref={(el) => {
                    cardRefs.current[finding.id] = el;
                  }}
                  className={`min-w-0 rounded border p-3 transition ${
                    isSelected
                      ? 'border-[#163A5F] bg-[#FAF8F3] ring-1 ring-[#163A5F]'
                      : 'border-[#D6D0C4] bg-white hover:border-[#78716C]'
                  }`}
                >
                  {isEditing ? (
                    <div
                      className="min-w-0 space-y-2"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEdit(finding.id);
                        }
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <label htmlFor={`edit-status-${finding.id}`} className="sr-only">
                            Finding status for {slotName}
                          </label>
                          <select
                            id={`edit-status-${finding.id}`}
                            value={draftStatus}
                            onChange={(e) => setDraftStatus(e.target.value as Status)}
                            className="touch-target min-h-8 rounded border border-[#78716C] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B]"
                          >
                            {finding.quote && <option value="confirmed">Confirmed</option>}
                            <option value="unclear">Unclear</option>
                            <option value="missing">Missing</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => saveEdit(finding)}
                            aria-label={`Save finding: ${slotName}`}
                            className="touch-target inline-flex min-h-8 min-w-8 items-center justify-center rounded border border-[#163A5F] bg-[#163A5F] p-1.5 text-white hover:bg-[#0F2A46]"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => cancelEdit(finding.id)}
                            aria-label={`Cancel editing: ${slotName}`}
                            className="touch-target inline-flex min-h-8 min-w-8 items-center justify-center rounded border border-[#78716C] bg-[#FAF8F3] p-1.5 text-[#18181B] hover:bg-[#EFECE4]"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <label htmlFor={`edit-label-${finding.id}`} className="sr-only">
                          Finding label for {slotName}
                        </label>
                        <input
                          ref={editInputRef}
                          id={`edit-label-${finding.id}`}
                          type="text"
                          value={draftLabel}
                          aria-invalid={Boolean(editError)}
                          aria-describedby={editError ? editErrorId : undefined}
                          onChange={(e) => {
                            setDraftLabel(e.target.value);
                            if (editError && e.target.value.trim().length > 0) {
                              setEditError(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                              e.preventDefault();
                              saveEdit(finding);
                            }
                          }}
                          className={`min-h-8 w-full min-w-0 rounded border bg-white px-2.5 py-1.5 text-xs text-[#18181B] ${
                            editError ? 'border-[#BE123C]' : 'border-[#78716C]'
                          }`}
                        />
                        {editError && (
                          <p
                            id={editErrorId}
                            role="alert"
                            className="mt-1 text-xs font-medium text-[#881337]"
                          >
                            {editError}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectFinding(finding.id)}
                        aria-pressed={isSelected}
                        className="min-w-0 flex-1 rounded text-left break-words"
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={finding.status} compact />
                          <span className="font-mono text-[11px] font-medium text-[#57534E]">
                            {slotName}
                          </span>
                        </span>
                        <span className="mt-1.5 block text-[13px] font-semibold leading-snug text-[#18181B]">
                          {finding.label}
                        </span>
                        {finding.quote && (
                          <span className="mt-1 block font-mono text-xs text-[#44403C] break-words">
                            “{finding.quote.text}”
                          </span>
                        )}
                        {finding.reason && (
                          <span className="mt-1 block text-xs leading-relaxed text-[#57534E]">
                            {finding.reason}
                          </span>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          ref={(el) => {
                            editButtonRefs.current[finding.id] = el;
                          }}
                          type="button"
                          onClick={() => startEdit(finding)}
                          aria-label={`Edit ${finding.label}`}
                          title="Edit finding"
                          className="touch-target inline-flex min-h-8 min-w-8 items-center justify-center rounded border border-[#D6D0C4] bg-[#FAF8F3] p-1.5 text-[#44403C] transition hover:border-[#78716C] hover:bg-[#EFECE4] hover:text-[#18181B]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFinding(finding.id)}
                          aria-label={`Delete ${finding.label}`}
                          title="Delete finding"
                          className="touch-target inline-flex min-h-8 min-w-8 items-center justify-center rounded border border-[#D6D0C4] bg-[#FAF8F3] p-1.5 text-[#44403C] transition hover:border-[#DE7A8D] hover:bg-[#FDF0F2] hover:text-[#881337]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
