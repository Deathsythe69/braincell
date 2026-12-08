import { describe, expect, it, vi } from 'vitest';
import { AnalyzeRequestSchema, MAX_REQUEST_CHARS } from '../shared/schema';
import {
  composeBrief,
  findVerifiedQuote,
  formatBriefMarkdown,
  formatClientQuestionsMessage,
  normalizeInputText,
  runDeterministicPipeline,
  runPreScan,
  verifyAIItems,
} from '../shared/rules';
import { SLOT_IDS } from '../shared/slots';
import { checkRateLimit } from '../api/lib/rateLimit';
import { GOLDEN_TEST_SET } from './goldenSet';

describe('Quote verification & trust-by-construction rules', () => {
  it('matches exact, case-insensitive, and smart-quote/whitespace-normalized substrings', () => {
    const raw = 'Hi, we need a “modern”   website for our bakery with online ordering.';

    const exact = findVerifiedQuote(raw, 'online ordering');
    expect(exact).not.toBeNull();
    expect(raw.slice(exact!.start, exact!.end)).toBe('online ordering');

    const normalized = findVerifiedQuote(raw, '"modern" website');
    expect(normalized).not.toBeNull();
    expect(raw.slice(normalized!.start, normalized!.end)).toBe('“modern”   website');

    const fabricated = findVerifiedQuote(raw, 'accepts card payments');
    expect(fabricated).toBeNull();
  });

  it('enforces the PDF Page 5 worked example verbatim', () => {
    const request =
      'Hi, we need a modern website for our bakery, and we need it quickly. Keep it simple, with online ordering and our logo. We want to launch before Diwali.';
    const prescan = runPreScan(request);

    const verification = verifyAIItems(
      request,
      [
        {
          slot: 'features',
          proposedStatus: 'confirmed',
          label: 'Feature: online ordering',
          quote: 'online ordering',
        },
        {
          slot: 'features',
          proposedStatus: 'confirmed',
          label: 'Feature: card payments',
          quote: 'accepts card payments',
        },
        {
          slot: 'design_branding',
          proposedStatus: 'confirmed',
          label: 'Style: modern',
          quote: 'modern',
        },
        {
          slot: 'deadline',
          proposedStatus: 'confirmed',
          label: 'Deadline: before Diwali',
          quote: 'before Diwali',
        },
      ],
      prescan
    );

    // 1. "accepts card payments" is not in request -> dropped
    expect(verification.droppedQuotes).toBe(1);
    expect(
      verification.verifiedFindings.some((f) => f.label.includes('card payments'))
    ).toBe(false);

    // 2. "modern" and "before Diwali" -> downgraded to unclear
    expect(verification.downgradedQuotes).toBe(2);

    // 3. "online ordering" -> remains confirmed with verified offsets
    const ordering = verification.verifiedFindings.find((f) =>
      f.label.includes('online ordering')
    );
    expect(ordering?.status).toBe('confirmed');
    expect(ordering?.quote?.text).toBe('online ordering');

    // 4. Full pipeline brief only contains Confirmed details; unresolved read "To be confirmed"
    const result = runDeterministicPipeline({
      rawText: request,
      aiItems: [
        {
          slot: 'project_type',
          proposedStatus: 'confirmed',
          label: 'Project type: website for a bakery',
          quote: 'website for our bakery',
        },
        {
          slot: 'features',
          proposedStatus: 'confirmed',
          label: 'Feature: online ordering',
          quote: 'online ordering',
        },
        {
          slot: 'features',
          proposedStatus: 'confirmed',
          label: 'Feature: card payments',
          quote: 'accepts card payments',
        },
        {
          slot: 'design_branding',
          proposedStatus: 'confirmed',
          label: 'Style: modern',
          quote: 'modern',
        },
        {
          slot: 'deadline',
          proposedStatus: 'confirmed',
          label: 'Deadline: before Diwali',
          quote: 'before Diwali',
        },
      ],
      mode: 'ai+rules',
    });

    const deadlineField = result.brief.fields.find((f) => f.slot === 'deadline');
    expect(deadlineField?.value).toBe('To be confirmed');
    expect(deadlineField?.isConfirmed).toBe(false);

    const featuresField = result.brief.fields.find((f) => f.slot === 'features');
    expect(featuresField?.value).toBe('Online ordering');
    expect(featuresField?.isConfirmed).toBe(true);
  });

  it('maintains the core invariant: brief.fields ⊆ confirmed findings', () => {
    const result = runDeterministicPipeline({
      rawText: 'Need a simple landing page ASAP.',
      aiItems: null,
      mode: 'rules-only',
    });

    const confirmedIds = new Set(
      result.findings.filter((f) => f.status === 'confirmed').map((f) => f.id)
    );

    for (const field of result.brief.fields) {
      if (field.isConfirmed) {
        expect(field.findingIds.length).toBeGreaterThan(0);
        for (const id of field.findingIds) {
          expect(confirmedIds.has(id)).toBe(true);
        }
      } else {
        expect(field.value).toBe('To be confirmed');
        expect(field.findingIds).toEqual([]);
      }
    }
  });
});

