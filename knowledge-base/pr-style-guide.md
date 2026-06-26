# Pull Request Style Guide

## Title format

PR titles follow Conventional Commits: `type(scope): summary`.
Allowed types: feat, fix, refactor, perf, docs, test, chore, build.
Keep the title under 72 characters and use the imperative mood
("add", "fix", not "added", "fixes").

## Summary section

The summary must explain the WHY before the WHAT. Link the business
motivation from the ticket. Reviewers should understand the intent in
under 30 seconds. Avoid restating the diff line by line.

## Changes section

Use a bullet list grouped by area (API, UI, data, infra). Each bullet
states the concrete change, not the intention. Mention any new
dependencies, env vars, or migrations explicitly.

## Testing section

Describe how a reviewer can verify the change locally, and which
automated tests cover it. Never claim manual testing that the diff does
not support.

## Breaking changes

If the PR changes a public API, a config key, or a database schema, add a
`## Breaking changes` section near the top describing the migration path.
