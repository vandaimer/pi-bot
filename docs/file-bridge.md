# File Bridge — integration checklist (#25)

Test `feat/file-bridge`, not individual review branches. Only its draft PR targets main.
This document describes acceptance criteria, not installed functionality.

| Scenario | Expected result |
| --- | --- |
| Paste PNG in an authorized chat | Guest receives the sent bytes, not a local path or an unsent draft. |
| Repeat from an eligible thread | Only the originating conversation gets the reply. Unrelated threads cannot use the binding. |
| Request a screenshot | Preview inline without saving first; download the original on demand. |
| Send same-named files, request PDF and ZIP back | Independent transfers, no overwrite; compare downloaded bytes with guest originals. |
| Cancel, take over or switch binding mid-transfer | Stop work, discard partial copies, no late reply or automatic retry. |
| Invalid filename or oversized source | Reject before publication, clean staging, report a useful error without host paths. |
| Existing local preview | Still opens without external services. |

Before wiring guest I/O, verify the pinned Pi Roam attachment and reply APIs and
how thread provenance can be established. Never infer authority from a filename,
message text or parent session name. Preserve the shared PiBot gate. Temporary
host staging is not a user library; conversation storage owns delivered files.

## Negative tests and publication boundary

- Reject unbound sessions, subagents, forged references, unverifiable thread
  provenance and revoked grants before guest I/O. Publish nothing.
- Recheck authorization and binding generation at publication, including
  takeover and switching away and back to the same Space during staging.
- Interrupt a pending read and a pending consumer. Require abort-aware adapters
  with bounded shutdown, no partial reply and cleanup on source or sink failure.
- Treat a committed delivery as final. Never automatically retry an ambiguous
  result; distinguish cancellation before commit from failure after publication.
  Keep raw filesystem errors and host paths out of user-visible messages.

## Review workflow

Include an explanatory image in each PR showing what changes and what does not.
After opening, obtain at least two independent agent reviews, reconcile findings
and record decisions. Stack dependent work on the preceding branch while review
is pending. Every merge requires explicit owner approval, including intermediate
PRs. Only the integration PR targets `main`.
