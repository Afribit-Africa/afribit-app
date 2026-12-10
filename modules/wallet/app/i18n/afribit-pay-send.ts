import type { MpesaDestinationKind } from "@app/utils/mpesa-destination"

const en = {
  choose: "Where are you sending?",
  back: "Back",
  next: "Continue",
  amount: "Amount (KES)",
  amountTitle: "Enter an amount",
  destination: "Destination",
  hold: "Sending to M-Pesa is coming soon. Your details will stay here while you’re in Wallet.",
  invalidAmount: "Enter an amount in whole Kenyan shillings.",
  kinds: {
    phone: "Phone number",
    till: "Till",
    paybill: "Paybill",
    pochi: "Pochi la Biashara",
  } satisfies Record<MpesaDestinationKind, string>,
  fields: {
    phone: "M-Pesa phone number",
    till: "Till number",
    paybill: "Paybill number",
    account: "Account reference",
  },
  errors: {
    phone: "Enter a valid Kenyan mobile number.",
    till: "Enter a Till number with 5 to 8 digits.",
    paybill: "Enter a Paybill number with 5 to 7 digits.",
    account: "Enter an account reference of up to 20 characters.",
  },
}
const sw: typeof en = {
  choose: "Unatuma wapi?",
  back: "Rudi",
  next: "Endelea",
  amount: "Kiasi (KES)",
  amountTitle: "Weka kiasi",
  destination: "Mahali pa kutuma",
  hold: "Kutuma kwa M-Pesa kunakuja hivi karibuni. Maelezo yako yatabaki hapa ukiwa kwenye Pochi.",
  invalidAmount: "Weka kiasi cha shilingi za Kenya bila desimali.",
  kinds: {
    phone: "Nambari ya simu",
    till: "Till",
    paybill: "Paybill",
    pochi: "Pochi la Biashara",
  },
  fields: {
    phone: "Nambari ya simu ya M-Pesa",
    till: "Nambari ya Till",
    paybill: "Nambari ya Paybill",
    account: "Rejeleo la akaunti",
  },
  errors: {
    phone: "Weka nambari halali ya simu ya Kenya.",
    till: "Weka nambari ya Till yenye tarakimu 5 hadi 8.",
    paybill: "Weka nambari ya Paybill yenye tarakimu 5 hadi 7.",
    account: "Weka rejeleo la akaunti lenye hadi herufi au tarakimu 20.",
  },
}
export const paySendCopy = (locale: string) => (locale === "sw" ? sw : en)
