const maximumLoops = 8;
let activeLoops = 0;

/** Holds a decoder slot while an animated avatar is visible. */
export function acquireAvatarLoop(): (() => void) | undefined {
  if (activeLoops >= maximumLoops) return undefined;
  activeLoops += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLoops -= 1;
  };
}
