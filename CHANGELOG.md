# PiBot Space

## [0.2.0] — unreleased

- Connect one private Pi Roam session to an existing local Cua Linux Space with explicit, revocable owner consent.
- Use Chat, Split or Desktop views with a resizable divider and saved layout preferences.
- Require fresh, single-use selections before creating a binding. Check the local QEMU runtime as well as the VM metadata.
- Observe the desktop, take over, transfer plain text on demand and return control.
- Run guest commands and open temporary loopback HTTP previews.
- Check local prerequisites and binding state with `node scripts/setup.ts doctor`. Open PiBot from Home to select a running Space, create a private session and authorize access. Revoke in the same app.

No automatic VM creation or migration from older controllers. See README.md for setup and removal and SECURITY.md for trust boundaries and release checks.
