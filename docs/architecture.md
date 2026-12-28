# Feature boundaries

PiBot keeps one session, one consent gate and one `act` tool. Features must not
create alternate paths to a guest. The first slice is browser URL handling;
preview and command execution still use their existing modules.

- Put feature-specific schemas, policy and tests under `features/<name>/`.
  A feature must not import another feature. Share pure policy across trust
  boundaries, but validate independently on each side.
- Compose schemas in `features-contract.ts`, worker actions in
  `features-worker.ts`, and server capabilities in `features-server.ts`.
  Core files import these entry points, not feature directories. Keep server
  dependencies out of the worker and wire schema. Add a web entry point only
  when a feature needs UI.
- The worker selects exactly one action before calling any RPC. Keep session
  checks, cancellation, interruption reporting and the no-replay rule shared.
  The server remains authoritative even if a caller bypasses the worker.
- Add portable tests under `features/<name>/tests/*.test.ts`. Extend the
  combination matrix in `test/actions.test.ts` when adding an action. Run
  `npm test` and verify packaged files with `npm pack --dry-run`.

This is source organization, not runtime feature toggling. Removing an RPC or
changing a wire schema requires a compatibility review and versioning.
