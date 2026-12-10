# Distribution and updates

How Afribit reaches phones, and how a new version gets to people who already have it.

## Version rules

- `version` in `apps/shell/app.config.ts` is what people see (`1.0.0`). `versionCode` is `major*10000 + minor*100 + patch` (1.0.0 → 10000, 1.2.3 → 10203). Every store and the update check compare `versionCode`, so it must only go up.
- Every channel gets the same APK or AAB, built once from the tagged commit and signed with the Afribit OS release key. Never re-sign a store copy with another key: people moving between channels would have to uninstall.
- Builds that are not stable releases use the `preview` profile, a different version name (`1.1.0-rc1`), and are never published to stores.

## Channels

| Channel | Status | Account | Notes |
| --- | --- | --- | --- |
| Direct APK, `afribit.africa/app` | Live from 1.0.0 | none | Files at `get.afribit.africa/os/<version>/` with `SHA256SUMS`. The website reads `src/lib/app-release.ts`. |
| GitHub release, `Afribit-Africa/afribit-app` | Live from 0.2.0 | GitHub org | Same APK attached to the `vX.Y.Z` release of the public snapshot (see `PUBLIC_RELEASE.md`). |
| Samsung Galaxy Store | Next | Samsung Seller Portal (free) | Individual sellers allowed. Needs a privacy policy URL, screenshots and a content rating. Check the crypto-wallet policy at submission. |
| Huawei AppGallery | Next | AppGallery Connect (free) | Phones have no Google services: Afribit Fund passkeys and FCM push will not work. Finance apps may need an enterprise account. List with a note that Fund sign-in is unavailable. |
| Xiaomi GetApps | After Samsung and Huawei | Xiaomi developer console | Large share of phones in Kenya. Check whether an individual account can publish a finance app. |
| Palm Store (TECNO, Infinix, itel) | After Xiaomi | Transsion developer platform | The most common phones in Kibera. Usually needs company documents. |
| OPPO, vivo | Later | Their developer consoles | Usually enterprise-only outside China. |
| Google Play | Blocked on D-U-N-S | Organisation account | Upload an AAB from the `production` EAS profile. Play App Signing must use our upload key; keep the app signing key the same as the APK key if Play allows importing it, otherwise Play becomes its own channel with its own signature. |
| iPhone | Later | Apple Developer Program (needs D-U-N-S) | `ios-sideload` builds exist for testing only. |

Store listing kit, kept in `docs/store/` when it is made: short description (80 characters), full description, 6–8 phone screenshots in English and Kiswahili, a 512×512 icon, a 1024×500 feature graphic, the privacy policy URL (`https://www.afribit.africa/legal/privacy`) and a support email.

## 32-bit phones

1.0.0 ships `arm64-v8a` only. Many low-cost phones still run 32-bit Android (`armeabi-v7a`). Before the Palm Store listing, build and test an `armeabi-v7a` APK (the Matrix SDK has to be compiled for it too) and publish it next to the arm64 file.

## Update check

Stores update their own installs. Direct-APK installs need the app to look for updates itself.

The download server publishes one file per channel:

```
https://get.afribit.africa/os/latest.json
{
  "version": "1.0.0",
  "versionCode": 10000,
  "minSupportedVersionCode": 10000,
  "url": "https://get.afribit.africa/os/1.0.0/afribit-1.0.0-arm64.apk",
  "sha256": "…",
  "notes": { "en": "…", "sw": "…" },
  "publishedAt": "2026-12-10"
}
```

Planned app behaviour (not built yet):

1. Only on direct-APK installs (installer package is not a store), at most once a day, on Wi-Fi or the Mesh.
2. If `versionCode` is higher than the installed one, show a quiet card on Home: “Afribit 1.1.0 is ready”, with the notes.
3. Tapping it opens the download page in the browser. The app never downloads or installs an APK by itself; Android's own installer and the signature check stay in charge.
4. If the installed `versionCode` is below `minSupportedVersionCode`, the card says the update is needed for Wallet and Chat to keep working.

Later, the Mesh can serve `latest.json` and the APK locally, so updating does not use people's mobile data.

## Release checklist

1. Bump `version` and `versionCode` on a `release-X.Y.Z` branch, then merge.
2. On the build host, build the signed release APK from the merge commit. Check the signer matches the release certificate, then smoke-test on the emulator.
3. Upload the APK and `SHA256SUMS` to `get.afribit.africa/os/X.Y.Z/`. Update `latest.json` and the downloads `index.html`.
4. Tag `vX.Y.Z` on `afribit-os`. Make the public snapshot and GitHub release (`PUBLIC_RELEASE.md`).
5. Update `src/lib/app-release.ts` on the website (version, size, SHA-256) and deploy.
6. Submit the same APK to each live store channel.
