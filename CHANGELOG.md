# PiBot Space

## Unreleased
- Separate the Space picker and recovery view from workspace effects. Keep selection tickets and consent actions in the workspace.

- Separate the agent menu and setup guide from workspace connection and refresh policy. No changes to permissions or the wire protocol.

- Use Cua CLI inventory and readiness instead of reading QEMU state and host processes. Retain the creation pin. Enable experimental macOS hosts for local Ubuntu VMs.
- Use CLI-only Cua MCP over private stdio for desktop screenshots, mouse, keyboard, clipboard and guest browser opening. No native Node SDK required. Use a Node watchdog for local CLI forwards.
- Detect `cua` and `cua-spaces` on the server. Keep setup help visible even before the CLI is installed and retry discovery on refresh.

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
