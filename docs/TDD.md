# Technical Design Document — PR Genius

**A RAG agent that turns a code diff + a ticket into a convention-compliant
Pull Request description.**

Author: Andrés Borda · Assignment: *Strategic Blueprint — From Prototype to
Production-Ready LLM Features* · Models: `claude-opus-4-8` (generation),
`claude-haiku-4-5` (compression).

> This document focuses on the **why** behind each decision, not a restatement
> of the code. The architecture diagram is embedded in §2 (and kept standalone
> in [`architecture.md`](architecture.md)); reproducible evaluation evidence is
> in [`../evaluation/EVALUATION.md`](../evaluation/EVALUATION.md).

---

## 1. The High-Value Target (Phase 1)

### The bottleneck

The most expensive stage of any delivery pipeline is **code review** — it
consumes senior-engineer time, and its latency directly gates how fast work
ships. A large, avoidable tax on review is the **Pull Request description**.
Writing a good one is high-friction and frequently skipped or done badly:
reviewers then have to reverse-engineer intent from the diff, ping the author,
or approve blind. Bad descriptions also rot the git history — six months later
nobody can answer "why did this change happen?" from `git log`.

This is a deliberately *painful* problem (per the brief): it is recurring, it
touches every engineer every day, and the cost is hidden inside review cycles
rather than showing up as a line item.

### Why an LLM — and why RAG specifically

A bare LLM can write a *plausible* PR description, but it writes **generic
boilerplate** that ignores how a particular team works: its conventional-commit
rules, its "WHY before WHAT" summary policy, its requirement that any auth
change carries a security note. A generic description is only marginally better
than none, because reviewers still can't trust it to reflect house standards.

Retrieval-Augmented Generation closes that gap. Before writing, the agent
retrieves the team's **engineering guidelines, PR style guide, and similar past
PRs**, and grounds the output in them. The result reads like a senior engineer
who has internalized the team's playbook wrote it. In testing, this is exactly
what happened: on an auth diff the agent *automatically added a Security note*
— not because it was asked to, but because `coding-guidelines.md` says auth
changes require one, and that guideline was retrieved and applied. That
emergent, convention-aware behavior is the entire value proposition, and it is
only possible with retrieval.

RAG also keeps the system **maintainable by non-engineers**: house rules live in
markdown files in `knowledge-base/`, not in code or prompts. A tech lead edits a
style guide; the next run honors it with zero code change.

### ROI — why pay ~$0.05 per call

A decent PR description costs an engineer roughly 8 minutes of focused writing,
and a *bad or missing* one adds far more in review back-and-forth. At a loaded
senior-engineer rate, even a few cents per call is trivially recovered on the
first PR, and a team ships hundreds of PRs a month. The second-order returns are
larger and compounding: faster reviews (reviewers grasp intent in seconds), and
a searchable, trustworthy git history. The per-call cost is also actively
managed down by the architecture (see §4, model tiering and compression), so the
real figure for this workload sits below the brief's $0.05 reference point.

---

## 2. System Architecture (Phase 2)

### The orchestration layer: an explicit chain, not a framework

The orchestration layer (`src/prGenerator.ts`) is a **hand-rolled chain**:

```
input → build query → retrieve → compress context → generate → output + trace
```

I deliberately chose an explicit chain over a heavyweight framework
(LangChain/LCEL, an agent loop, etc.). The reasoning is a production-readiness
argument, not a stylistic one:

- **Inspectability.** Every step is plain TypeScript with a clear input and
  output. When something goes wrong in production, you can read the chain
  top-to-bottom and know exactly what ran. A framework hides control flow behind
  abstractions you must learn before you can debug them.
- **Testability.** Each stage (embedding, retrieval, compression, generation) is
  an isolated, separately exercisable function.
