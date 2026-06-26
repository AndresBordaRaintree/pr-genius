# Architecture — Data Flow

The required diagram for the assignment: **User → Embedding → Vector Store →
LLM → Output Parser**, mapped to this system.

```
            ┌────────────────────────────────────────────────────────────┐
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

## Component → file map

| Stage in the diagram | File |
|---|---|
| Embedding | `src/embeddings.ts` |
| Vector Store | `src/vectorStore.ts` |
| Retrieval + Contextual Compression | `src/retriever.ts` |
| Orchestration ("the chain") | `src/prGenerator.ts` |
| LLM access | `src/llm.ts` |
| Output / CLI | `src/index.ts` |
