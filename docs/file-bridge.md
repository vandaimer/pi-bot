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
