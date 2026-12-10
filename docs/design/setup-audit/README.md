# Android setup audit

The baseline is the signed preview APK from main at de614f5f7, tested on an Android 16 Pixel 6 emulator in English at default text size. The walkthrough used a disposable identity and an empty Wallet.

- [Direct setup screenshots](baseline/direct)
- [Skip route screenshots](baseline/skip)

**Create my wallet** went directly into Wallet, including the handoff merged in #177. The direct route reached Wallet home after the Wallet PIN and backup-method screens. Android Back on the backup-method screen opened Wallet home while balance and activity were loading. The Skip rerun passed Android device protection, showed the setup completion page, and opened the Wallet welcome screen from Home.

## Findings

The times measure from the input command to detection of the first accessible label for the destination, including Android input and accessibility polling overhead. Back routes come from the controls and navigation unless the notes say they were exercised.

| Screen | Baseline palette and type | Repeated content and Back route | Direct | Skip |
| --- | --- | --- | ---: | ---: |
| Welcome | Editorial Light, Manrope display | Starts setup and offers a separate restore route. | — | — |
| Restore | Editorial Light, Manrope heading and body | Empty recovery field. Android Back returned to Welcome. | — | — |
| Language | Editorial Light, Manrope 24/16 | Single choice. Android Back leads to Welcome. | 3.19 s | 4.59 s |
| Nickname | Editorial Light, Manrope 24/16 | Single field. Android Back leads to Language once the keyboard is dismissed. | 2.92 s | 3.80 s |
| Afribit Mesh | Editorial Light, Manrope 24/16 | Intro and current connection. Android Back leads to Nickname. | 4.06 s | 16.33 s |
| Notifications | Editorial Light, Manrope 24/16 | Explains notices. Android Back leads to Mesh. | 2.81 s | 3.41 s |
| App protection | Editorial Light, Manrope 24/16 | Uses the Android credential. Android Back leads to Notifications. | 4.25 s | 3.39 s |
| Set up your wallet | Editorial Light, Manrope 24/16 | Introduces Wallet. Android Back leads to app protection before setup is completed. | — | — |
| Choose how to keep your wallet | Editorial Light, Manrope 24/16 | First Wallet setup screen on the direct route. On-screen Back. | 17.08 s | — |
| Select non-custodial mode | White, green action, Manrope | The second choice follows self-custody. On-screen Back. | 2.63 s | — |
| Terms and conditions | White, green action, Manrope | Legal agreement. On-screen Back. | 2.75 s | — |
| Create a new wallet | Editorial Light, Manrope heading and body | Repeats that only the user can open Wallet. On-screen Back. | 2.83 s | — |
| Set Wallet PIN | Green, light Manrope type | Wallet asks for its own PIN after Android app protection. | — | — |
| Confirm Wallet PIN | Green, light Manrope type | Repeats PIN entry to confirm the Wallet PIN. | — | — |
| Choose a backup method | Editorial Light, Manrope display | Android Back was exercised and reached Wallet home. | — | — |
| Afribit Pay Wallet home | Rift Light, Manrope and tabular balance type | Shared Afribit Home control remains available. | — | — |

The 17.08 s sample covers the shell handoff to Wallet choice. The 2.83 s sample covers accepting the terms and reaching account creation. The repeat recording captured the creation transition with device-clock timestamps. See the frame measurements below.

The largest palette differences were the white and green experience and terms screens and the solid-green Wallet PIN screens. Wallet home already used Rift Light in the baseline.

## Skip rerun

| Transition | Tap to accessible label | Back route |
| --- | ---: | --- |
| Skip Wallet to setup completion | 2.53 s | Back leads to the Wallet setup step. |
| Setup completion to Afribit Home | 3.42 s | The completed setup leaves onboarding. |
| Home Wallet tile to Wallet welcome | 5.58 s | The Afribit Home control returned to Home. |

## Wallet creation frames

In the repeat baseline run, the first visible progress frame landed within 0.098 s of the device timestamp taken immediately before Android input dispatch. The PIN transition started within 0.738 s of that timestamp. The video PTS was 3.049 s at progress and 3.689 s at the PIN transition, a difference of 0.640 s.

This is one local emulator sample. The time before Android dispatch bounds the input-to-frame interval. The progress frame shows Wallet actively creating the account before the PIN appears.

- [Create button before input](baseline/creation-frames/before-input.png)
- [First visible progress frame](baseline/creation-frames/creating.png)
- [First recorded PIN transition](baseline/creation-frames/pin-transition.png)

## Rift Light replay

The comparison uses the combined preview at c9c08efc2 on the same Android emulator. It includes the character step introduced separately in #186.

- [Rift Light direct setup](rift-light/direct)
- [Rift Light Skip route](rift-light/skip)

The skip sequence captured 12 screens through wallet welcome.

The direct sequence captured 17 screens through wallet home.

The shared app frame, Wallet terms, account creation, PIN screens, and backup use the Rift Light family in this preview.

In the Rift Light replay, progress appeared within 0.121 s and the PIN transition began within 0.829 s of the device timestamp before dispatch. The corresponding video PTS values were 3.040 s and 3.748 s. In the same replay, the direct shell-to-Wallet handoff took 9.41 s to reach the first accessible label. These are individual emulator samples.

- [Rift Light creation frames](rift-light/creation-frames)

## Chat connection fallback

The baseline shows the Join Afribit Mesh fallback. The Rift Light preview shows the unavailable fallback after switching on the diagnostics simulation. Both show the shared Afribit Home bar. These captures cover the connection screens. Live Chat was unavailable in the emulator.

- [Baseline Chat fallback](baseline/chat.png)
- [Rift Light Chat fallback](rift-light/chat.png)
