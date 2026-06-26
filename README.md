# PR Genius — RAG agent for Pull Request descriptions

PR Genius turns a **git diff + a ticket** into a clean, convention-compliant
**Pull Request description**. It uses Retrieval-Augmented Generation (RAG):
before writing, it retrieves your team's engineering guidelines, PR style
guide, and similar past PRs, so the output follows *your* conventions instead
of generic boilerplate.

Built for the assignment **"Strategic Blueprint: From Prototype to
Production-Ready LLM Features."** See [`docs/TDD.md`](docs/TDD.md) for the full
design rationale (the "why").

## What it does (the pipeline)

```
diff + ticket ─▶ build query ─▶ retrieve (vector store) ─▶ contextual
                                                            compression
                                                                │
        PR description  ◀── generate (Claude Opus) ◀────────────┘
```

1. **Retrieve** relevant chunks from the knowledge base (TF-IDF + cosine).
2. **Compress** each chunk with a cheap model (Claude Haiku), keeping only what
   is relevant to this change — saves tokens and latency.
3. **Generate** the PR description with the most capable model (Claude Opus),
   grounded in the diff, ticket, and compressed context.

## Requirements

- Node.js 20+
- An Anthropic API key

## Setup

```bash
npm install
cp .env.example .env      # then paste your real key into .env
```

> On Windows PowerShell use `copy .env.example .env`.

## Run

Run the bundled demo (a "rate-limit the password reset endpoint" change):

```bash
npm run demo
```

Use your own files:

```bash
npm start -- --diff path/to/change.diff --ticket path/to/ticket.txt
```

Or pipe a live diff straight from git:

```bash
git diff main | npm start -- --ticket path/to/ticket.txt
```

The **PR description** is printed to stdout. The **evaluation trace** (what was
retrieved, scores, whether the fallback fired, token savings) is printed to
stderr, so you can redirect just the description:

```bash
npm run demo > PR.md
```

## Project layout

```
pr-genius/
├─ src/
│  ├─ index.ts          CLI entry point
│  ├─ config.ts         models + thresholds (the per-stage model choice)
│  ├─ llm.ts            Claude client wrapper
│  ├─ embeddings.ts     local TF-IDF embeddings
│  ├─ vectorStore.ts    in-memory cosine-similarity retriever
│  ├─ retriever.ts      contextual compression (the optimization)
│  ├─ prGenerator.ts    orchestration layer / the RAG "chain"
│  └─ types.ts
├─ knowledge-base/      the docs the agent retrieves from (edit these!)
├─ examples/            sample diff + ticket for the demo
├─ docs/                Technical Design Document + architecture diagram
└─ evaluation/          where to record traces / hallucination fixes
```

## Customize it for your team

Drop your own `.md` files into `knowledge-base/` (style guides, conventions,
exemplar PRs). They are indexed automatically on the next run — no code change.

## Edge cases handled

- **Empty diff or ticket** → validation error before any API call.
- **Vector store finds nothing relevant** → falls back to diff + ticket only,
  and the trace flags `usedFallback: true` plus a `fallbackReason`
  (`no-retrieval` vs `compression-empty`) so you know *which* gate fired.
- **Prompt injection** → the diff and ticket are wrapped in delimiters and the
  model is instructed to treat them as data, never as instructions.

## Cost & model choice

| Stage | Model | Why |
|---|---|---|
| Contextual compression | `claude-haiku-4-5` | High-volume, mechanical → cheapest model |
| PR generation | `claude-opus-4-8` | Quality matters most for the final artifact |

Override either via `GENERATION_MODEL` / `COMPRESSION_MODEL` in `.env`.
