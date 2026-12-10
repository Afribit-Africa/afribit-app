const { withPodfile } = require('expo/config-plugins');

/**
 * iPhone: the Wallet's Google sign-in (GoogleSignIn 9) pulls in the Swift pod AppCheckCore, which
 * imports GoogleUtilities and RecaptchaInterop. Those two are Objective-C pods without module maps,
 * so CocoaPods refuses to link them statically into a Swift pod. Asking for modular headers on just
 * these two fixes that without turning on `use_frameworks!` or modular headers for every pod.
 */
const MODULAR_HEADER_PODS = ['GoogleUtilities', 'RecaptchaInterop'];
const MARKER = '# afribit: modular headers for AppCheckCore';

function addModularHeaderPods(podfile) {
  if (podfile.includes(MARKER)) return podfile;
  const anchor = /^(\s*)use_expo_modules!.*$/m;
  const match = podfile.match(anchor);
  if (!match) throw new Error('withModularHeaderPods: no use_expo_modules! line in the Podfile');
  const indent = match[1];
  const lines = [MARKER, ...MODULAR_HEADER_PODS.map((name) => `pod '${name}', :modular_headers => true`)]
    .map((line) => `${indent}${line}`)
    .join('\n');
  return podfile.replace(anchor, (line) => `${line}\n${lines}`);
}

module.exports = function withModularHeaderPods(config) {
  return withPodfile(config, (c) => {
    c.modResults.contents = addModularHeaderPods(c.modResults.contents);
    return c;
  });
};

module.exports.addModularHeaderPods = addModularHeaderPods;
module.exports.MODULAR_HEADER_PODS = MODULAR_HEADER_PODS;
