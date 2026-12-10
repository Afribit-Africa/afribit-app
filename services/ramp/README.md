# Afribit ramp

Buy bitcoin with M-Pesa without leaving the Wallet. The service coordinates; it never holds money.

1. The Wallet asks for quotes. The router asks every licensed provider and ranks them by sats.
2. The person confirms. The best provider sends an M-Pesa prompt to their phone.
3. They enter their M-Pesa PIN. The provider sends the sats over Lightning straight to the
   person's own Lightning address. Afribit never has custody of the shillings or the sats.
4. A webhook, a status call or the 30 s reconciler makes the ramp look the order up at the provider.

Providers today: **Vukia** (`api.vukia.app`) and **Bitika** (`bitikaserver.up.railway.app`). Each is
switched on by setting its base URL; the service starts with whichever are configured.

## Wallet API

Every call is a `POST` with `Content-Type: application/json` and a NIP-98 `Authorization: Nostr …`
header signed by the Afribit OS identity key, bound to the exact URL, method and body hash, at most
60 s old, usable once. Orders are visible only to the identity that made them.

| Route | Body | Returns |
| --- | --- | --- |
| `/v1/buy/quote` | `{ amountKes, provider? }` | `{ quotes: [{ provider, amountKes, feeKes, sats, kesPerBtc, expiresAt }], limits }`, best first. `422 amount_out_of_range` carries `limits`. |
| `/v1/buy/orders` | `{ amountKes, phone, lightningAddress, clientOrderId, provider? }` | The order. `201` started, `202` started but unconfirmed (keep polling), `200` same `clientOrderId` sent again. |
| `/v1/buy/orders/status` | `{ id }` | The order, refreshed from the provider at most every 5 s. |

`clientOrderId` is a UUID the Wallet makes once per Buy tap and reuses on every retry. A retry never
sends a second prompt. Reusing it with a different amount, phone or address returns `409 client_order_id_reused`.

Order shape: `{ id, status, provider, amountKes, feeKes, sats, reason, mpesaReceipt, paymentExpiresAt, createdAt, updatedAt }`.

| `status` | Wallet screen |
| --- | --- |
| `awaiting_payment` | "Check your phone and enter your M-Pesa PIN" |
| `sending` | "M-Pesa received. Sending your bitcoin" |
| `completed` | "Bitcoin received" (show `sats`, `mpesaReceipt`) |
| `failed` | "No money was taken" (`reason` is a short code) |
| `review` | Depends on `reason`. `provider_unconfirmed`: "We couldn't confirm your M-Pesa request. If money left your M-Pesa, the provider will send your bitcoin or refund you." Otherwise (`delivery_failed`, `needs_review`, `provider_mismatch`): "M-Pesa was paid. Your bitcoin is delayed; the provider will send it or refund you." |

Limits: 5 orders per identity and 3 prompts per phone number per 10 minutes. Provider limits apply on
top (Vukia KES 10–5,000 per order and KES 50,000 per day; Bitika KES 10–10,000).

## Safety rules in the code

- **One prompt per order.** Each order has one idempotency key (`afribit-<order id>`) used for every
  attempt (Bitika requires a UUID, so it gets the bare order id). The router moves to another provider
  only when the error proves no prompt was sent (liquidity, paused, limits, a rejected key). A timeout,
  a server error on create, Bitika's generic 400 or an unreadable 2xx keeps the order with the same
  provider and retries with the same key, for at most 3 minutes; after that the order goes to `review`
  with `provider_unconfirmed`, and is never re-prompted. These uncertain answers also count against
  the provider's circuit breaker.
- **Checked delivery.** A provider answer for a different amount or Lightning address goes to `review`
  (`provider_mismatch`). Bitika's `fulfilled` counts only with delivered sats and a payment hash.
  Bitika sandbox codes (`SBX-`) and live codes never mix.
- **Forward only.** Webhooks may arrive twice or out of order; a state is applied only if it moves the
  order forward, and `completed` and `failed` are final.
- **Little personal data.** The phone number is deleted as soon as the provider accepts the order.
  Identities and phone numbers are stored as keyed hashes. Logs carry order ids and codes only.
- **Webhooks** are checked with each provider's HMAC and a 300 s timestamp window. A verified webhook only
  names the order; its state always comes from an authenticated lookup. If the lookup fails the ramp
  answers 503 so the provider delivers again.
- **Per-person limits at the provider.** Each order carries `customer`, a keyed hash of the identity
  (`aos_…`), as Vukia's `customer_device`. It is stable per person and reveals nothing.

## Payouts (built, not switched on)

`src/payouts/` pays M-Pesa from an Afribit KES float through **TaifaPay** or **SwiftWallet**: send money
to a phone (B2C), Buy Goods tills, Paybills and Pochi la Biashara. It is the base for paying M-Pesa from
the Wallet. It has no HTTP route yet: turning it on means Afribit holds a float and exchanges bitcoin
for shillings, which is the activity the licensing review in `docs/ramps-research.md` covers.

## Running

Node 24 or later (production runs Node 26). `npm ci --ignore-scripts`, then `npm test` and `npm run typecheck`.
Secret files must exclude group and other, except files under systemd's `CREDENTIALS_DIRECTORY`
(`LoadCredential=`), which are root-owned 0440 in a 0550 directory the unit reads through an ACL.

| Variable | Meaning |
| --- | --- |
| `RAMP_ORIGIN` | Public HTTPS origin the Wallet signs against, e.g. `https://ramp.afribit.africa` |
| `RAMP_IDENTITY_PEPPER_FILE` | 0600 file, at least 32 bytes |
| `RAMP_STATE_FILE` | SQLite file in a 0700 directory |
| `RAMP_PORT` | Loopback port, default 8791 |
| `RAMP_VUKIA_BASE_URL` | `https://sandbox.vukia.app/v1` or `https://api.vukia.app/v1` |
| `RAMP_VUKIA_API_KEY_FILE` | 0600 file with a `vk_live_` or `vk_test_` key (a `general` partner) |
| `RAMP_VUKIA_WEBHOOK_SECRET_FILE` | Optional 0600 file; set with `POST /v1/webhook` |
| `RAMP_BITIKA_BASE_URL` | `https://bitikaserver.up.railway.app` |
| `RAMP_BITIKA_API_KEY_FILE` | 0600 file with a `bk_live_` or `bk_test_` key |
| `RAMP_BITIKA_WEBHOOK_SECRET_FILE` | Optional 0600 file |

Provider webhooks point at `https://<origin>/webhooks/vukia` and `https://<origin>/webhooks/bitika`.
Without a webhook secret a provider's webhooks are refused and its orders are followed by polling.
Bitika webhooks are registered from the Bitika developer dashboard, not with the API key.
