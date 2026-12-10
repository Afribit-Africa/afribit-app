import { describe, expect, it } from 'vitest';
import { acquireAvatarLoop } from '../src/avatarMotion';

describe('avatar decoding budget', () => {
  it('runs no more than eight loops and releases off-screen slots', () => {
    const slots = Array.from({ length: 8 }, () => acquireAvatarLoop());
    expect(slots.every(Boolean)).toBe(true);
    expect(acquireAvatarLoop()).toBeUndefined();
    slots[0]?.();
    slots[0]?.();
    const replacement = acquireAvatarLoop();
    expect(replacement).toBeTypeOf('function');
    expect(acquireAvatarLoop()).toBeUndefined();
    replacement?.();
    slots.slice(1).forEach((release) => release?.());
  });
});
