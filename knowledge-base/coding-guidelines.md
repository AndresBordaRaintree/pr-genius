# Engineering Guidelines

## Authentication and security

All authentication code lives under `src/auth`. Never log tokens, passwords,
or secrets. User-supplied input must be validated at the system boundary.
Any change touching auth requires a security note in the PR describing the
threat considered and how it is mitigated.

## Error handling

Fail loudly at boundaries, never swallow errors silently. API handlers
return typed error responses; internal functions throw. Do not add
fallbacks or defensive checks for states that cannot happen.

## Database migrations

Schema changes go through versioned migration files in `migrations/`.
A PR with a migration must call it out explicitly and describe whether it
is backward compatible and how to roll back.

## Performance

Avoid N+1 queries. Cache only with an explicit TTL. Any change that affects
a hot path should include a note on the expected latency or token impact.

## Testing requirements

Every bug fix ships with a regression test. New features include unit tests
for the core logic and at least one integration test for the happy path and
one for an empty/invalid input edge case.
