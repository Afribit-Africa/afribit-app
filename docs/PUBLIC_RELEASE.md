# Public releases

The app is published as open source at `Afribit-Africa/afribit-app` (MIT). Each public release is one snapshot commit of this repository, authored by Afribit Africa, with no private history.

## Left out of the public snapshot

These paths stay private because they describe our own build hosts, servers and agent setup, not the product:

- `agents/` and `AGENTS.md`: the agent farm's configuration and instructions
- `infra/`: deployment scripts for Afribit's own servers
- `tools/emulator/`: QA scripts tied to our build host
- `services/chat-gate/test/staging.test.ts`: a test that needs our staging server

## Before each snapshot

1. Export `main` with `git archive` into an empty directory and delete the paths above.
2. Scan the export for secrets and for internal host, server or path names. Nothing that names a build host, server or private path may go out.
3. Bump `version` and `versionCode` in `apps/shell/app.config.ts`.
4. Commit as Afribit Africa, push, tag `vX.Y.Z`, and attach the release APK built from that exact commit, with its SHA-256.
