import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import {
  FindingSchema,
  MAX_REQUEST_CHARS,
  type AnalysisCounts,
  type AnalysisMode,
  type AnalyzeResponse,
  type BriefDraft,
  type Finding,
} from '@shared/schema';
import { SlotIdSchema, type SlotId } from '@shared/slots';
import {
  composeBrief,
  countFindings,
  normalizeInputText,
  runDeterministicPipeline,
} from '@shared/rules';
import { BriefEditorPane } from './components/BriefEditorPane';
import { OriginalRequestPane } from './components/OriginalRequestPane';
import { ReviewBoardPane, type FindingPatch } from './components/ReviewBoardPane';

const STORAGE_KEY = 'briefready_draft_v1';

interface SavedDraftState {
  requestText: string;
  analyzedText: string;
  findings: Finding[];
  brief: BriefDraft;
  counts: AnalysisCounts;
  mode: AnalysisMode;
  notice?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isValidSavedDraft(raw: unknown): raw is SavedDraftState {
  if (!isPlainObject(raw)) return false;
  if (typeof raw.requestText !== 'string' || typeof raw.analyzedText !== 'string') return false;
  if (raw.mode !== 'ai+rules' && raw.mode !== 'rules-only') return false;
  if (raw.notice !== undefined && typeof raw.notice !== 'string') return false;

  if (!isPlainObject(raw.counts)) return false;
  if (
    !isNonNegativeInt(raw.counts.confirmed) ||
    !isNonNegativeInt(raw.counts.unclear) ||
    !isNonNegativeInt(raw.counts.missing)
  ) {
    return false;
  }

  if (!Array.isArray(raw.findings)) return false;
  for (const item of raw.findings) {
    if (!FindingSchema.safeParse(item).success) return false;
  }

  if (!isPlainObject(raw.brief)) return false;
  const { fields, checklist, questions } = raw.brief;
  if (!Array.isArray(fields) || !Array.isArray(checklist) || !Array.isArray(questions)) {
    return false;
  }

  for (const f of fields) {
    if (!isPlainObject(f)) return false;
    if (!SlotIdSchema.safeParse(f.slot).success) return false;
    if (typeof f.title !== 'string' || typeof f.value !== 'string') return false;
    if (typeof f.isConfirmed !== 'boolean') return false;
    if (!Array.isArray(f.findingIds) || !f.findingIds.every((id) => typeof id === 'string')) {
      return false;
    }
  }

  for (const c of checklist) {
    if (!isPlainObject(c)) return false;
    if (typeof c.id !== 'string' || typeof c.text !== 'string') return false;
    if (typeof c.pendingClient !== 'boolean' || typeof c.checked !== 'boolean') return false;
    if (c.findingId !== undefined && typeof c.findingId !== 'string') return false;
  }

  for (const q of questions) {
    if (!isPlainObject(q)) return false;
    if (typeof q.id !== 'string' || typeof q.text !== 'string' || typeof q.findingId !== 'string') {
      return false;
    }
    if (!SlotIdSchema.safeParse(q.slot).success) return false;
    if (q.priority !== 1 && q.priority !== 2 && q.priority !== 3) return false;
    if (typeof q.selected !== 'boolean') return false;
    if (q.quoteText !== undefined && typeof q.quoteText !== 'string') return false;
  }

  return true;
}

function reconcileBrief(
  nextFindings: Finding[],
  prevFindings: Finding[],
  prevBrief: BriefDraft | null,
  activeEditedSlots: Set<SlotId>
): BriefDraft {
  const composed = composeBrief(nextFindings);
  if (!prevBrief) return composed;

  const prevFieldMap = new Map(prevBrief.fields.map((f) => [f.slot, f]));
  const prevChecklistMap = new Map(prevBrief.checklist.map((c) => [c.id, c]));
  const prevQuestionMap = new Map(prevBrief.questions.map((q) => [q.id, q]));
  const prevFindingMap = new Map(prevFindings.map((f) => [f.id, f]));
  const nextFindingMap = new Map(nextFindings.map((f) => [f.id, f]));

  const fields = composed.fields.map((field) => {
    if (activeEditedSlots.has(field.slot)) {
      const prevField = prevFieldMap.get(field.slot);
      if (prevField) return prevField;
    }
    return field;
  });

  const checklist = composed.checklist.map((item) => {
    const prevItem = prevChecklistMap.get(item.id);
    return prevItem ? { ...item, checked: prevItem.checked } : item;
  });

  const questions = composed.questions.map((q) => {
    const prevQ = prevQuestionMap.get(q.id);
    if (!prevQ) return q;

    const prevF = prevFindingMap.get(q.findingId);
    const nextF = nextFindingMap.get(q.findingId);
    const findingUnchangedForQuestion =
      prevF &&
      nextF &&
      prevF.status === nextF.status &&
      prevF.question?.text === nextF.question?.text &&
      prevF.question?.priority === nextF.question?.priority;

    if (findingUnchangedForQuestion) {
      return {
        ...q,
        selected: prevQ.selected,
        text: prevQ.text,
      };
    }
    return q;
  });

  return { fields, checklist, questions };
}

export function App() {
  const [requestText, setRequestText] = useState('');
  const [analyzedText, setAnalyzedText] = useState('');
  const [findings, setFindings] = useState<Finding[]>([]);
  const [brief, setBrief] = useState<BriefDraft | null>(null);
  const [counts, setCounts] = useState<AnalysisCounts | null>(null);
  const [mode, setMode] = useState<AnalysisMode | null>(null);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analysisVersion, setAnalysisVersion] = useState(0);
  const [editedSlots, setEditedSlots] = useState<Set<SlotId>>(() => new Set());

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  // Restore and strictly validate localStorage draft on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (isValidSavedDraft(parsed)) {
        setRequestText(parsed.requestText);
        setAnalyzedText(parsed.analyzedText);
        setFindings(parsed.findings);
        setBrief(parsed.brief);
        setCounts(parsed.counts);
        setMode(parsed.mode);
        setNotice(
          parsed.notice?.startsWith('Running in deterministic rules-only mode')
            ? undefined
            : parsed.notice
        );
        if (parsed.analyzedText.length > 0) {
          setAnalysisVersion(1);
        }
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage removal errors
      }
    }
  }, []);

  // Abort any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Persist optional localStorage draft
  useEffect(() => {
    if (!brief || !counts || !mode) return;
    try {
      const payload: SavedDraftState = {
        requestText,
        analyzedText,
        findings,
        brief,
        counts,
        mode,
        notice,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [requestText, analyzedText, findings, brief, counts, mode, notice]);

  const hasAnalyzed = brief !== null && analyzedText.length > 0;

  const handleAnalyze = async (textOverride?: string) => {
    const rawSource = textOverride ?? requestText;
    const normalizedSource = normalizeInputText(rawSource);
    setErrorMessage(null);

    if (!normalizedSource) {
      setErrorMessage('Please paste a client request before reviewing.');
      return;
    }
    if (normalizedSource.length > MAX_REQUEST_CHARS) {
      setErrorMessage(
        `Request exceeds the ${MAX_REQUEST_CHARS.toLocaleString()} character limit.`
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestIdRef.current;

    setIsAnalyzing(true);
    setSelectedFindingId(null);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: normalizedSource }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status === 400) {
          if (requestId !== requestIdRef.current || controller.signal.aborted) return;
          setErrorMessage(errPayload.error || 'Please check your request and try again.');
          return;
        }
        throw new Error(errPayload.error || `Server error (${res.status})`);
      }

      const data = (await res.json()) as AnalyzeResponse;
      if (requestId !== requestIdRef.current || controller.signal.aborted) return;

      setAnalyzedText(normalizedSource);
      setFindings(data.findings);
      setBrief(data.brief);
      setCounts(data.counts);
      setMode(data.mode);
      setNotice(data.notice);
      setEditedSlots(new Set());
      setAnalysisVersion((v) => v + 1);
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError') ||
        requestId !== requestIdRef.current
      ) {
        return;
      }

      // Resilient fallback: run deterministic rules engine locally if API is unreachable or rate-limited
      const fallback = runDeterministicPipeline({
        rawText: normalizedSource,
        aiItems: null,
        mode: 'rules-only',
        notice:
          err instanceof Error && err.message.includes('Rate limit')
            ? `${err.message} Showing deterministic rules-only analysis in the meantime.`
            : 'API unreachable — running deterministic rules-only fallback locally.',
      });

      if (requestId !== requestIdRef.current || controller.signal.aborted) return;

      setAnalyzedText(normalizedSource);
      setFindings(fallback.findings);
      setBrief(fallback.brief);
      setCounts(fallback.counts);
      setMode(fallback.mode);
      setNotice(fallback.notice);
      setEditedSlots(new Set());
      setAnalysisVersion((v) => v + 1);
    } finally {
      if (requestId === requestIdRef.current) {
        setIsAnalyzing(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    requestIdRef.current += 1;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }

    setIsAnalyzing(false);
    setRequestText('');
    setAnalyzedText('');
    setFindings([]);
    setBrief(null);
    setCounts(null);
    setMode(null);
    setNotice(undefined);
    setSelectedFindingId(null);
    setErrorMessage(null);
    setEditedSlots(new Set());
    setAnalysisVersion((v) => v + 1);
  };

  const recomputeFromFindings = (nextFindings: Finding[], mutatedSlot?: SlotId) => {
    const nextEditedSlots = new Set(editedSlots);
    if (mutatedSlot) {
      nextEditedSlots.delete(mutatedSlot);
    }
    setEditedSlots(nextEditedSlots);
    setFindings(nextFindings);
    setBrief((prevBrief) => reconcileBrief(nextFindings, findings, prevBrief, nextEditedSlots));
    setCounts(countFindings(nextFindings));
  };

  const handleUpdateFinding = (id: string, patch: FindingPatch) => {
    const target = findings.find((f) => f.id === id);
    const next = findings.map((f) => (f.id === id ? { ...f, ...patch, source: 'user' as const } : f));
    recomputeFromFindings(next, target?.slot);
  };

  const handleDeleteFinding = (id: string) => {
    const target = findings.find((f) => f.id === id);
    const next = findings.filter((f) => f.id !== id);
    if (selectedFindingId === id) setSelectedFindingId(null);
    recomputeFromFindings(next, target?.slot);
  };

  const handleUpdateBriefField = (slot: string, value: string) => {
    if (!brief) return;
    const trimmed = value.trim();
    const isConfirmed = trimmed.length > 0 && trimmed.toLowerCase() !== 'to be confirmed';

    const parsedSlot = SlotIdSchema.safeParse(slot);
    if (parsedSlot.success) {
      setEditedSlots((prev) => {
        const next = new Set(prev);
        next.add(parsedSlot.data);
        return next;
      });
    }

    setBrief({
      ...brief,
      fields: brief.fields.map((f) => (f.slot === slot ? { ...f, value, isConfirmed } : f)),
    });
  };

  const handleToggleChecklist = (id: string) => {
    if (!brief) return;
    setBrief({
      ...brief,
      checklist: brief.checklist.map((c) => (c.id === id ? { ...c, checked: !c.checked } : c)),
    });
  };

  const handleToggleQuestion = (id: string) => {
    if (!brief) return;
    setBrief({
      ...brief,
      questions: brief.questions.map((q) => (q.id === id ? { ...q, selected: !q.selected } : q)),
    });
  };

  const handleUpdateQuestionText = (id: string, text: string) => {
    if (!brief) return;
    setBrief({
      ...brief,
      questions: brief.questions.map((q) => (q.id === id ? { ...q, text } : q)),
    });
  };

  const showReset = requestText.length > 0 || hasAnalyzed || Boolean(errorMessage);

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#18181B]">
      <a
        href="#workspace"
        className="visually-hidden fixed top-3 left-3 z-50 rounded border border-[#163A5F] bg-[#163A5F] px-3 py-2 text-xs font-semibold text-white shadow-sm"
      >
        Skip to workspace
      </a>

      {/* Top Header */}
      <header className="border-b border-[#D6D0C4] bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <svg
              aria-hidden="true"
              viewBox="0 0 36 36"
              className="h-9 w-9 shrink-0"
              fill="none"
            >
              <rect x="1.5" y="1.5" width="33" height="33" rx="6" fill="#FAF8F3" stroke="#163A5F" strokeWidth="2" />
              <path d="M10 11.5h11M10 17h16M10 22.5h9" stroke="#18181B" strokeWidth="2" strokeLinecap="round" />
              <path d="M22.5 23.5l2 2 4-4.5" stroke="#15803D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight text-[#18181B]">BriefReady</h1>
              <p className="text-xs text-[#57534E]">
                Vague request in. Clear brief out — never presents a guess as a fact.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'ai+rules' && (
              <span className="inline-flex items-center gap-1.5 rounded border border-[#6EB88D] bg-[#EBF7F0] px-2.5 py-1 text-xs font-medium text-[#14532D]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                AI + Verified Rules
              </span>
            )}
            {showReset && (
              <button
                type="button"
                onClick={handleReset}
                className="touch-target inline-flex min-h-8 items-center gap-1.5 rounded border border-[#78716C] bg-[#FAF8F3] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE4]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#44403C]" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="workspace" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
        {/* Rules-only or warning notice */}
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-start gap-2.5 rounded border border-[#D99B26] bg-[#FEF6E2] px-4 py-2.5 text-xs font-medium text-[#78350F]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {/* 3-Row Sequential Review Workspace: 1 -> 2 -> 3 */}
        <div className="flex flex-col gap-5">
          <div className="min-w-0">
            <OriginalRequestPane
              requestText={requestText}
              onRequestTextChange={setRequestText}
              onAnalyze={handleAnalyze}
              isAnalyzing={isAnalyzing}
              hasAnalyzed={hasAnalyzed}
              analyzedText={analyzedText}
              analysisVersion={analysisVersion}
              findings={findings}
              counts={counts}
              selectedFindingId={selectedFindingId}
              onSelectFinding={setSelectedFindingId}
              errorMessage={errorMessage}
            />
          </div>

          <div className="min-w-0">
            <ReviewBoardPane
              findings={findings}
              hasAnalyzed={hasAnalyzed}
              analysisVersion={analysisVersion}
              selectedFindingId={selectedFindingId}
              onSelectFinding={setSelectedFindingId}
              onUpdateFinding={handleUpdateFinding}
              onDeleteFinding={handleDeleteFinding}
            />
          </div>

          <div className="min-w-0">
            <BriefEditorPane
              hasAnalyzed={hasAnalyzed}
              analyzedText={analyzedText}
              findings={findings}
              brief={brief}
              onUpdateField={handleUpdateBriefField}
              onToggleChecklist={handleToggleChecklist}
              onToggleQuestion={handleToggleQuestion}
              onUpdateQuestionText={handleUpdateQuestionText}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
