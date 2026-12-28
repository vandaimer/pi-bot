# Feature boundaries

PiBot keeps one session, one consent gate and one `act` tool. Features must not
create alternate paths to a guest. Browser URL validation and HTTP previews have separate
feature directories. The command gate remains shared.

- Put feature-specific schemas, policy and tests under `features/<name>/`.
  A feature must not import another feature. Share pure policy across trust
  boundaries, but validate independently on each side.
- Compose schemas in `features-contract.ts`, worker actions in
  `features-worker.ts`, and server capabilities in `features-server.ts`.
  Core files import these entry points, not feature directories. Keep server
  dependencies out of the worker and wire schema. Compose optional UI in `features-web.tsx`.
- The worker selects exactly one action before calling any RPC. Keep session
  checks, cancellation, interruption reporting and the no-replay rule shared.
  The server remains authoritative even if a caller bypasses the worker.
- Add portable tests under `features/<name>/tests/*.test.ts`. Extend the
  combination matrix in `test/actions.test.ts` when adding an action. Run
  `npm test` and verify packaged files with `npm pack --dry-run`.

This is source organization, not runtime feature toggling. Removing an RPC or
changing a wire schema requires a compatibility review and versioning.

## Optional web contributions

Use the [Pi Threads composition pattern](https://github.com/vandaimer/pi-threads/blob/3d3f0b1/CONTRIBUTING.md#optional-features): core owns invariants, optional behavior plugs into small typed slots, and removal is tested. This is a build-time convention, not a feature flag service.

### Where changes belong

| Responsibility | Owner | Rule |
| --- | --- | --- |
| Identity, exclusive consent, cancellation, manual handback, session fence | Core server and worker | Never optional. Verify at the operation boundary, even when the UI looks ready. |
| Cua CLI, MCP and process management | Server adapters and desktop helper | Keep host details out of the web and worker facets. |
| Which session to render, when to refresh, which status to show | `workspace-view.ts` and `connection.ts` | Derive one view from the latest inspection. A remembered session does not authorize actions. |
| Owner actions, focus listeners, RPCs and effects | `web.tsx` | Keep consent prompts and connection recovery available without optional UI. |
| Agent menu and creation instructions | `features/<name>/web.tsx` | Receive only display data through `features-web.tsx`. Never pass a session handle, ticket or RPC client. |

### Adding or removing a contribution

1. Start with the behavior that must still work without it. If removing it could weaken access checks, it belongs in core.
2. Define a narrow slot and a safe default in `features-web.tsx`. Register the component once at module scope. Do not scatter availability checks through JSX. Keep hooks in the component and undo listeners on unmount.
3. Keep web features independent of one another. Only the composition module imports feature implementations. The current slots share the host React runtime and the plugin stylesheet. The architecture test checks literal imports as a review aid, not a security boundary.
4. Extend the package allowlist and removal matrix when adding file types or slots. Run `npm test` and `npm run check:features` from a checkout with Node, npm, tar and Pi Roam available. The matrix packs the plugin, deletes the relevant folders and registrations in temporary copies, then runs plugin checks and boundary/view tests for all four compositions. It does not exercise a live desktop.

Without the menu, the workspace header still shows the linked computer and its controls. Without the guide, discovery, retry, authorization and unlink still work. Neither removal changes a wire schema or stored data.

### Next slices

Keep picker and recovery presentation in `space-picker.tsx` with display data derived by `picker-view.ts`. Selection resolves against the current workspace inventory; authorization remains a separate action. Next, isolate desktop presentation from input transport. Do not replace independent security checks with UI-derived state or a global feature registry.

### HTTP previews

`features/previews/` owns the preview schemas, worker instructions, allowed ports and server lifecycle. The worker and server share `ports.ts`, never Node networking code. `forward.ts` supplies the live adapter to the server factory so importing the feature does not cache a Space name. Core still owns session checks, cancellation and revocation. This is not a removal switch: removing previews would require a coordinated change to permissions, guidance, handlers and the wire contract.
