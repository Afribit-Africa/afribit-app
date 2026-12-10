# Afribit characters

21 profile-picture characters in one style (3D vinyl toy, streetwear, solid background), chosen by the owner on 2026-12-08.

Each character has two files:
- **`<id>.still.webp`**: a 512×512 still. Shown offline, with reduced motion on, or when the person picks "Still".
- **`<id>.loop.webp`**: a 256×256 animated loop, 4 s at about 12 fps, which repeats forever. Shown only when animation is allowed.

`characters.json` lists them in display order, with `id`, `label` (`en`, `sw`), `background` (the solid colour behind the character, for placeholders while loading), `still` and `loop`. An `id` never changes once shipped, because it travels with the profile.

The circle crop is centred, and the head sits in the upper half.

## Notes for the `<Avatar>` primitive
- Static WebP works with React Native `Image` on Android and iPhone.
- **Animated WebP:**
  - On Android it needs Fresco's animated support (`expo.webp.animated=true`).
  - On iPhone, check that the loop plays in React Native `Image` before relying on it; if it doesn't, show the still.
- Play at most 8 loops at once, and only for rows on screen.

## How they were made
- Stills: `google/gemini-3.1-flash-image`, from the approved style reference. Loops: `google/veo-3.1-lite`, with the first frame equal to the last, cropped to a square. Both were run through OpenRouter.
- Cost: 21 stills for $1.43 and 21 loops for $2.52.
- Characters are invented, with no real people, brands or text.

To add a character, generate it the same way and keep the same framing and background palette: `#E8735A`, `#8EC5E8`, `#F2CF6B`, `#B9A5E3`, `#8FD3B6`, `#F4B183`, `#A9BF8E`.
