import React from "react"
import { fireEvent, render } from "@testing-library/react-native"

import { PayMpesaFlow } from "@app/screens/afribit-pay/pay-mpesa-flow"

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({ locale: "en" }),
}))

const close = jest.fn()
const Flow = ({ visible = true }: { visible?: boolean }) => <PayMpesaFlow visible={visible} onClose={close} />

it("offers all four M-Pesa destinations", () => {
  const screen = render(<Flow />)
  for (const text of ["Phone number", "Till", "Paybill", "Pochi la Biashara"]) {
    expect(screen.getByText(text)).toBeTruthy()
  }
})

it.each([
  ["phone", "phone", "bad", "0712345678", "0712 345 678", "Enter a valid Kenyan mobile number."],
  ["till", "till", "123", "123456", "Till 123456", "Enter a Till number with 5 to 8 digits."],
  ["pochi", "phone", "bad", "0798765432", "0798 765 432", "Enter a valid Kenyan mobile number."],
] as const)("validates the %s form and uses the normalized destination", (kind, field, bad, good, label, error) => {
  const screen = render(<Flow />)
  fireEvent.press(screen.getByTestId(`pay-mpesa-kind-${kind}`))
  fireEvent.changeText(screen.getByTestId(`pay-mpesa-field-${field}`), bad)
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByTestId(`pay-mpesa-field-${field}`).props.accessibilityHint).toBe(error)
  fireEvent.changeText(screen.getByTestId(`pay-mpesa-field-${field}`), good)
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByText(label)).toBeTruthy()
})

it("marks Paybill number and account separately and restores both values from the amount step", () => {
  const screen = render(<Flow />)
  fireEvent.press(screen.getByTestId("pay-mpesa-kind-paybill"))
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByTestId("pay-mpesa-field-paybill").props.accessibilityHint).toBe("Enter a Paybill number with 5 to 7 digits.")
  expect(screen.getByTestId("pay-mpesa-field-account").props.accessibilityHint).toBeUndefined()
  fireEvent.changeText(screen.getByTestId("pay-mpesa-field-paybill"), "247247")
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByTestId("pay-mpesa-field-account").props.accessibilityHint).toBe("Enter an account reference of up to 20 characters.")
  fireEvent.changeText(screen.getByTestId("pay-mpesa-field-account"), "Review 50")
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByText("Paybill 247247 · Review 50")).toBeTruthy()
  fireEvent.press(screen.getByText("Back"))
  expect(screen.getByTestId("pay-mpesa-field-account").props.value).toBe("Review 50")
})

it("validates the amount and retains the draft without offering payment", () => {
  const screen = render(<Flow />)
  fireEvent.press(screen.getByTestId("pay-mpesa-kind-till"))
  fireEvent.changeText(screen.getByTestId("pay-mpesa-field-till"), "123456")
  fireEvent.press(screen.getByText("Continue"))
  fireEvent.changeText(screen.getByTestId("pay-mpesa-amount"), "0")
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByText("Enter an amount in whole Kenyan shillings.")).toBeTruthy()
  fireEvent.changeText(screen.getByTestId("pay-mpesa-amount"), "500")
  fireEvent.press(screen.getByText("Continue"))
  expect(screen.getByText("Coming soon")).toBeTruthy()
  expect(screen.getByText("Till 123456")).toBeTruthy()
  expect(screen.getByText("KES 500")).toBeTruthy()
  expect(screen.queryByText("Pay")).toBeNull()
  fireEvent.press(screen.getByText("Close"))
  expect(close).toHaveBeenCalled()
  screen.rerender(<Flow visible={false} />)
  screen.rerender(<Flow />)
  fireEvent.press(screen.getByText("Back"))
  expect(screen.getByTestId("pay-mpesa-amount").props.value).toBe("500")
})
