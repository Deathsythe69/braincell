import type { SlotId } from './slots';

export interface VagueLexiconEntry {
  id: string;
  /** Regex pattern matched case-insensitively with word boundaries */
  pattern: string;
  slot: SlotId;
  label: string;
  reason: string;
  question: string;
  priority: 1 | 2 | 3;
}

/**
 * Deterministic lexicon of vague terms drawn from real-style client requests
 * (Page 6 starter lexicon + common scope-blurring phrases).
 */
export const VAGUE_LEXICON: VagueLexiconEntry[] = [
  {
    id: 'vague-modern',
    pattern: '\\bmodern\\b',
    slot: 'design_branding',
    label: 'Style is undefined ("modern")',
    reason: '"Modern" means different visual styles to different people — no layout, typography, or references given.',
    question: 'When you say "modern", could you share 2–3 websites whose look and feel you like?',
    priority: 3,
  },
  {
    id: 'vague-simple',
    pattern: '\\bsimple\\b',
    slot: 'pages_screens',
    label: 'Scope is undefined ("simple")',
    reason: '"Simple" could mean a 1-page landing site or a 5-page brochure site — page count and depth are unset.',
    question: 'When you say "simple", how many pages/sections do you picture, and what must be on them?',
    priority: 1,
  },
  {
    id: 'vague-clean',
    pattern: '\\bclean\\b',
    slot: 'design_branding',
    label: 'Visual style is subjective ("clean")',
    reason: '"Clean" does not specify colours, spacing, fonts, or brand references.',
    question: 'Do you have brand colours or style references to define the "clean" look you want?',
    priority: 3,
  },
  {
    id: 'vague-user-friendly',
    pattern: '\\buser[- ]friendly\\b',
    slot: 'definition_of_done',
    label: 'Usability expectation is vague ("user-friendly")',
    reason: '"User-friendly" does not specify target devices, accessibility, or key user flows.',
    question: 'Which user journeys matter most (e.g. mobile checkout, quick booking) so we can prioritise them?',
    priority: 2,
  },
  {
    id: 'vague-professional',
    pattern: '\\bprofessional\\b',
    slot: 'design_branding',
    label: 'Design standard is subjective ("professional")',
    reason: '"Professional" gives no concrete design direction or reference points.',
    question: 'Are there 2–3 competitor or industry sites you consider a good visual benchmark?',
    priority: 3,
  },
  {
    id: 'vague-asap',
    pattern: '\\basap\\b',
    slot: 'deadline',
    label: 'Deadline has no date ("ASAP")',
    reason: '"ASAP" is urgent without giving an actual calendar date or launch window.',
    question: 'What exact calendar date do you need this live by?',
    priority: 1,
  },
  {
    id: 'vague-quickly',
    pattern: '\\bquickly\\b',
    slot: 'deadline',
    label: 'Speed is undefined ("quickly")',
    reason: '"Quickly" could mean 3 days or 3 weeks — no target launch date is stated.',
    question: 'What exact target date or number of weeks does "quickly" mean for your launch?',
    priority: 1,
  },
  {
    id: 'vague-soon',
    pattern: '\\bsoon\\b',
    slot: 'deadline',
    label: 'Timeline is vague ("soon")',
    reason: '"Soon" does not establish a firm launch date or milestone.',
    question: 'Could you share a specific target launch date?',
    priority: 1,
  },
  {
    id: 'vague-flexible-budget',
    pattern: '\\b(?:budget(?:\\s+is)?\\s+flexible|flexible\\s+budget|budget\\s+is\\s+open)\\b',
    slot: 'budget',
    label: 'Budget has no figure',
    reason: 'Saying the budget is flexible gives no target range to size the scope and tech choices.',
    question: 'Even as a rough ballpark, what budget range are you comfortable with?',
    priority: 3,
  },
  {
    id: 'vague-flexible',
    pattern: '\\bflexible\\b',
    slot: 'budget',
    label: 'Constraint is unspecified ("flexible")',
    reason: '"Flexible" leaves the exact limit or target range open to different interpretations.',
    question: 'What rough range or ceiling should we plan around?',
    priority: 3,
  },
  {
    id: 'vague-a-few',
    pattern: '\\ba few\\b',
    slot: 'pages_screens',
    label: 'Quantity is imprecise ("a few")',
    reason: '"A few" does not settle an exact count of pages, items, or features.',
    question: 'Could you list the exact items or pages rather than "a few"?',
    priority: 1,
  },
  {
    id: 'vague-etc',
    pattern: '\\betc\\b\\.?',
    slot: 'features',
    label: 'Open-ended scope ("etc.")',
    reason: '"etc." implies unstated extra items or features that could expand the build.',
    question: 'You mentioned "etc." — can you list every remaining item or feature you expect included?',
    priority: 2,
  },
  {
    id: 'vague-like-comparison',
    pattern: '\\blike\\s+(?:amazon|airbnb|uber|zomato|swiggy|shopify|apple|stripe|notion)\\b',
    slot: 'features',
    label: 'Broad comparison without feature list',
    reason: 'Comparing to a large platform leaves unclear whether you mean visual style or full platform functionality.',
    question: 'Which specific parts of that reference product do you want — just the layout, or specific features too?',
    priority: 1,
  },
  {
    id: 'vague-affordable',
    pattern: '\\b(?:affordable|cheap|reasonable\\s+price|low\\s+cost)\\b',
    slot: 'budget',
    label: 'Budget has no figure',
    reason: 'Relative pricing terms do not state an actual budget range.',
    question: 'What exact budget range works for you so I can propose the right scope?',
    priority: 3,
  },
  {
    id: 'vague-standard',
    pattern: '\\b(?:standard\\s+pages|usual\\s+pages|basic\\s+pages|normal\\s+stuff)\\b',
    slot: 'pages_screens',
    label: 'Page list is assumed ("standard/basic pages")',
    reason: '"Standard pages" varies by client — the exact page list needs to be named.',
    question: 'Which exact pages do you want included (e.g. Home, About, Services, Contact)?',
    priority: 1,
  },
];

/**
 * Patterns for non-exact relative / event-based deadlines such as "before Diwali",
 * "next month", "end of the week", "by Christmas", etc.
 */
export const RELATIVE_DEADLINE_PATTERNS: RegExp[] = [
  /\b(?:before|by|around|after)\s+(?:diwali|christmas|eid|holi|new\s+year|thanksgiving|black\s+friday|easter|summer|winter|spring|autumn|fall|launch|the\s+event|the\s+conference)\b/gi,
  /\b(?:next\s+(?:week|month|quarter)|this\s+(?:week|month|friday)|end\s+of\s+(?:the\s+)?(?:week|month)|in\s+a\s+(?:couple\s+of\s+)?(?:days|weeks))\b/gi,
];
