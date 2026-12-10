import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { addModularHeaderPods, MODULAR_HEADER_PODS } = require('../plugins/withModularHeaderPods') as {
  addModularHeaderPods(podfile: string): string;
  MODULAR_HEADER_PODS: readonly string[];
};

const PODFILE = [
  "target 'Afribit' do",
  '  use_expo_modules!',
  '  config = use_native_modules!',
  'end',
  '',
].join('\n');

describe('withModularHeaderPods', () => {
  it('asks for modular headers on the pods AppCheckCore imports, inside the app target', () => {
    const out = addModularHeaderPods(PODFILE);
    for (const name of MODULAR_HEADER_PODS) {
      expect(out).toContain(`  pod '${name}', :modular_headers => true`);
    }
    expect(out.indexOf('use_expo_modules!')).toBeLessThan(out.indexOf("pod 'GoogleUtilities'"));
    expect(out.indexOf("pod 'RecaptchaInterop'")).toBeLessThan(out.indexOf('end'));
  });

  it('runs once even when prebuild runs again', () => {
    const once = addModularHeaderPods(PODFILE);
    expect(addModularHeaderPods(once)).toBe(once);
  });

  it('refuses a Podfile it does not recognise instead of guessing', () => {
    expect(() => addModularHeaderPods("target 'Afribit' do\nend\n")).toThrow(/use_expo_modules!/);
  });
});
