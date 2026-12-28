# Publishing PiBot Space

Keep user-facing changes under `Unreleased` in `CHANGELOG.md`. For each beta:

1. Open a release PR. Match `package.json` and `plugin.json`, move the notes under the new version, and update the README release link, pinned install source and displayed version. Keep historical reports tied to their original versions.
2. Review CI and the [manual gates](../SECURITY.md#acceptance-checklist-before-wider-distribution). Record outstanding checks and platform limitations in the notes. Do not promote an unvalidated beta to stable.
3. From the clean, reviewed merge commit, set `v` to the version without `v`. Verify both manifests and inspect the archive. Run `npm test` from the extracted directory with the Node version in `.node-version`.

   ```sh
   git archive --prefix="pibot-space-$v/" -o "../pibot-space-$v.tar.gz" HEAD
   (cd .. && sha256sum "pibot-space-$v.tar.gz" > SHA256SUMS)
   ```

4. Tag that exact commit `vX.Y.Z` and publish a GitHub **pre-release** with the archive and `SHA256SUMS`. Use a short title, user-visible changes, a pinned Pi Roam source, platform and validation notes, and tag-specific links to setup, security and changelog. Verify the public downloads and tag. Never move a published tag; ship corrections in a new patch.
