import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Chunk, RetrievedChunk } from "./types.js";
import { computeIdf, embed, tokenize, cosineSimilarity } from "./embeddings.js";

/**
 * In-memory vector store.
 *
 * Loads every markdown file in the knowledge-base directory, splits each into
 * chunks (one per `##` heading), and vectorizes them with TF-IDF. Retrieval is
 * a cosine-similarity search — the same contract as a hosted vector DB, just
 * local and dependency-free for the prototype.
 */
export class VectorStore {
  private chunks: Chunk[] = [];
  private idf = new Map<string, number>();

  /** Load and index the knowledge base from a directory of .md files. */
  static fromDirectory(dir: string): VectorStore {
    const store = new VectorStore();
    const rawChunks: { source: string; heading: string; text: string }[] = [];

    const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
    for (const file of files) {
      const content = readFileSync(join(dir, file), "utf8");
      for (const section of splitByHeading(content)) {
        rawChunks.push({ source: file, ...section });
      }
    }

    if (rawChunks.length === 0) {
      throw new Error(`No .md knowledge found in "${dir}".`);
    }

    // IDF needs the whole corpus, so tokenize everything first.
    const tokenized = rawChunks.map((c) => tokenize(`${c.heading}\n${c.text}`));
    store.idf = computeIdf(tokenized);

    store.chunks = rawChunks.map((c) => ({
      ...c,
      vector: embed(`${c.heading}\n${c.text}`, store.idf),
    }));

    return store;
  }

  /** Return the top-k chunks most similar to the query, best first. */
  search(query: string, topK: number): RetrievedChunk[] {
    const queryVec = embed(query, this.idf);
    return this.chunks
      .map((chunk) => ({ chunk, score: cosineSimilarity(queryVec, chunk.vector) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  get size(): number {
    return this.chunks.length;
  }
}

/** Split markdown into sections keyed by `##` headings. */
function splitByHeading(
  markdown: string,
): { heading: string; text: string }[] {
  const lines = markdown.split("\n");
  const sections: { heading: string; text: string }[] = [];
  let heading = "Intro";
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text) sections.push({ heading, text });
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(/^#{2,3}\s+(.*)/);
    if (match) {
      flush();
      heading = match[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}
