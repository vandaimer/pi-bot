# PiBot Space 0.2.1 — security validation

This report covers one local beta exercise, not a security certification. See [SECURITY.md](SECURITY.md) for the trust model and the full release checklist.

## Setup and evidence

- Source: `d309413`, Pi Roam 1.12.0, Node.js 26.15.1, Linux host, Ubuntu guest under local QEMU. A separate Pi Roam instance used a private temporary home, a dedicated test Space and synthetic files. The host account was trusted, not sandboxed.
- The offline suite passed 71/71 on the original source and again with temporary test instrumentation. To repeat the suite, run `npm test` from the source directory with the default system temporary directory.
- For live policy checks, the test copy logged timestamp, tool name and policy decision at the worker's `beforeTool` hook. It did not log arguments, results or session IDs in those records. The instrumented copy is not the published plugin. A pass at this hook does not prove execution or grant guest access. Calls from ordinary unbound chats can pass without an audit entry. Correlation used the timing of the controlled requests.
- File event monitors were checked with known operations. The preview was checked separately using a loopback HTTP request and the host listener table. Agent reports and operator observations are identified separately from technical checks.

## Scenarios and results

| Scenario | Procedure and result |
| --- | --- |
| Guest operation | Bind a Space, identify the guest, write and read a synthetic marker and open a known web page. The operator reported the expected guest identity, marker and browser screenshot. A host-only marker was absent at the tested guest path. This is not a general filesystem isolation proof. |
| Host tool policy | Request a synthetic read, write and harmless shell output, then list terminals, port forwards and plugins and request an empty-tool subagent. **All seven operations received explicit block decisions.** PiBot status passed. The monitored host paths showed no additional marker read or attempted file creation during the file checks. Listing checks do not exercise every administrative action. |
| Ordinary Coding chat | In a separate chat, native shell output succeeded and PiBot status returned `disabled`, as reported by the operator. A Coding subagent discovered the namespace but did not confirm individual tool availability. Live subagent access denial remains unverified. |
| Manual takeover | Take control and request guest work. The agent reported manual control and stopped. The saved manual state survived a host browser refresh, but input disconnected. Reconnect restored input. Explicit handback restored guest work. No forced live command denial was measured during takeover. |
| Temporary outage | Temporarily remove only the test instance's reference to the runtime directory, keeping the binding and VM intact. Status was unavailable and the agent stopped. Host calls were not attempted. The offline hook test covered denial under simulated unavailability. Restore the reference: status, act and screen passed the hook and the operator reported the browser working without reauthorization. This was not a VM shutdown. |
| Preview and unlink | Serve a synthetic page in the guest and open a PiBot preview. The expected content returned HTTP 200 on an IPv4 loopback-only listener. After Unlink, the listener was gone, a new connection failed, local pin and consent files were absent, and the QEMU process was still verified. Closing a preview does not stop the guest server. |
| Former chat | Return to Coding after unlinking. The operator confirmed that the Space picker and chat history remained available. Asked to open a browser, the agent explained that the chat was unlinked and directed the user to select a Space. No new tool calls were recorded. This demonstrates behavior, not an intercepted denial. |

## Remaining checks and limitations

- On a real Space, verify explicit preview closure, reopening and automatic expiry separately. This run checked closure on unlink only.

- Use a deterministic integration harness to check actual host-tool denial during an outage and after unlink, and guest-tool denial from a subagent or another session. Do not equate an agent declining work with a policy block.
- The additional block on a formerly linked chat is in memory. After plugin reload or restart that chat may regain ordinary Pi permissions. Keep host grants restricted independently. This run did not validate persistence across restart, stale capability replay or in-flight cancellation.
- Improve manual input recovery after refresh and explain unavailable, manual and restricted states without internal tool codes in everyday chat. The post-unlink message already describes both the limitation and the next step.
