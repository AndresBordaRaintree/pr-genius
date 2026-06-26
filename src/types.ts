// Shared types used across the app.

/** A knowledge chunk (a slice of the knowledge base) already vectorized. */
export interface Chunk {
  /** Which knowledge-base file it came from. */
  source: string;
  /** Section title (markdown heading). */
  heading: string;
  /** The chunk text. */
  text: string;
  /** Sparse TF-IDF vector: token -> weight. */
  vector: Map<string, number>;
}

/** Result of a vector-store search. */
export interface RetrievedChunk {
  chunk: Chunk;
  /** Cosine similarity with the query (0 to 1). */
  score: number;
}

/** Pipeline input: what the user wants turned into a PR description. */
export interface PRInput {
  /** The git diff (output of `git diff`). */
  diff: string;
  /** The associated Jira ticket / task (free text). */
  ticket: string;
}

/** Pipeline output. */
export interface PRResult {
  description: string;
  /** Trace for evaluation: what was retrieved and how decisions were made. */
  trace: {
    retrieved: { source: string; heading: string; score: number }[];
    usedFallback: boolean;
    /**
     * Why the fallback fired (or didn't). Distinguishing these matters for
     * observability: a high-scoring retrieval that still falls back (because
     * compression judged everything irrelevant) is NOT the same operational
     * signal as the vector store returning nothing.
     */
    fallbackReason: "none" | "no-retrieval" | "compression-empty";
    compressedContextChars: number;
    rawContextChars: number;
  };
}
