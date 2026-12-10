import type { Locale } from '@afribit/feature-sdk';

let completionLocale: Locale | undefined;
const listeners = new Set<() => void>();

function set(locale: Locale | undefined) {
  completionLocale = locale;
  for (const listener of listeners) listener();
}

export const resetNotice = {
  show(locale: Locale) { set(locale); },
  current() { return completionLocale; },
  clear() { set(undefined); },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
