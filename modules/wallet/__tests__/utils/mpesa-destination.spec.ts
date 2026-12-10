import { checkMpesaDestination, mpesaDestinationLabel } from "@app/utils/mpesa-destination"

describe("M-Pesa destinations", () => {
  it("accepts each kind in the form the service expects", () => {
    expect(checkMpesaDestination({ kind: "phone", phone: "0712 345 678" })).toEqual({
      ok: true,
      destination: { kind: "phone", phone: "254712345678" },
    })
    expect(checkMpesaDestination({ kind: "pochi", phone: "+254112345678" })).toEqual({
      ok: true,
      destination: { kind: "pochi", phone: "254112345678" },
    })
    expect(checkMpesaDestination({ kind: "till", till: "123 456" })).toEqual({
      ok: true,
      destination: { kind: "till", till: "123456" },
    })
    expect(
      checkMpesaDestination({ kind: "paybill", paybill: "247247", account: " 0712345678 " }),
    ).toEqual({ ok: true, destination: { kind: "paybill", paybill: "247247", account: "0712345678" } })
  })

  it("names the field that is wrong", () => {
    expect(checkMpesaDestination({ kind: "phone", phone: "0812345678" })).toEqual({ ok: false, field: "phone" })
    expect(checkMpesaDestination({ kind: "till", till: "12" })).toEqual({ ok: false, field: "till" })
    expect(checkMpesaDestination({ kind: "paybill", paybill: "24", account: "1" })).toEqual({ ok: false, field: "paybill" })
    expect(
      checkMpesaDestination({ kind: "paybill", paybill: "247247", account: "x".repeat(21) }),
    ).toEqual({ ok: false, field: "account" })
  })

  it("labels destinations for Activity", () => {
    expect(mpesaDestinationLabel({ kind: "till", till: "123456" })).toBe("Till 123456")
    expect(mpesaDestinationLabel({ kind: "phone", phone: "254712345678" })).toBe("0712 345 678")
    expect(mpesaDestinationLabel({ kind: "paybill", paybill: "247247", account: "ACC1" })).toBe(
      "Paybill 247247 · ACC1",
    )
  })
})
