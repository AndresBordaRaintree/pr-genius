import "dotenv/config";

/**
 * Central configuration. Choosing the model per stage is an architectural
 * decision (see docs/TDD.md, Phase 4): we use a cheap model for context
 * compression and the most capable model for the final generation.
 */
export const config = {
  // Final PR generation: quality over cost/latency.
  generationModel: process.env.GENERATION_MODEL ?? "claude-opus-4-8",

  // Contextual compression: a mechanical, high-volume task -> cheap model.
  compressionModel: process.env.COMPRESSION_MODEL ?? "claude-haiku-4-5",

  // How many chunks to retrieve from the vector store before compressing.
  topK: 4,

  // Minimum similarity threshold. Below this we treat it as "the vector store
  // found nothing relevant" and trigger the fallback.
  minScore: 0.05,

  knowledgeBaseDir: "knowledge-base",
} as const;

if (!process.env.ANTHROPIC_API_KEY) {
  console.error(
    "\n❌ Missing ANTHROPIC_API_KEY.\n" +
      "   Copy .env.example to .env and paste your API key.\n",
  );
  process.exit(1);
}
