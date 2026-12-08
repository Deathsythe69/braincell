import { z } from 'zod';

export const SLOT_IDS = [
  'project_type',
  'pages_screens',
  'features',
  'content_provider',
  'design_branding',
  'platform_tech',
  'deadline',
  'budget',
  'definition_of_done',
  'responsibilities',
  'revisions_support',
  'hosting_domain',
] as const;

export type SlotId = (typeof SLOT_IDS)[number];

export const SlotIdSchema = z.enum(SLOT_IDS);

export interface SlotDefinition {
  id: SlotId;
  /** Label shown in the Brief & Checklist pane */
  briefLabel: string;
  /** Label shown in Missing findings */
  missingLabel: string;
  /** Short explanation of why this decision matters before starting */
  missingReason: string;
  /** Default client question when this slot is missing or unclear */
  defaultQuestion: string;
  /** P1 blocks starting, P2 changes the estimate, P3 can wait */
  priority: 1 | 2 | 3;
}

export const SLOT_DEFINITIONS: Record<SlotId, SlotDefinition> = {
  project_type: {
    id: 'project_type',
    briefLabel: 'Project',
    missingLabel: 'Project type & primary goal',
    missingReason: 'No explicit deliverable type (website, app, redesign, etc.) was stated.',
    defaultQuestion: 'What exact deliverable do you need built (e.g. website, web app, landing page), and what is its main goal?',
    priority: 1,
  },
  pages_screens: {
    id: 'pages_screens',
    briefLabel: 'Pages / Screens',
    missingLabel: 'Number & list of pages',
    missingReason: 'The request does not specify how many pages or screens are needed or what they are.',
    defaultQuestion: 'How many pages or screens do you need, and which ones?',
    priority: 1,
  },
  features: {
    id: 'features',
    briefLabel: 'Features',
    missingLabel: 'Core features & functionality',
    missingReason: 'No specific interactive features or workflows were stated.',
    defaultQuestion: 'Which specific features or user actions must the project support at launch?',
    priority: 1,
  },
  content_provider: {
    id: 'content_provider',
    briefLabel: 'Content Provider',
    missingLabel: 'Who provides text, photos & media',
    missingReason: 'It is not stated whether the client or the builder supplies copy, product data, and images.',
    defaultQuestion: 'Who will provide the text copy, photos, and any product/menu details?',
    priority: 1,
  },
  design_branding: {
    id: 'design_branding',
    briefLabel: 'Design & Branding',
    missingLabel: 'Visual style, brand assets & references',
    missingReason: 'No concrete visual direction, brand guidelines, or reference links were given.',
    defaultQuestion: 'Do you have brand guidelines, colours, or 2–3 reference sites whose style you want to match?',
    priority: 3,
  },
  platform_tech: {
    id: 'platform_tech',
    briefLabel: 'Platform / Tech',
    missingLabel: 'Preferred platform or tech stack',
    missingReason: 'No target platform, CMS, or technology constraint was specified.',
    defaultQuestion: 'Do you have a preferred platform or CMS (e.g. Shopify, WordPress, custom React), or should I recommend one?',
    priority: 2,
  },
  deadline: {
    id: 'deadline',
    briefLabel: 'Deadline',
    missingLabel: 'Exact launch date or timeline',
    missingReason: 'No exact target date or milestone schedule was provided.',
    defaultQuestion: 'What is the exact target launch date?',
    priority: 1,
  },
  budget: {
    id: 'budget',
    briefLabel: 'Budget',
    missingLabel: 'Budget range or ceiling',
    missingReason: 'No budget figure or range was mentioned in the request.',
    defaultQuestion: 'What budget range are you working within for this project?',
    priority: 3,
  },
  definition_of_done: {
    id: 'definition_of_done',
    briefLabel: 'Definition of Done',
    missingLabel: 'Definition of done & acceptance criteria',
    missingReason: 'Nothing states what must be tested, approved, or live for the project to count as finished.',
    defaultQuestion: 'What needs to be working and approved for you to consider the project complete?',
    priority: 2,
  },
  responsibilities: {
    id: 'responsibilities',
    briefLabel: 'Responsibilities',
    missingLabel: 'Client vs. builder responsibilities',
    missingReason: 'Approval turnaround, point of contact, and third-party account ownership are unstated.',
    defaultQuestion: 'Who will be the single point of contact for feedback, and how quickly can you review drafts?',
    priority: 2,
  },
  revisions_support: {
    id: 'revisions_support',
    briefLabel: 'Revisions & Support',
    missingLabel: 'Revision rounds & post-launch support',
    missingReason: 'The number of included revision rounds and whether post-launch support is expected is missing.',
    defaultQuestion: 'How many revision rounds should be included, and do you need ongoing maintenance after launch?',
    priority: 2,
  },
  hosting_domain: {
    id: 'hosting_domain',
    briefLabel: 'Hosting & Domain',
    missingLabel: 'Domain, hosting & account setup',
    missingReason: 'It is unstated whether a domain and hosting exist or who pays for and owns those accounts.',
    defaultQuestion: 'Do you already own a domain and hosting, or should setting those up be part of the scope?',
    priority: 2,
  },
};

export const SLOT_LIST: SlotDefinition[] = SLOT_IDS.map((id) => SLOT_DEFINITIONS[id]);
