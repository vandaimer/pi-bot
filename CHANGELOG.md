# PiBot Space

## Unreleased

## [0.2.2] — Cua discovery and desktop responsiveness (public beta)

- Find either `cua` or `cua-spaces` on the Pi server. Show setup help even before installation and retry discovery on refresh.
- Check Space readiness through the Cua CLI instead of inspecting QEMU processes. Keep the VM creation identity pinned. macOS hosts are experimental; Linux remains the test host.
- Use the Cua CLI for desktop input, screenshots, clipboard and guest browser launch without a native Node SDK. Monitor preview forwards with a Node watchdog.
- Avoid overlapping access checks when the server responds slowly.
- Separate the picker, desktop, clipboard, previews and worker guidance. Check the packaged plugin and exercise onboarding with a simulated Space in CI.

## [0.2.1] — Public beta

- Keep host tools blocked in previously linked chats for the lifetime of the loaded plugin. A failed authorization check does not allow fallback to host tools.
- Recover automatically from transient connection checks without replaying commands or authorization requests.
- Include the setup test fixture in source packages and check preview expiry, reopening and revocation on real loopback sockets with a synthetic transport.

- Route computer tasks to PiBot before tool selection and block other agent tools, including public host forwarding, while the session is linked. Ask before unsolicited local previews.

- Show verified VM state separately from desktop control and linking, with recovery steps and explicit unlinking.
- Guide the bound agent to use the visible VM browser for ordinary requests and select supported local HTTP ports before starting previews. Return actionable hints for unsupported ports.

- Check the local QEMU process before offering a Space or granting control and during use. Block stale running registrations after a reboot without deleting consent or changing the saved control mode.

- Recover the Space picker after a confirmed session deletion. Distinguish archived, missing and unverifiable sessions without silently revoking access on lookup failures.

- Keep registered local Linux VMs visible when stopped, starting or missing their QEMU files. Show a recovery hint instead of silently skipping the VM. Refresh during reported creation and startup without granting access.


- Show **How to create a Space** in the picker, even when no compatible VM is running. The guide explains how to create a separate VM using Cua without deleting an existing Space.
- Document direct installation from GitHub and how to switch Spaces.

## [0.2.0] — initial preview

- Connect one private Pi Roam session to an existing local Cua Linux Space with explicit, revocable owner consent.
- Use Chat, Split or Desktop views with a resizable divider and saved layout preferences.
- Require fresh, single-use selections before creating a binding. Check the local QEMU runtime as well as the VM metadata.
- Observe the desktop, take over, transfer plain text on demand and return control.
- Run guest commands and open temporary loopback HTTP previews.
- Check local prerequisites and binding state with `node scripts/setup.ts doctor`. Open PiBot from Home to select a running Space, create a private session and authorize access. Revoke in the same app.

No automatic VM creation or migration from older controllers. See README.md for setup and removal and SECURITY.md for trust boundaries and release checks.
