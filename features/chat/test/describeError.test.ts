import { describe, expect, it } from 'vitest';
import { describeError } from '../src/core/runtime';

describe('describeError', () => {
  it('keeps the class and the first line only', () => {
    expect(describeError(new TypeError('Network request failed\nat fetch (bundle:1)'))).toBe('TypeError: Network request failed');
  });

  it('caps long messages', () => {
    expect(describeError(new Error('x'.repeat(500))).length).toBe('Error: '.length + 200);
  });

  it('names non-errors by type without their contents', () => {
    expect(describeError('token-abc')).toBe('string');
    expect(describeError({ accessToken: 'secret' })).toBe('object');
  });
});
