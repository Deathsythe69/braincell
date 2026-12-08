import { z } from 'zod';
import { SlotIdSchema } from './slots';

export const MAX_REQUEST_CHARS = 4000;

export const StatusSchema = z.enum(['confirmed', 'unclear', 'missing']);
export type Status = z.infer<typeof StatusSchema>;

export const QuoteSchema = z.object({
  text: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});
export type Quote = z.infer<typeof QuoteSchema>;

export const QuestionSchema = z.object({
  text: z.string().min(1),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
export type ClientQuestionDraft = z.infer<typeof QuestionSchema>;

export const FindingSchema = z.object({
  id: z.string().min(1),
  slot: SlotIdSchema,
  status: StatusSchema,
  label: z.string().min(1),
  quote: QuoteSchema.optional(),
  reason: z.string().optional(),
  question: QuestionSchema.optional(),
  source: z.enum(['ai', 'rules', 'user']).optional(),
});
export type Finding = z.infer<typeof FindingSchema>;

/**
 * Raw structured JSON returned by the LLM extraction step (before deterministic verification).
 */
export const AIProposedItemSchema = z.object({
  slot: SlotIdSchema,
  proposedStatus: z.enum(['confirmed', 'unclear']),
  label: z.string().min(1).max(160),
  briefValue: z.string().min(1).max(240).optional(),
  quote: z.string().min(1).max(300),
  reason: z.string().max(300).optional(),
  question: z.string().max(300).optional(),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
});
export type AIProposedItem = z.infer<typeof AIProposedItemSchema>;

export const AIExtractionResponseSchema = z.object({
  items: z.array(AIProposedItemSchema).max(30),
});
export type AIExtractionResponse = z.infer<typeof AIExtractionResponseSchema>;

export interface BriefField {
  slot: z.infer<typeof SlotIdSchema>;
  title: string;
  value: string;
  isConfirmed: boolean;
  /** IDs of confirmed findings backing this field */
  findingIds: string[];
}

export interface ChecklistItem {
  id: string;
  text: string;
  pendingClient: boolean;
  findingId?: string;
  checked: boolean;
}

export interface PrioritizedQuestion {
  id: string;
  slot: z.infer<typeof SlotIdSchema>;
  priority: 1 | 2 | 3;
  text: string;
  quoteText?: string;
  selected: boolean;
  findingId: string;
}

export interface BriefDraft {
  fields: BriefField[];
  checklist: ChecklistItem[];
  questions: PrioritizedQuestion[];
}

export interface AnalysisCounts {
  confirmed: number;
  unclear: number;
  missing: number;
}

export type AnalysisMode = 'ai+rules' | 'rules-only';

export interface AnalyzeResponse {
  mode: AnalysisMode;
  notice?: string;
  findings: Finding[];
  brief: BriefDraft;
  counts: AnalysisCounts;
  stats: {
    charCount: number;
    durationMs: number;
    droppedQuotes: number;
    downgradedQuotes: number;
  };
}

export const AnalyzeRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Please paste a client request before analyzing.')
    .max(
      MAX_REQUEST_CHARS,
      `Request is too long (maximum ${MAX_REQUEST_CHARS.toLocaleString()} characters).`
    ),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
