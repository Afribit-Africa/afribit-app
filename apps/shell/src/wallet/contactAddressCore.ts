import { reusableReceiveAddress, type ScopedStorage } from '@afribit/feature-sdk';
import type { ContactAddressSink } from '@afribit/wallet-app';

/** Shell storage key for the last address the Wallet reported. */
export const CONTACT_ADDRESS_KEY = 'walletContactAddress';

/**
 * The user's own reusable receive address, as the Wallet last reported it (#148). The Wallet
 * runs only while its screen is mounted, so the shell keeps the last value: Chat can then
 * offer it to contacts without the Wallet being open. Only a Lightning address or an LNURL is
 * kept; anything else the Wallet reports is ignored.
 */
export interface ContactAddressStore extends ContactAddressSink {
  /** Attaches persistence and loads the saved address. A report that came earlier wins. */
  bind(storage: ScopedStorage): Promise<void>;
  current(): string | null;
  /** Forgets the address (identity reset). */
  clear(): Promise<void>;
}

export function createContactAddressStore(): ContactAddressStore {
  let storage: ScopedStorage | undefined;
  let address: string | null = null;
  let reported = false;
  let writes: Promise<void> = Promise.resolve();

  function persist() {
    const target = storage;
    if (!target) return;
    const value = address;
    writes = writes
      .then(() => (value === null ? target.removeItem(CONTACT_ADDRESS_KEY) : target.setItem(CONTACT_ADDRESS_KEY, value)))
      .catch(() => undefined);
  }

  return {
    async bind(next) {
      storage = next;
      if (reported) { persist(); await writes; return; }
      const saved = reusableReceiveAddress(await next.getItem(CONTACT_ADDRESS_KEY).catch(() => null));
      if (!reported) address = saved;
    },
    current: () => address,
    publish(raw) {
      const next = raw === null ? null : reusableReceiveAddress(raw);
      if (raw !== null && next === null) return;
      reported = true;
      if (next === address) return;
      address = next;
      persist();
    },
    async clear() {
      address = null;
      reported = false;
      const target = storage;
      writes = writes.then(() => target?.removeItem(CONTACT_ADDRESS_KEY)).catch(() => undefined);
      await writes;
    },
  };
}
