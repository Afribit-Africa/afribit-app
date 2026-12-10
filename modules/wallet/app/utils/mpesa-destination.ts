import { normalizeKenyanPhone } from "./buy-order"

/**
 * Where a "Pay M-Pesa" payment goes. The same rules as services/ramp/src/payouts/types.ts, so a
 * form never accepts something the service will refuse.
 */
export type MpesaDestination =
  | { kind: "phone"; phone: string }
  | { kind: "till"; till: string }
  | { kind: "paybill"; paybill: string; account: string }
  | { kind: "pochi"; phone: string }

export type MpesaDestinationKind = MpesaDestination["kind"]

/** Which field is wrong, for the form to mark. */
export type MpesaDestinationError = "phone" | "till" | "paybill" | "account"

export type MpesaDestinationCheck =
  | { ok: true; destination: MpesaDestination }
  | { ok: false; field: MpesaDestinationError }

const digits = (value: string) => value.replace(/[\s-]/g, "")

/** Checks what the person typed and returns it in the form the service expects. */
export function checkMpesaDestination(input: {
  kind: MpesaDestinationKind
  phone?: string
  till?: string
  paybill?: string
  account?: string
}): MpesaDestinationCheck {
  switch (input.kind) {
    case "phone":
    case "pochi": {
      const phone = normalizeKenyanPhone(input.phone ?? "")
      return phone ? { ok: true, destination: { kind: input.kind, phone } } : { ok: false, field: "phone" }
    }
    case "till": {
      const till = digits(input.till ?? "")
      return /^\d{5,8}$/.test(till) ? { ok: true, destination: { kind: "till", till } } : { ok: false, field: "till" }
    }
    case "paybill": {
      const paybill = digits(input.paybill ?? "")
      const account = (input.account ?? "").trim()
      if (!/^\d{5,7}$/.test(paybill)) return { ok: false, field: "paybill" }
      // M-Pesa account references are at most 20 characters.
      if (!/^[A-Za-z0-9 ._#/-]{1,20}$/.test(account)) return { ok: false, field: "account" }
      return { ok: true, destination: { kind: "paybill", paybill, account } }
    }
  }
}

/** Short label for Activity and the review screen, e.g. "Till 123456" or "Paybill 247247 · 0712". */
export function mpesaDestinationLabel(destination: MpesaDestination): string {
  switch (destination.kind) {
    case "phone":
    case "pochi":
      return `0${destination.phone.slice(3, 6)} ${destination.phone.slice(6, 9)} ${destination.phone.slice(9)}`
    case "till":
      return `Till ${destination.till}`
    case "paybill":
      return `Paybill ${destination.paybill} · ${destination.account}`
  }
}
