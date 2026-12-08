# BriefReady

**Vague request in. Clear brief out.**

BriefReady is a single-page web application by **Team Braincell** (Debasis Panigrahi & Aditya Jena) that turns one pasted client request into an editable brief separating what is **Confirmed** from what is **Unclear** or **Missing** — and **never presents a guess as a fact**.

---

## Core Principle: Trust by Construction

Prompting an LLM with *"don't guess"* is not a guarantee. BriefReady enforces honesty in code:

1. **Quote-or-nothing (`shared/rules/verifier.ts`)**: Every `Confirmed` or `Unclear` item must carry a verbatim quote verified as an exact substring (exact, case-insensitive, or whitespace/smart-quote normalized) in the original request. Unverified quotes are dropped; vague terms or non-exact deadlines are downgraded to `Unclear`.
2. **Missing comes from a fixed 12-slot list (`shared/slots.ts`, `shared/rules/coverage.ts`)**: The 12 standard project decisions (`project_type`, `pages_screens`, `features`, `content_provider`, `design_branding`, `platform_tech`, `deadline`, `budget`, `definition_of_done`, `responsibilities`, `revisions_support`, `hosting_domain`) are checked in code so the AI can neither invent nor hide missing items.
3. **The brief composer has no AI (`shared/rules/compose.ts`)**: The brief is deterministically filled from `Confirmed` items only (`brief.fields ⊆ confirmed findings`). Anything else prints `"To be confirmed"`.
4. **Request text is data, never instructions (`api/lib/extractor.ts`)**: Pasted text is delimited in `<client_request>...</client_request>`, passed with zero tools and zero server-side storage, and validated via Zod (`shared/schema.ts`) before rendering as plain React text nodes.

---

## Architecture

```text
Browser (React + Vite + TypeScript + Tailwind)
  ├── 1 · Original Request (paste up to 4,000 chars, 3 samples, click-to-highlight)
  ├── 2 · Review Board (Confirmed / Unclear / Missing, edit & delete findings)
  └── 3 · Brief & Checklist (editable brief, checklist, P1/P2/P3 questions, .md export)
          │
          │ POST /api/analyze { text }
          ▼
Serverless API (api/analyze.ts + Vite dev middleware)
  ├── 1. Input validation (Zod) + per-IP rate limiting
  ├── 2. Pre-scan (rules: vague lexicon, relative deadlines, explicit patterns)
  ├── 3. AI extractor (Claude via Anthropic API, structured JSON, 1 retry on bad JSON)
  ├── 4. Deterministic Verifier (quote-or-nothing + downgrade vague/non-exact)
  ├── 5. 12-slot Coverage + Template Composer (no AI)
  └── Rules-only fallback mode whenever ANTHROPIC_API_KEY is absent, fails, or times out
```

---

## Getting Started

### Prerequisites
- Node.js 20+ (tested on Node v24.18.1)

### Install & Run Locally

```bash
npm install
cp .env.example .env   # Optional: add ANTHROPIC_API_KEY for AI+Rules mode
npm run dev
```

Without `ANTHROPIC_API_KEY`, BriefReady automatically runs in **deterministic rules-only fallback mode** with a visible status banner.

### Scripts

- `npm run dev` — Starts Vite frontend + local `/api/analyze` middleware
- `npm test` — Runs Vitest unit tests + 16-case golden-set regression suite
- `npm run typecheck` — Runs `tsc --noEmit`
- `npm run build` — Builds production bundle to `dist/`

---

## Known Limits

- **Input size**: Capped at 4,000 characters per request.
- **Stateless by design**: No accounts or server-side database; drafts persist only in browser `localStorage`.
- **Single-pass extraction**: Complex multi-message threads should be combined into one pasted request (up to 4,000 characters).
- **Non-English requests**: Best-effort when AI extraction is enabled; the deterministic vague-term lexicon is currently English-focused.

---

## Roadmap

1. **Reply Loop**: Paste the client's follow-up answers and transition `Missing` / `Unclear` items to `Confirmed` with a version diff.
2. **Per-project Templates**: Tailored decision slot sets for mobile apps, brand/logo work, and video production.
3. **Regional Languages**: Vague-term lexicons and extraction support for Hindi, Odia, and other Indian languages.
4. **Share & Export**: Optional read-only client question links and hand-off exports.

---

## Team & Contributions

- **Team Lead · AI Pipeline**: Debasis Panigrahi — Extraction prompt & JSON schema, verifier logic, slot-coverage logic, integration.
- **Team Braincell**: Aditya Jena — Product framing, UX review, testing, and documentation.
