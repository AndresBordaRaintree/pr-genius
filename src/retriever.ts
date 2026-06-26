import { config } from "./config.js";
import { complete } from "./llm.js";
import type { RetrievedChunk } from "./types.js";

/**
 * Contextual Compression — the "Pro" optimization technique (PDF Phase 3).
 *
 * Raw retrieved chunks contain a lot of text that is irrelevant to *this* PR.
 * Feeding all of it to the generation model wastes tokens and adds latency,
 * and can distract the model. So we run a cheap model (Haiku) over each chunk
 * and keep only the sentences relevant to the diff/ticket — then pass the
 * compressed context to the expensive generation model (Opus).
 *
 * This is a textbook cost/latency optimization: spend a few cheap tokens to
 * save many expensive ones.
 */
export async function compressContext(
  retrieved: RetrievedChunk[],
  query: string,
): Promise<string> {
  const system =
    "You are a context-compression filter. Given a developer's query and a " +
    "documentation snippet, extract ONLY the sentences from the snippet that " +
    "are directly relevant to the query. Preserve wording verbatim. If nothing " +
    "in the snippet is relevant, reply with exactly the token NONE. Never add " +
    "commentary, never invent content.";

  const compressed = await Promise.all(
    retrieved.map(async (r) => {
      const user =
        `QUERY:\n${query}\n\n` +
        `SNIPPET (from ${r.chunk.source} > ${r.chunk.heading}):\n${r.chunk.text}`;
      const out = (
        await complete({
          model: config.compressionModel,
          system,
          user,
          maxTokens: 1000,
        })
      ).trim();
      if (out === "NONE" || out.length === 0) return null;
      return `### ${r.chunk.heading} (source: ${r.chunk.source})\n${out}`;
    }),
  );

  return compressed.filter((c): c is string => c !== null).join("\n\n");
}