describe('Input validation & rate limiting', () => {
  it('rejects empty input and input exceeding MAX_REQUEST_CHARS', () => {
    expect(AnalyzeRequestSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(
      AnalyzeRequestSchema.safeParse({ text: 'a'.repeat(MAX_REQUEST_CHARS + 1) }).success
    ).toBe(false);
    expect(
      AnalyzeRequestSchema.safeParse({ text: 'a'.repeat(MAX_REQUEST_CHARS) }).success
    ).toBe(true);
  });

  it('enforces per-IP rate limiting', () => {
    const ip = 'test-rate-limit-ip';
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(ip, 3, 60_000).allowed).toBe(true);
    }
    const fourth = checkRateLimit(ip, 3, 60_000);
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe('Golden test set (16 anonymized client requests)', () => {
  it.each(GOLDEN_TEST_SET)('$id: $title', (testCase) => {
    const result = runDeterministicPipeline({
      rawText: testCase.text,
      aiItems: null,
      mode: 'rules-only',
    });

    // Every confirmed or unclear item MUST have a valid quote substring in the normalized original
    for (const finding of result.findings) {
      if (finding.status === 'confirmed' || finding.status === 'unclear') {
        expect(finding.quote).toBeDefined();
        const q = finding.quote!;
        expect(testCase.text.slice(q.start, q.end)).toBe(q.text);
      }
    }

    // All 12 decision slots are accounted for (either confirmed, unclear, or missing)
    const coveredSlots = new Set(result.findings.map((f) => f.slot));
    for (const slotId of SLOT_IDS) {
      expect(coveredSlots.has(slotId)).toBe(true);
    }

    // Expected confirmed slots
    for (const slot of testCase.expectedConfirmedSlots) {
      expect(
        result.findings.some((f) => f.slot === slot && f.status === 'confirmed')
      ).toBe(true);
    }

    // Expected unclear terms flagged
    const unclearQuotes = result.findings
      .filter((f) => f.status === 'unclear' && f.quote)
      .map((f) => f.quote!.text.toLowerCase());
    for (const term of testCase.expectedUnclearTerms) {
      expect(unclearQuotes.some((q) => q.includes(term.toLowerCase()))).toBe(true);
    }

    // Expected missing slots flagged
    for (const slot of testCase.expectedMissingSlots) {
      expect(
        result.findings.some((f) => f.slot === slot && f.status === 'missing')
      ).toBe(true);
    }

    // Re-composing from findings is idempotent
    expect(composeBrief(result.findings).fields).toEqual(result.brief.fields);
  });
});

describe('Rules engine & composition regressions (RE-1 through RE-7)', () => {
  it('RE-1: matches both hosted and hosting on Vercel/Netlify while guarding negations', () => {
    const pos = runPreScan('Hosting on Vercel and hosting on Netlify.');
    expect(pos.deterministicConfirmed.filter((f) => f.slot === 'hosting_domain')).toHaveLength(2);

    const neg = runPreScan('Not hosted on Vercel.');
    expect(neg.deterministicConfirmed.some((f) => f.slot === 'hosting_domain')).toBe(false);

    const explicitNeed = runPreScan('No domain yet, need domain and hosting.');
    expect(explicitNeed.deterministicConfirmed.some((f) => f.slot === 'hosting_domain')).toBe(true);
  });

  it('RE-2: project-type-for stops cleanly before platform/tool prepositions', () => {
    const dental = runPreScan('Looking for a website for our dental clinic on WordPress.');
    const proj = dental.deterministicConfirmed.find((f) => f.slot === 'project_type');
    expect(proj?.quote?.text).toBe('website for our dental clinic');
    const tech = dental.deterministicConfirmed.find((f) => f.slot === 'platform_tech');
    expect(tech?.quote?.text).toBe('WordPress');

    const reactLanding = runPreScan('Need a landing page for our bakery using React.');
    const proj2 = reactLanding.deterministicConfirmed.find((f) => f.slot === 'project_type');
    expect(proj2?.quote?.text).toBe('landing page for our bakery');
  });

  it('RE-3: budget-explicit supports decimals and word-boundary "to" without stray char matches', () => {
    const decimal = runPreScan('Budget is $1.5k to $2.5k.');
    const budgetFinding = decimal.deterministicConfirmed.find((f) => f.slot === 'budget');
    expect(budgetFinding?.quote?.text).toBe('$1.5k to $2.5k');

    const strayT = runPreScan('Budget is $1,800 today.');
    const budget2 = strayT.deterministicConfirmed.find((f) => f.slot === 'budget');
    expect(budget2?.quote?.text).toBe('$1,800');
  });

  it('RE-4: suppresses negated explicit matches within local clause & supports curly apostrophes', () => {
    const negated = runPreScan(
      "We have no brand guidelines, we don't have our logo, without online ordering, and do not use WordPress."
    );
    expect(negated.deterministicConfirmed).toHaveLength(0);

    const curlyNegated = runPreScan(
      'We don\u2019t have brand guidelines and doesn\u2019t need a contact form.'
    );
    expect(curlyNegated.deterministicConfirmed).toHaveLength(0);

    const crossClause = runPreScan(
      "Not sure yet, need a Shopify store. We don't want Wix, use React. No brand guidelines yet but we need online ordering."
    );
    const confirmedQuotes = crossClause.deterministicConfirmed.map((f) => f.quote?.text);
    expect(confirmedQuotes).toContain('Shopify');
    expect(confirmedQuotes).toContain('React');
    expect(confirmedQuotes).toContain('online ordering');
    expect(confirmedQuotes).not.toContain('Wix');
    expect(confirmedQuotes).not.toContain('brand guidelines');
  });

  it('RE-5: downgrades >4-word AI quotes when vague term matches the same slot', () => {
    const text =
      'We want a very modern and clean visual aesthetic for a website for our dental clinic.';
    const prescan = runPreScan(text);

    const verification = verifyAIItems(
      text,
      [
        {
          slot: 'design_branding',
          proposedStatus: 'confirmed',
          label: 'Style: very modern and clean aesthetic',
          quote: 'a very modern and clean visual aesthetic',
        },
        {
          slot: 'project_type',
          proposedStatus: 'confirmed',
          label: 'Project type: website for our dental clinic',
          quote: 'website for our dental clinic',
        },
      ],
      prescan
    );

    expect(verification.downgradedQuotes).toBe(1);
    const designFinding = verification.verifiedFindings.find((f) => f.slot === 'design_branding');
    expect(designFinding?.status).toBe('unclear');
    const projectFinding = verification.verifiedFindings.find((f) => f.slot === 'project_type');
    expect(projectFinding?.status).toBe('confirmed');
  });

  it('RE-6: normalizes lone CR and preserves offsets across Unicode case expansion', () => {
    expect(normalizeInputText('Line 1\rLine 2\r\nLine 3')).toBe('Line 1\nLine 2\nLine 3');

    const unicodeText = 'İstabul   website for our bakery';
    const quoteAfterExpansion = findVerifiedQuote(unicodeText, 'website for our bakery');
    expect(quoteAfterExpansion).not.toBeNull();
    expect(unicodeText.slice(quoteAfterExpansion!.start, quoteAfterExpansion!.end)).toBe(
      quoteAfterExpansion!.text
    );
    expect(quoteAfterExpansion!.text).toBe('website for our bakery');

    const expandedItself = findVerifiedQuote(unicodeText, 'i\u0307stabul');
    expect(expandedItself).not.toBeNull();
    expect(unicodeText.slice(expandedItself!.start, expandedItself!.end)).toBe('İstabul');
  });

  it('RE-7: preserves initialisms and handles 0-questions and 0-selected states cleanly', () => {
    const sampleQuestion = {
      id: 'q-1',
      slot: 'deadline' as const,
      priority: 1 as const,
      text: 'What is the exact launch date?',
      selected: true,
      findingId: 'f-1',
    };

    const ieltsMsg = formatClientQuestionsMessage([sampleQuestion], {
      slot: 'project_type',
      title: 'Project',
      value: 'IELTS coaching website',
      isConfirmed: true,
      findingIds: ['f-0'],
    });
    expect(ieltsMsg).toContain('about the IELTS coaching website.');

    const normalMsg = formatClientQuestionsMessage([sampleQuestion], {
      slot: 'project_type',
      title: 'Project',
      value: 'Website for our bakery',
      isConfirmed: true,
      findingIds: ['f-0'],
    });
    expect(normalMsg).toContain('about the website for our bakery.');

    const noQuestionsMsg = formatClientQuestionsMessage([]);
    expect(noQuestionsMsg).toContain('No open client questions');
    expect(noQuestionsMsg).not.toContain('1.');

    const unselectedQuestions = [{ ...sampleQuestion, selected: false }];
    expect(formatClientQuestionsMessage(unselectedQuestions)).toBe('');

    const md = formatBriefMarkdown('Need a website.', [], {
      fields: [
        {
          slot: 'project_type',
          title: 'Project',
          value: 'Website',
          isConfirmed: true,
          findingIds: ['f-0'],
        },
      ],
      checklist: [],
      questions: unselectedQuestions,
    });
    expect(md).toContain('_No client questions selected._');
  });

  it('API-4: prunes expired rate-limit buckets once size exceeds 500', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-07T00:00:00Z'));
      for (let i = 0; i < 505; i++) {
        expect(checkRateLimit(`prune-ip-${i}`, 2, 1000).allowed).toBe(true);
      }
      // Advance past windowMs so all 505 entries expire, then trigger prune on next call
      vi.advanceTimersByTime(1500);
      const afterPrune = checkRateLimit('prune-ip-0', 2, 1000);
      expect(afterPrune.allowed).toBe(true);
      expect(afterPrune.remaining).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Gate 2 Challenger regressions', () => {
  it('suppresses infinitive "want to use", contrastive "instead of", and "or" lists in negated clauses', () => {
    const wantToUse = runPreScan("We don't want to use WordPress for this project.");
    expect(wantToUse.deterministicConfirmed.map((f) => f.quote?.text)).not.toContain('WordPress');

    const insteadOf = runPreScan('Please build with React instead of WordPress.');
    const insteadQuotes = insteadOf.deterministicConfirmed.map((f) => f.quote?.text);
    expect(insteadQuotes).toContain('React');
    expect(insteadQuotes).not.toContain('WordPress');

    const orList = runPreScan("We don't have our logo or brand guidelines yet.");
    expect(orList.deterministicConfirmed).toHaveLength(0);
  });

  it('downgrades >4-word AI quotes when a matching-slot vague term appears alongside another vague term', () => {
    const text = 'We need a modern and simple five-page website for our dental clinic.';
    const prescan = runPreScan(text);
    const verification = verifyAIItems(
      text,
      [
        {
          slot: 'pages_screens',
          proposedStatus: 'confirmed',
          label: 'Pages: modern and simple five-page website',
          quote: 'a modern and simple five-page website',
        },
      ],
      prescan
    );
    expect(verification.downgradedQuotes).toBe(1);
    expect(verification.verifiedFindings.every((f) => f.status === 'unclear')).toBe(true);
  });

  it('preserves mixed-case branded/acronym project names in formatClientQuestionsMessage', () => {
    const sampleQuestion = {
      id: 'q-1',
      slot: 'deadline' as const,
      priority: 1 as const,
      text: 'What is the exact launch date?',
      selected: true,
      findingId: 'f-1',
    };

    const saasMsg = formatClientQuestionsMessage([sampleQuestion], {
      slot: 'project_type',
      title: 'Project',
      value: 'SaaS dashboard',
      isConfirmed: true,
      findingIds: ['f-0'],
    });
    expect(saasMsg).toContain('about the SaaS dashboard.');

    const wpMsg = formatClientQuestionsMessage([sampleQuestion], {
      slot: 'project_type',
      title: 'Project',
      value: 'WordPress website',
      isConfirmed: true,
      findingIds: ['f-0'],
    });
    expect(wpMsg).toContain('about the WordPress website.');
  });
});
