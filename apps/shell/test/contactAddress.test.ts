import { describe, expect, it } from 'vitest';
import { CONTACT_ADDRESS_KEY, createContactAddressStore } from '../src/wallet/contactAddressCore';

function memory(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    storage: {
      getItem: async (k: string) => values.get(k) ?? null,
      setItem: async (k: string, v: string) => { values.set(k, v); },
      removeItem: async (k: string) => { values.delete(k); },
    },
  };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the Wallet address the shell keeps (#148)', () => {
  it('loads the saved address, so Chat has it before the Wallet is opened', async () => {
    const m = memory({ [CONTACT_ADDRESS_KEY]: 'amina@pay.afribit.africa' });
    const store = createContactAddressStore();
    await store.bind(m.storage);
    expect(store.current()).toBe('amina@pay.afribit.africa');
  });

  it('keeps a reported Lightning address or LNURL, without its scheme', async () => {
    const m = memory();
    const store = createContactAddressStore();
    await store.bind(m.storage);
    store.publish('lightning:amina@pay.afribit.africa');
    await flush();
    expect(store.current()).toBe('amina@pay.afribit.africa');
    expect(m.values.get(CONTACT_ADDRESS_KEY)).toBe('amina@pay.afribit.africa');
    store.publish('LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS');
    expect(store.current()).toMatch(/^LNURL1/);
  });

  it('ignores an invoice, an on-chain address or junk, and keeps what it had', async () => {
    const store = createContactAddressStore();
    await store.bind(memory().storage);
    store.publish('amina@pay.afribit.africa');
    for (const bad of ['lnbc1qqqqqqqqqqqqqqqqqqqqqqqqqq', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'settings/card', '']) store.publish(bad);
    expect(store.current()).toBe('amina@pay.afribit.africa');
  });

  it('clears on null (incognito, or no address any more) and on identity reset', async () => {
    const m = memory();
    const store = createContactAddressStore();
    await store.bind(m.storage);
    store.publish('amina@pay.afribit.africa');
    store.publish(null);
    await flush();
    expect(store.current()).toBeNull();
    expect(m.values.has(CONTACT_ADDRESS_KEY)).toBe(false);
    store.publish('amina@pay.afribit.africa');
    await store.clear();
    expect(store.current()).toBeNull();
    expect(m.values.has(CONTACT_ADDRESS_KEY)).toBe(false);
  });

  it('a report that arrives before storage is ready wins over the saved value', async () => {
    const m = memory({ [CONTACT_ADDRESS_KEY]: 'old@pay.afribit.africa' });
    const store = createContactAddressStore();
    store.publish('new@pay.afribit.africa');
    await store.bind(m.storage);
    expect(store.current()).toBe('new@pay.afribit.africa');
    expect(m.values.get(CONTACT_ADDRESS_KEY)).toBe('new@pay.afribit.africa');
  });
});