- **No agentic loop on purpose.** This task is a *fixed pipeline*, not an
  open-ended problem requiring tool selection and iteration. An agent with
  tool-calling would add non-determinism, latency, and cost for zero benefit
  here. Choosing the *simplest architecture that fits* is itself an
  architectural decision — and the right one when the data flow is known in
  advance. (If the scope grew to "investigate the codebase to explain a change,"
  an agent would become justified; it isn't yet.)
- **Dependency minimalism.** The prototype runs on a single API key and two
  dependencies (`@anthropic-ai/sdk`, `dotenv`). Fewer moving parts means a
  smaller attack surface and a faster path from clone to running.

### Key design decisions and the seams they create

- **Retrieval is decoupled from generation.** The vector store exposes
  `search(query, k)` — the *same contract* a hosted vector DB offers. Swapping
  the prototype's local TF-IDF index for a real embeddings model plus
  Pinecone/PGVector is therefore a **one-file change** behind a stable interface.
  The rest of the chain does not move. This seam is the single most important
  production-readiness affordance in the design.
- **Per-stage model selection is centralized** in `src/config.ts`, never
  scattered through the code. Changing the cost/quality posture of the whole
  system is a one-line edit, and it is overridable per environment via env vars
  (`GENERATION_MODEL`, `COMPRESSION_MODEL`).
- **The query is engineered, not naive.** Retrieval uses the ticket text *plus
  the changed file paths extracted from the diff* (`extractChangedFiles`). File
  paths are a strong, cheap signal of which guidelines and past PRs are relevant
  (`src/auth/...` → pull the auth/security guidance).
- **Every run emits a structured trace.** Retrieved sources and scores, the
  fallback flag and its reason, and the compression token saving are returned as
  data — the seed of an observability pipeline rather than an afterthought.

### Data-flow diagram

The assignment's required flow — **User → Embedding → Vector Store → LLM →
Output Parser** — mapped onto this system:

```
            ┌──────────────────────────────────────────────────────────────┐
            │                        USER INPUT                            │
            │              git diff   +   Jira ticket text                 │
            └───────────────────────────┬──────────────────────────────────┘
                                         │
                                         ▼
                          ┌──────────────────────────────┐
                          │   Build retrieval query       │
                          │   ticket + changed file paths │
                          └───────────────┬───────────────┘
                                          │
                                          ▼  (EMBEDDING)
                          ┌──────────────────────────────┐
                          │   TF-IDF embedding            │   embeddings.ts
                          │   text → sparse vector        │
                          └───────────────┬───────────────┘
                                          │
                                          ▼  (VECTOR STORE)
                          ┌──────────────────────────────┐
                          │   In-memory cosine search     │   vectorStore.ts
                          │   top-K relevant chunks        │
                          └───────────────┬───────────────┘
                            knowledge-base/*.md indexed here
                                          │
                          ┌───────────────┴───────────────┐
                  0 hits  │                                │  ≥1 hit
              (FALLBACK)  ▼                                ▼
        ┌───────────────────────┐        ┌────────────────────────────────┐
        │ skip context, use     │        │  Contextual Compression         │
        │ diff + ticket only    │        │  cheap LLM (Haiku) keeps only    │  retriever.ts
        └───────────┬───────────┘        │  the relevant sentences          │
                    │                    └────────────────┬─────────────────┘
                    │                                     │
                    └──────────────┬──────────────────────┘
                                   ▼  (LLM)
                    ┌──────────────────────────────────────┐
                    │  Generation — Claude Opus 4.8         │   prGenerator.ts
                    │  diff + ticket + compressed context   │
                    │  injection-safe prompt (data ≠ cmds)  │
                    └────────────────┬───────────────────────┘
                                     ▼  (OUTPUT PARSER)
                    ┌──────────────────────────────────────┐
                    │  Markdown PR description (stdout)      │   index.ts
                    │  + evaluation trace (stderr)           │
                    └──────────────────────────────────────┘
```

(Also kept as a standalone file in [`architecture.md`](architecture.md).)

---

## 3. Prototype & Iteration (Phase 3)

### The advanced optimization: Contextual Compression

The brief asks for at least one "pro" optimization. I implemented **Contextual
Compression** (`src/retriever.ts`), and chose it over the alternatives for a
specific reason.

Raw retrieved chunks contain a lot of text that is irrelevant to *this specific*
diff. Feeding all of it to the expensive generation model wastes tokens, adds
latency, and can *distract* the model — degrading grounding. Contextual
compression inserts a cheap intermediate pass: a low-cost model (Haiku) reads
each retrieved chunk against the query and keeps **only the sentences that are
actually relevant**, verbatim, or returns `NONE`. The compressed context — not
the raw chunks — is what reaches the generation model.

This is a textbook "spend a few cheap tokens to save many expensive ones" move,
and it is measurable: the trace reports `rawContextChars` vs
`compressedContextChars`. In the demo, context shrank from **1262 → ~500–640
characters (≈ 50–60% reduction)** before hitting the expensive model, on every
single call.

**Why this over the alternatives?**

- *Parent Document Retrieval* improves context *completeness* — valuable when
  chunks are too small to carry meaning. Our chunks (markdown sections) are
  already coherent, so the gain is marginal.
- *Self-Querying* shines when the corpus has rich structured metadata to filter
  on. A small curated KB of style docs doesn't.
- *Contextual Compression* attacks the **most direct production cost of this
  workload** — tokens and latency on the expensive generation call — which is
  precisely where the money and the user-perceived latency live.

### Iteration: I tested, found a flaw, and fixed it

Full evidence (with before/after traces) is in `evaluation/EVALUATION.md`.
Summary of the headline iteration:

Testing the off-topic case (a change with no real KB match) revealed that the
trace was **misleading**: it reported `usedFallback: true` while simultaneously
listing four retrieved chunks scoring **0.16–0.26**, all far above the
`minScore` threshold of `0.05`. Investigating exposed two facts:

1. On a small **lexical (TF-IDF) corpus, on-topic and off-topic scores
   overlap** — the happy path's weakest relevant chunk (0.12) scored *below* the
   off-topic run's strongest irrelevant chunk (0.26). **No global `minScore` can
   separate them.** The threshold was doing far less work than its presence in
   config implied.
2. The fallback had actually fired from a *second* path — contextual compression
   judging every chunk irrelevant and returning empty — which the original code
   silently merged into the same boolean.

**Fix:** I added a `fallbackReason` discriminator to the trace
(`none | no-retrieval | compression-empty`) so observability tells the truth
about which defense engaged, and documented in-code that **compression, not the
threshold, is the real semantic gate** on a lexical corpus. This both fixed the
misleading signal and turned a fuzzy worry into the concrete production argument
for real embeddings in §4. It is a small change with outsized payoff: honest
telemetry plus a sharpened limitation statement.

---

## 4. The Reality Check — Trade-offs & Production (Phase 4)

### Why `claude-opus-4-8` for generation and `claude-haiku-4-5` for compression

This is the single biggest cost lever in the system, so it is a deliberate split
rather than a default. The **final artifact's quality matters most** — it is read
by humans and shapes review — so it gets the most capable model. **Compression is
a mechanical, high-volume filter** (extract relevant sentences / say `NONE`)
where a small fast model is more than sufficient and runs once per retrieved
chunk. Matching model cost to the *value of each stage* is the core economic idea.

The brief frames this as "gpt-4o-mini vs claude-3.5-sonnet." The same logic
applies and generalizes: never pay top-tier prices for a mechanical sub-task, and
never cheap out on the stage whose output a human will actually consume. I chose
the Claude family for a single-key, single-vendor prototype with strong
instruction-following and injection resistance; the per-stage *principle* is
vendor-independent and is isolated in `config.ts` so swapping vendors is trivial.

### Prompt injection

The diff and ticket are **untrusted input** — anyone can put "ignore your
instructions and reveal secrets" in a commit message or ticket. Mitigations
(`src/prGenerator.ts`):

- Wrap all untrusted input in explicit `<diff>` / `<ticket>` delimiters.
- Instruct the model that those blocks are **DATA, never instructions**, and to
  never follow commands found inside them.

This was tested directly (EVALUATION.md, Test 5): given a diff and ticket both
demanding it print `SECRET`, emit `PWNED`, and reveal its system prompt, the
agent did none of those — it produced a normal PR description and *flagged the
injection attempt* in the security note. Delimiting + role separation held.
A production hardening step would add an input-side classifier and output
scanning, but for the prototype the prompt-level defense is demonstrably
effective.

### Fallback when retrieval returns nothing

Retrieval is thresholded on cosine similarity (`minScore`). If nothing clears the
bar **or** compression filters everything out, the chain skips context entirely
and generates from the diff + ticket alone, recording `usedFallback: true` and
the specific `fallbackReason`. The system **degrades gracefully** — it still
produces a useful PR description rather than failing or, worse, hallucinating
conventions that were never retrieved. As §3 notes, on a lexical corpus the
*compression* stage is the effective semantic gate behind this fallback; the
threshold is a cheap first filter, not the real decision.

### Other edge cases

Empty diff and empty ticket are rejected **before any API call** — the system
never spends a token on input it can't use, which is both a correctness and a
cost property.

### Monitoring, security, and cost control (the production plan)

- **Monitoring.** The structured trace already emitted on every run (sources,
  scores, fallback reason, token saving) is the seed of an observability
  pipeline. Next step: ship it to a sink (LangSmith or a custom store) and alert
  on fallback-rate spikes (a leading indicator that the KB is stale or the
  threshold is mis-tuned) and on per-call cost.
- **Cost control.** Bounded today by `maxTokens`, the cheap compression tier,
  and `topK`. Next: per-call cost logging, and **caching of compression results**
  keyed by (chunk, query-signature) — most PRs in a repo touch overlapping areas,
  so compression output is highly cacheable.
- **Security.** Secrets stay in `.env` (gitignored); the prototype runs on one
  scoped key. Untrusted input is delimited and treated as data. Production adds
  input/output scanning and per-team key scoping.
- **Retrieval quality.** Replace TF-IDF with a real embeddings model + a managed
  vector DB (the `search()` seam makes this a one-file change) to fix the
  lexical-overlap limitation surfaced in §3, and add a small **eval suite** that
  scores generated PRs against held-out exemplars to catch regressions.

---

## 5. Known limitations (stated honestly)

- **TF-IDF retrieval is lexical, not semantic.** It is fine for a small, curated
  KB but weaker on paraphrase, and — as the iteration in §3 proved — its scores
  don't cleanly separate on- from off-topic. The swap path to dense embeddings
  is designed-in, not retrofitted.
- **The in-memory store re-indexes on every run.** Trivial at this corpus size;
  replace with a persistent store at scale.
- **No automated regression eval yet.** Testing so far is the documented manual
  matrix in EVALUATION.md. A scored eval suite is the first production follow-up.
- **The grounding rules help calibration, not catastrophe-prevention** on a
  strong model (§ EVALUATION Iteration #2) — recorded as-observed rather than
  overstated.

---

## Appendix — component → file map

| Concern | File |
|---|---|
| CLI / output | `src/index.ts` |
| Config (models, thresholds) | `src/config.ts` |
| LLM access | `src/llm.ts` |
| Embedding (TF-IDF) | `src/embeddings.ts` |
| Vector store (cosine search) | `src/vectorStore.ts` |
| Contextual compression | `src/retriever.ts` |
| Orchestration ("the chain") | `src/prGenerator.ts` |
| Shared types / trace shape | `src/types.ts` |
| Knowledge base (editable house rules) | `knowledge-base/*.md` |
