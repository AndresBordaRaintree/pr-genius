import { readFileSync } from "node:fs";
import { config } from "./config.js";
import { PRGenerator } from "./prGenerator.js";

/**
 * CLI entry point.
 *
 * Usage:
 *   npm run demo
 *   npm start -- --diff path/to.diff --ticket path/to-ticket.txt
 *   git diff | npm start -- --ticket path/to-ticket.txt   (diff from stdin)
 */
async function main() {
  const args = parseArgs(process.argv.slice(2));

  const diff = args.diff
    ? readFileSync(args.diff, "utf8")
    : await readStdin();
  const ticket = args.ticket ? readFileSync(args.ticket, "utf8") : "";

  if (!diff.trim()) {
    console.error(
      "No diff provided. Pass --diff <file> or pipe `git diff` via stdin.",
    );
    process.exit(1);
  }

  console.error("⏳ Generating PR description...\n");
  const generator = PRGenerator.create();
  const result = await generator.generate({ diff, ticket });

  // The PR description goes to stdout (so it can be piped/redirected).
  console.log(result.description);

  // The evaluation trace goes to stderr (so it doesn't pollute the output).
  console.error("\n──────── EVALUATION TRACE ────────");
  console.error(JSON.stringify(result.trace, null, 2));
  console.error(
    `\nModels: generation=${config.generationModel}, ` +
      `compression=${config.compressionModel}`,
  );
  if (result.trace.usedFallback) {
    console.error(
      "⚠️  Fallback used: no relevant team docs were retrieved for this change.",
    );
  }
}

interface Args {
  diff?: string;
  ticket?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--diff") args.diff = argv[++i];
    else if (argv[i] === "--ticket") args.ticket = argv[++i];
  }
  return args;
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve("");
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data));
  });
}

main().catch((err) => {
  console.error(`\n❌ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
