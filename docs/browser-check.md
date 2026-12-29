# Onboarding browser check

Use a disposable development machine with Node 26.15.1, npm, tar, Pi Roam 1.12.0, Playwright Core 1.65.1 and Chromium. Run from a full checkout, with `pi-roam` on PATH and `playwright-core` available to Node in the checkout or a parent directory. For example, from an empty directory containing a `plugin/` checkout:

```sh
npm install --ignore-scripts --no-save --no-audit --no-fund @earendil-works/pi-roam@1.12.0 playwright-core@1.65.1
cd plugin
PI_ROAM_BIN="$PWD/../node_modules/.bin/pi-roam" CHROMIUM="$(command -v chromium)" npm run test:browser
```

Set `PI_ROAM_BIN` to the absolute path of the test host executable when it is not installed system-wide. The disposable server does not inherit the caller’s PATH. Set `CHROMIUM` to the executable if Chromium is not on PATH. Set `PIBOT_SCREENSHOTS` to a new directory outside the checkout to capture the synthetic plugin panel at five checkpoints. No screenshots are saved by default. Never share login URLs or browser traces.

The test packs the current checkout, starts a loopback-only Pi with a fresh HOME, installs the package through the Plugins page and supplies a fake inventory-only `cua`. It checks the guide, agent menu, narrow layout, manual refresh, polling, selection and Back. The approval button must be visible but is never clicked. The test checks for unexpected CLI operations and persistent grants, then closes the browser and stops the server. It suppresses raw browser errors to avoid logging the temporary login URL.

This is not an OS sandbox: the disposable server and Chromium run under your OS account. Do not run untrusted code or use an account with inherited device policies. A pass is not evidence of live VM access, a working guest desktop or native macOS support.

## Optional private sign-in regression (Linux checkout only)

With the same dependencies, a trusted disposable test host, and TCP 5182 free on 127.0.0.1 and 127.0.0.2:

```sh
PI_ROAM_BIN="$PWD/../node_modules/.bin/pi-roam" CHROMIUM="$(command -v chromium)" node scripts/check-private-login.mjs
```

This uses an empty temporary HOME and a new default Pi Roam, a transparent loopback TCP relay and Chromium. It checks port mismatch rejection, the actual default CLI output, the private issuance helper and an authenticated page with WebSocket traffic. The runtime binding and guest command execution are simulated; this does not exercise Cua, owner RPC admission or the panel button. Do not enable tracing or debugging during this check.
