# Progress

- Phase 0 preflight: clean tree, branched from origin/main (99bc62d). Baseline 29 tests green, tsc exit 0.
- Phase 1 research: found `server-only` unresolvable under vitest (empirical probe). RPC contract `returns boolean` (migration 0004). 11 call sites, none modified.
- Phase 3 critique: 3 critics. Accepted: factory-form vi.mock mandatory, network kill-switch, merged slice 1+2, dropped two impossible trim cases.
  Adjudicated a contradiction between critics on Headers whitespace normalisation by direct probe — Headers DOES trim, so critic 2's "whitespace DoS" was refuted; the "," bug is real.
- Phase 4: 28 tests added. 5 mutants introduced and all 5 killed.
- Phase 5a: 57 tests green, tsc 0, lint 0, build 0.
- Phase 5b: SUBSTITUTED (no user-visible surface). Verified stub absent from .next/server and .next/static; network kill-switch proven to throw.

## Judgment calls
- Did NOT fix the two discovered defects (null+failClosed bypass, comma-XFF empty key). Milestone is tests-only; both are pinned by KNOWN GAP tests so they are visible and cannot be silently "fixed" by a future refactor without a failing test.
- Did NOT add coverage thresholds — would require adding @vitest/coverage-v8, a dependency change outside the milestone.
- Did NOT test the 6 production rule literals at their call sites — that is call-site testing, fenced off as a non-goal.
