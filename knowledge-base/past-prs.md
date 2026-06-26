# Examples of Well-Written Past PRs

## feat(auth): add rate limiting to login endpoint

Summary: Brute-force attempts against `/login` were not throttled, exposing
us to credential-stuffing. This adds a sliding-window rate limiter (5
attempts / 15 min per IP) in front of the auth handler.

Changes:
- Add `RateLimiter` middleware in `src/auth/rateLimiter.ts`.
- Wire it into the login route.
- Return HTTP 429 with a `Retry-After` header when the limit is exceeded.

Testing: unit tests for the window logic; integration test asserting 429
after 5 failures. Verified locally with a loop script.

## fix(api): return 404 instead of 500 for unknown user IDs

Summary: Looking up a missing user threw and surfaced as a 500, leaking a
stack trace. The ticket flagged it as a security and UX issue.

Changes:
- Guard the lookup in `src/api/users.ts` and return a typed 404 response.
- Add a regression test for the missing-ID path.

Testing: new test `users.test.ts` covers found and not-found cases.

## perf(search): batch embedding calls

Summary: The search path embedded documents one at a time, causing an N+1
pattern and high latency. Batching cut p95 latency from 1.8s to 400ms.

Changes:
- Replace per-document calls with a single batched request.
- Add an explicit 5-minute cache TTL on repeated queries.

Testing: benchmark script in `scripts/bench-search.ts`; latency numbers
recorded in the PR.
