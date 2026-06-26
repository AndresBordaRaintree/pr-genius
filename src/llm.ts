import Anthropic from "@anthropic-ai/sdk";

// The SDK reads ANTHROPIC_API_KEY from the environment automatically.
const client = new Anthropic();

export interface CompleteOptions {
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
}

/**
 * A simple Claude call that returns only the text.
 * We centralize LLM access here so error handling isn't repeated.
 */
export async function complete(opts: CompleteOptions): Promise<string> {
  const res = await client.messages.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 4000,
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
  });

  // A response can have several blocks; keep the text ones.
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}
