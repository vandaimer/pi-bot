# PiBot Space

> [!IMPORTANT]
> **Public beta.** Run Pi Roam and Cua under the same account. Linux is the test host; macOS is experimental; initial manual testing on a Mac succeeded, but the full release checklist remains open. Windows needs a different private consent store.

![PiBot Space illustration: a Pi Roam chat alongside a local Ubuntu desktop](docs/images/cover.png)

**Give your Pi Roam agent a local Ubuntu desktop.** Watch it use a browser, build a small web app and share a local preview. Take the mouse and keyboard when you need them, then hand control back.

[Public beta · v0.2.2](https://github.com/vandaimer/pi-bot/releases/tag/v0.2.2) · [Install](#install-from-github) · [Requirements](#requirements) · [Security](SECURITY.md) · [Report a bug](https://github.com/vandaimer/pi-bot/issues/new) · [MIT](LICENSE)

PiBot links **one private Pi Roam session to one existing Cua Space** with your explicit, persistent permission. It does not create VMs, isolate their network traffic or require a public tunnel. This beta is for a single owner. Real-world recovery and tool isolation are still being evaluated.

## Install from GitHub

**Before you install:** use a dedicated OS account and a disposable Space without secrets or shared personal folders. Read the [requirements](#requirements) and [security boundaries](SECURITY.md). PiBot is not a host sandbox.

1. In Pi Roam, open **Plugins → Add plugin**.
2. Paste `git:github.com/vandaimer/pi-bot@tags/v0.2.2` into **Source** and select **Look up**.
3. Review the source and permissions, verify **PiBot Space 0.2.2** and select **Install**.
4. Open **PiBot** from Home or Switch app. Choose the running Space. Review the persistent shell, desktop and preview grant, then select **Authorize and connect**. No session ID or restart is required.
5. Confirm that only the owner can message the new session. Check for a live desktop, then try the prompt below. If a check fails, stop and see [Troubleshooting](#troubleshooting).

This pins the beta. To follow development on `main` instead, use `https://github.com/vandaimer/pi-bot.git` as the source. Check the [release notes](https://github.com/vandaimer/pi-bot/releases) before changing versions.

Alternatively, clone the repository or extract the source ZIP into a permanent folder on the Pi server. Enter the full path of the folder containing `plugin.json` as the source in step 2. Keep the folder in place while the plugin is installed.

## First connection

![Choose a Space, authorize access, then work together in chat and on the desktop](docs/images/how-it-works.png)

Open **PiBot** from Home, select a running Space and review the permission request. PiBot creates the private session for you. The screenshots below use a simulated Space named `demo`.

| Choose the computer | Review access |
| --- | --- |
| ![PiBot listing a local Linux Space named demo](docs/images/picker.png) | ![The owner reviews persistent permissions before connecting](docs/images/authorize.png) |

Open the linked chat in **Coding** or the **PiBot** app to continue the same Pi Roam session with the same history, Space and permissions. Switching views does not revoke access. A new Coding chat does not inherit PiBot access. To take control of the desktop, choose **Split** or **Desktop** in PiBot and use the desktop toolbar.

## Requirements

| Where | What you need |
| --- | --- |
| Pi server | Linux or experimental macOS, Node.js 26.15.1 or later, Pi Roam 1.12 with a model provider |
| Cua | [Cua CLI](https://github.com/trycua/cua#readme) with built-in `cua mcp` and `cua sb exec` supporting stdin and `--cwd` (tested with CLI 0.35.6); one ready local VM. Cua chooses the runtime. |
| Guest | Ubuntu 24.04 with cua-spacesd desktop, `/home/cua`, Bash and GNU `timeout` |

PiBot uses `cua sb ls --local --json` and `cua sb info local:NAME --json`. The CLI id is reusable, so the existing creation pin still requires the local `~/.cua/sandboxes/NAME.json` record (or an absolute `CUA_HOME` on the Pi server). A pre-existing VM without `create_id` can use its Cua-generated instance token and creation time for a local identity check. PiBot saves only a fingerprint. Missing identity fails closed. Use the default local daemon or runtime, not a custom daemon endpoint. Never attach two controllers to the same Space.

Only the Cua CLI is required for Cua integration. PiBot runs `cua mcp` privately over stdio with the authorized local reference on each request. The desktop refreshes with successive PNG screenshots (up to 1200 px on the long edge in Cua 0.35.6), not a video stream. Keyboard, pointer and clipboard use the same persistent process under the manual lease. There is no global target switch, external viewer ticket, separate MCP configuration or native Node SDK.

Read [SECURITY.md](SECURITY.md) before granting access. Review the agent’s default tools and permissions: do not grant it Work on the host, access to personal files, or administrative tools. While the plugin is active and recognizes the binding, PiBot blocks non-PiBot agent calls in that session. This is not a host sandbox. See the [0.2.1 validation report](SECURITY-VALIDATION.md) for test results and open checks.

### Create your first Space or switch to another

Install the Cua CLI on the Pi server. Under the same OS account that runs Pi Roam, check `cua --version` and `cua sb ls --local`. PiBot looks for `cua` in `~/.local/bin` and absolute directories on the server’s PATH. It also recognizes `cua-spaces`. No alias or symlink is required. If you have only that executable, substitute it for `cua` in these examples.

If you already have a compatible VM, start it and choose **Refresh list**. Do not delete it. A default Linux sandbox may be a container, so specify `--kind vm` when creating a desktop.

PiBot lists compatible local Spaces. Only running Spaces with verifiable creation identity can be selected. To use another one, choose **Unlink → Revoke access** in PiBot. This ends the agent’s access, not the VM. Start another compatible Space in Cua, or expand **How to create a Space** in the picker. For example, with Cua Spaces 0.35.6 installed, run the following on the Pi server under the account that runs Pi Roam. Replace `my-space` with an unused name:

```sh
cua sb create ghcr.io/trycua/linux:24.04 --on local --kind vm --name my-space --wait desktop
```

This creates a new VM and may download an image. When the desktop is ready, select **Refresh list** in PiBot, choose the new Space and review the permission request. PiBot does not run this command for you.

## Try it

Try “Open Google” in the linked chat. Choose **Split** to watch. **VM running** means Cua reports the VM ready, not that the display is streaming or the agent has control. The desktop toolbar shows who has control. **Unlink** revokes access after confirmation; it is not needed to retry.

For a local app preview, ask PiBot to start the app and give you a link. It should choose a free supported guest port first (e.g. 8000 for Python). `unsupported_port` means the port is outside the preview policy, even if HTTP works inside the VM. See `preview-ports.ts` for the allowed ports.

> Create a small checklist app with sample data, open it in the browser and give me a local preview link.

A request for a link or local access outside the VM tells the agent to use the local PiBot preview directly. Otherwise it should ask before forwarding. This is conversational guidance, not a confirmation dialog. No Radius account or public URL is needed. Open the link on the Pi server. Ask the agent to close the preview and stop its test server when finished. Do not expose the link publicly or put private data in the app.

For a disposable guest app, you can also request an authenticated dashboard. For example:

> Open a local preview of the authenticated dashboard running on port 8000 in my VM.

Keep app authentication enabled and sign in privately. A preview request returns a bare URL. If you explicitly ask the agent for a new one-time guest Pi Roam login link in your private chat, it can return the complete link with its token for a matching active preview. The chat and model may retain it. Anyone with the unused link can gain owner access. A preview is not a verified login: some apps reject forwarded ports. Use a separate browser profile. Closing a preview does not revoke a login.

The owner sees active previews in PiBot and the linked session’s PiBot Space panel, with guest and local ports and expiration times. **Open** rechecks the existing preview and opens its root in a new tab when viewing Pi Roam via localhost on the Pi server. Use a separate browser profile. **Stop forwarding** closes only that tunnel, not the VM app or its login sessions.

## Optional operator checks

From the reviewed source folder on the Pi server, run `node --test --test-timeout=5000 test/*.test.ts` and `pi-roam plugin check .` before installation. `node scripts/setup.ts doctor local:NAME` checks prerequisites using Cua without executing a guest command. Replace NAME with the local Space name. This is a support tool, not a required setup step.

Setup stores the binding outside the project under `~/.local/share/pibot/space-v1/`. Never commit or share it. There is no automatic migration from older installations. Never install two controllers for the same guest. For an upgrade, stop work, revoke the old grant and disable the old controller first. Keep the source folder in place while installed.

## Workspace

The left side uses Pi Roam’s native session frame, including its composer and session views. The desktop is on the right. Drag the divider or use the arrow keys to resize; double-click to reset. Choose **Chat** (chat only), **Split** (both) or **Desktop** (desktop only). The view is remembered. Hiding the desktop stops this view’s frame requests; it does not pause the agent or return manual control. Open the PiBot menu to see the current agent and linked Space. Narrow screens stack the desktop above the conversation. Compatibility with individual extensions must be tested separately.

### Session lifecycle

- **Unlink → Revoke access** ends the binding without deleting the chat or VM. Stop active tasks first. PiBot keeps blocking host tools in the old chat until the plugin reloads; after that, normal Pi permissions may apply. Use this before uninstalling. Pi Roam preserves plugin data, including Global tool switches, across reinstallations.
- **Archive** keeps the binding. Restore the session in Pi Roam or unlink to choose another Space. Archiving is not revocation.
- **Delete** permanently removes the chat. When PiBot is loaded and receives the deletion event, it closes the matching runtime and clears its binding. The VM is not deleted.
- **Session not found** can mean the session was deleted while PiBot was absent, or that a different Pi instance shares the same home directory. Check the instance before disconnecting. PiBot never revokes automatically just because a lookup returned no session.

## Owner controls

Open PiBot Space in the bound session. Looking does not stop the agent. Take over to block new agent operations and request cancellation of active agent work, including pending forwards. Existing previews stay available with their original expiry. Use **Stop forwarding** to close one while in manual control. Wait until idle, then click the desktop to focus. The manual choice persists across reloads. Returning control explicitly restores access. The CLI snapshot fallback does not support input or clipboard.

**Text clipboard:** use the manual panel in a focused, secure browser context (localhost or HTTPS). Allow clipboard access only for a trusted Pi origin.

- Computer → VM: copy locally, click the guest field and press Ctrl+V. The browser's paste gesture supplies the text directly, without polling. The panel sets the guest selection before sending the paste shortcut.
- VM → computer: select text and press Ctrl+C in the guest, then paste locally. Receiving replaces the local clipboard. PiBot will not automatically transfer unchanged clipboard text. If another copy of the same text is needed, use **Get text from Space**.
- In a Linux terminal use Ctrl+Shift+C and Ctrl+Shift+V. Pasting a newline into a terminal can execute commands.

Plain text only, up to 16 KiB UTF-8. No automatic synchronization. Permission denial, focus loss or a changed controller may interrupt a transfer. Never send secrets. Check the destination before pasting, especially at a shell prompt. See the retention limits in [SECURITY.md](SECURITY.md).

## Agent operations

- `status` checks the binding without running a guest command. `screen` captures a PNG.
- `act({browser:"https://example.org/"})` asks the guest desktop to open the URL using Cua. Verify a fresh screen; a successful request is not proof of page load.
- `act({command:"pwd",seconds:30})` runs Bash over stdin in the guest. Default timeout 30 s, maximum 120 s; combined output cap 128 KiB. Check the exit code. Do not replay interrupted writes.
- Start a disposable HTTP app in the VM. Use `act({forward:{action:"open",port:5173}})` with its real development port (allowlist in `preview-ports.ts`). Both sides must have the same port available. `ready` means forwarding is active and HEAD / got an HTTP response. `links[].httpStatus` is the last probe status, not proof of access. Even 403, 404 or 5xx keep the URL available. A 403 on `/` does not prevent requesting a one-time guest Pi Roam sign-in link. If the port is busy on the host, do not stop the other service: choose a different supported port for your own test app. Use `act({forward:{action:"list"}})` to inspect and `act({forward:{action:"close",port:5173}})` to stop forwarding. Closing does not stop the guest app. Three previews maximum, one hour each.

## Troubleshooting

Run `node scripts/setup.ts doctor` from the plugin folder under the Pi account. It checks executable presence and binding state without changing permissions; for a binding or named Space it queries Cua. With `local:NAME` it also checks the named Space metadata. Exit codes: 0 checks passed, 1 check failed, 2 invalid arguments.

- **Unexpected argument `-i` or unsupported commands**: check `cua --version` and `cua sb exec --help` on the Pi server. The desktop can work even if command streaming is missing. Check `~/.local/bin/cua` first if installed there; the server may use a different binary than your terminal. Update the selected CLI if necessary. PiBot does not retry scripts or put them in host command-line arguments.
- **Preview opens no link**: check the service in a separate guest command with `curl --noproxy '*' -sSI --max-time 3 http://127.0.0.1:8000/` (use the actual port). `localhost` may reach only IPv6 `::1`. For Python, run `python3 -m http.server 8000 --bind 127.0.0.1` from a dedicated non-sensitive directory and keep it running. If guest IPv4 works but the preview fails, report both results separately.
- **Creating / Starting**: PiBot checks again every five seconds while the picker is visible and Cua reports one of these states. If Cua has not written the local VM metadata yet, the Space may not appear until you select **Refresh list** after creation.
- **Stopped**: start the VM in Cua, then refresh. PiBot does not start it automatically.
- **VM not running**: after a host restart, start or resume the original Space in Cua, then select **Retry connection** or **Refresh list**. PiBot keeps the binding and manual control setting. It never starts a VM for you.
- **VM status unverified**: run `cua sb info local:NAME --json` under the Pi account. Only a matching local VM reporting running and ready is eligible. Do not share raw diagnostic output.
- **Running**: Cua reports a ready VM. The guest desktop may still be starting.
- **Not ready**: check the original Space and its creation record. Do not edit the files to force a match.
- **Cua CLI not found**: check `command -v cua` on the Pi server. Shell aliases and relative PATH entries are not executables. The CLI and its directory must be owned by the account or root and not writable by group or others. Refresh after installation; if the server’s PATH changed, restart Pi Roam first.
- **No compatible VM**: check `cua sb ls --local`. A remote Space or container cannot be linked. Use the same home directory as Cua and a lowercase Space name starting with a letter, using only letters, digits and hyphens (63 characters maximum).
- **No Spaces listed**: compare `cua sb ls --local --json` under the same account and Cua home as Pi.
- **Selection expired**: the connection request is valid for five minutes and one attempt. Refresh the list, check the selected VM and authorize again.
- **Session not connected** after setup: verify the session and restart of the intended Pi instance. Other sessions must remain disabled. Never bind a second session to work around this.
- **Space unavailable**: verify that the original Space is running under the same account. If it was replaced, stop and investigate. Do not edit the metadata or pin files.
- **Partial or stale binding**: if a grant was interrupted, an existing consent file can prevent retries. Verify which account and installation own it. Follow the revocation steps below before any new grant.
- **No desktop input**: wait for takeover and focus the desktop. A preview is view-only. Check `cua mcp --help` on the Pi server and the guest cua-spacesd service.

## Upgrading

Keep the previous reviewed source and version for rollback. Stop work, take over, revoke and verify denial before removing the old plugin. A legacy installation must be revoked with its own controls; the app checks for legacy files in this account but cannot revoke a legacy grant. Never run two controllers. Install from a new stable folder, review permissions and grant access again only when ready. To roll back, repeat this sequence with the previous trusted version. Never restore copied consent files.

## Revoke or remove

Take over first if possible. In PiBot, select **Unlink → Revoke access**. This retains the conversation and VM. For a GitHub installation, revoke access before removing the plugin through **Plugins**. Removing the plugin alone does not revoke a binding. If the interface is unavailable, run `node scripts/setup.ts revoke` from a reviewed copy of the source under the same OS account and home directory as the Pi server. Check that the old session cannot act and preview URLs stop responding. After command-line revocation, restart the affected Pi instance before reconnecting. For a local folder installation, run the following from the installed source folder to remove the binding directory and plugin:

```sh
node scripts/setup.ts uninstall
pi-roam plugin remove "$PWD"
```

This does not delete the VM, guest jobs, logs, older installations or unrelated files. Review them separately. If a link or job remains active, stop the affected service or VM as its owner before proceeding.

## Contributing

[Architecture and feature boundaries](docs/architecture.md)

### Reproducible host checks

From a full checkout, use the Node version in `.node-version`, npm and tar:

```sh
node scripts/check-host.mjs
```

This installs the locked `.github/ci/` test dependencies in a temporary directory with npm lifecycle scripts disabled. It type-checks the packed plugin, loads it with Pi Roam 1.12.0 and runs the web removal matrix. It needs npm registry access or a warm cache, not a local Pi installation or Cua VM. The host, compiler and browser driver are test fixtures only; the distributed plugin does not include them. Chromium itself is not installed or started by this check.

To update the fixture, align its host version with `devDependencies`, regenerate its lockfile inside `.github/ci/` with `npm install --package-lock-only --ignore-scripts`, and rerun the check. Keep these versions pinned.

## License

MIT, see [LICENSE](LICENSE). Pi Roam, Cua and OS dependencies are separate software under their respective terms. No VM, CLI or OS image is bundled.
