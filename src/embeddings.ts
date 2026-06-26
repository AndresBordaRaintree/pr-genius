/**
 * Local TF-IDF embeddings.
 *
 * Why not a hosted embeddings model? So the prototype runs with ONE API key
 * (Claude's) and with no extra cost or external services. TF-IDF + cosine
 * similarity is good enough to retrieve relevant chunks over a small knowledge
 * base. In production this would be swapped for a real embeddings model (see
 * docs/TDD.md, "Trade-offs").
 *
 * The interface (vectorize + cosine similarity) is identical to a dense
 * embedding, so the rest of the system does not change if we make the swap.
 */

/** Tokenize: lowercase, strip punctuation, split on whitespace. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9áéíóúñ_]+/gi, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/** Term frequency for a single document. */
function termFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const tok of tokens) tf.set(tok, (tf.get(tok) ?? 0) + 1);
  return tf;
}

/**
 * Compute IDF (inverse document frequency) over the whole corpus.
 * Calculated once when the knowledge base is loaded.
 */
export function computeIdf(docs: string[][]): Map<string, number> {
  const df = new Map<string, number>();
  for (const tokens of docs) {
    for (const tok of new Set(tokens)) df.set(tok, (df.get(tok) ?? 0) + 1);
  }
  const idf = new Map<string, number>();
  const N = docs.length;
  for (const [tok, count] of df) idf.set(tok, Math.log((N + 1) / (count + 1)) + 1);
  return idf;
}

/** Turn a text into a sparse TF-IDF vector (token -> weight). */
export function embed(text: string, idf: Map<string, number>): Map<string, number> {
  const tf = termFreq(tokenize(text));
  const vec = new Map<string, number>();
  for (const [tok, freq] of tf) {
    // Terms not seen in the corpus get a neutral IDF (1).
    vec.set(tok, freq * (idf.get(tok) ?? 1));
  }
  return vec;
}

/** Cosine similarity between two sparse vectors. Returns a value in 0..1. */
export function cosineSimilarity(
  a: Map<string, number>,
  b: Map<string, number>,
): number {
  let dot = 0;
  // Iterate over the shorter vector for efficiency.
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const [tok, w] of small) {
    const other = large.get(tok);
    if (other !== undefined) dot += w * other;
  }
  const magA = Math.sqrt([...a.values()].reduce((s, w) => s + w * w, 0));
  const magB = Math.sqrt([...b.values()].reduce((s, w) => s + w * w, 0));
  if (magA === 0 || magB === 0) return 0;
  return dot / (magA * magB);
}
