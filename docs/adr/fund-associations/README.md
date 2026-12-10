# Fund app associations

These files let the Afribit app use passkeys registered on `fund.afribit.africa`.

`assetlinks.json` is live at <https://fund.afribit.africa/.well-known/assetlinks.json> (published 7 Dec 2026), and `assetlinks.json.template` here is a copy of it.

- **Signing key.** It lists `africa.afribit.os`, signed with the Afribit OS release key. The certificate's SHA-256 is `BE:1B:A3:33:…:19:92`.
  - The key is kept by Afribit outside the repository, with an encrypted backup.
  - Production builds read it through `AFRIBIT_OS_SIGNING_PROPERTIES` (`apps/shell/plugins/withReleaseSigning.js`).
- **Fund backend.** It accepts the matching origin through `CLANS_FUND_APP_ANDROID_ORIGINS` (`android:apk-key-hash:vhujM-XUzp-YDcEH5scf-0iUYMno8KZqigDfauDEGZI`).
- **Preview builds are not listed.** They are signed with the public React Native debug key. Anyone can sign an app with that key, so listing it would let any app with the preview package name ask for Fund passkeys. Preview builds use the website link code instead.
- **Google Play.** If the app is distributed through Play, add Play's app-signing certificate both to the file and to `CLANS_FUND_APP_ANDROID_ORIGINS`.
- **Apple.** `apple-app-site-association` is not published yet, because no Apple Developer team is linked to the project.
  1. Replace `APPLE_TEAM_ID` in the template with the Team ID.
  2. On the Fund host, write the result to `/srv/afribit-fund/well-known/apple-app-site-association` (owner root, mode 0644). Caddy already serves that path as JSON, so no restart is needed.
