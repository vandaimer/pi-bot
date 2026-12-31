# PiBot contributor instructions

Read `docs/architecture.md` and the target feature before editing. Review the diff against the **immediate PR base**, not only against main.

## Ownership is a requirement, not a naming preference

- Put feature-specific schemas and RPCs, handlers, worker actions, guidance, UI, lifecycle state and tests in `features/<name>/`. Never import a sibling feature. A root helper named after a feature is not isolation.
- Root entry points own shared safety and lifecycle only: authenticated session, pinned identity, consent intervals, cancellation, no replay, tool grants and disposal. Do not copy any of those checks into optional code as a substitute for core enforcement. No extra guest execution path.
- Wire contributions through `features-contract.ts`, `features-server.ts`, `features-worker.ts` and `features-web.tsx`. Keep portable selection and CLI planning in `features-actions.ts` and `features-adapter.ts` respectively. Bridges **register**, they do not implement handlers. Keep the two portable modules free of Pi Roam runtime imports.
- If a new shared seam is necessary, make it feature-neutral, document why and test it independently. Do not add a conditional per feature to `server.ts`, `worker.ts`, `contract.ts`, `worker-guidance.ts`, `web.tsx` or the execution gate.
- For a new cross-facet module, mark each import and registration line in the bridges with `// @feature <name>`. Removal must need only deletion of that folder and those lines. Never tag core, shared policy, tests or fallback implementations. Simple optional `web.tsx` slots use the separate slot matrix. Update the package allowlist for new file types.
- No new global state, host paths from agents or public routes. Keep handlers bounded, revocable and fail closed. Review wire compatibility before changing an RPC.

## Before requesting review

1. Run `npm test`, strict TypeScript (`tsc --project tsconfig.json --strict --noEmit`), `pi-roam plugin check .`, `npm pack --dry-run` and `npm run check:features` with the pinned toolchain from `.github/ci`. Run `npm run test:browser` for web changes. Never use a real grant for a fixture.
2. Explain every change outside the feature folder. Inspect the packaged removal build; do not weaken the tests, expand exceptions or skip the reduced matrix to pass CI. Add a negative test for new boundaries.
3. Include a diagram or screenshot **in every PR body**, label mock data, and state what changes, what does not and what still needs live validation. After opening, obtain at least two independent agent reviews per PR; reconcile findings, fix or document them and rerun checks. Repeat review on substantial rewrites.
4. Stack dependent PRs without waiting for merge. Keep one cumulative testing branch and a single final draft to `main`. Every merge, including intermediate merges, requires explicit owner approval. Do not change the live installation without permission.
