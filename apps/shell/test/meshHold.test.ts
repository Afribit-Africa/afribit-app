import { describe, expect, it } from 'vitest';
import { MESH_MISSES_TO_DROP, holdMeshBeacon, networkIdentity } from '../src/shell/meshHold';

describe('holding a verified Mesh through one lost reply', () => {
  it('keeps a verified Mesh through a single miss', () => {
    expect(holdMeshBeacon('verified', 'absent', 0)).toEqual({ beacon: 'verified', misses: 1 });
  });

  it('drops it on the second miss in a row', () => {
    expect(MESH_MISSES_TO_DROP).toBe(2);
    expect(holdMeshBeacon('verified', 'absent', 1)).toEqual({ beacon: 'absent', misses: 0 });
  });

  it('starts counting again once the beacon answers', () => {
    expect(holdMeshBeacon('verified', 'verified', 1)).toEqual({ beacon: 'verified', misses: 0 });
  });

  it('never smooths over a beacon that fails verification', () => {
    expect(holdMeshBeacon('verified', 'invalid', 0)).toEqual({ beacon: 'invalid', misses: 0 });
  });

  it('holds nothing that was not verified', () => {
    for (const previous of ['absent', 'invalid', 'unknown'] as const) {
      expect(holdMeshBeacon(previous, 'absent', 0)).toEqual({ beacon: 'absent', misses: 0 });
    }
  });
});

describe('network identity for re-checks', () => {
  const wifi = (details: object) => ({ type: 'wifi', isConnected: true, details });

  it('ignores signal strength, link speed and frequency', () => {
    const a = networkIdentity(wifi({ ipAddress: '10.0.0.5', subnet: '255.255.255.0', strength: 80, linkSpeed: 72, frequency: 2412 }));
    const b = networkIdentity(wifi({ ipAddress: '10.0.0.5', subnet: '255.255.255.0', strength: 41, linkSpeed: 26, frequency: 2437 }));
    expect(a).toBe(b);
  });

  it('changes with the address, the network type or a lost connection', () => {
    const base = networkIdentity(wifi({ ipAddress: '10.0.0.5' }));
    expect(networkIdentity(wifi({ ipAddress: '10.0.0.6' }))).not.toBe(base);
    expect(networkIdentity({ type: 'cellular', isConnected: true, details: { ipAddress: '10.0.0.5' } })).not.toBe(base);
    expect(networkIdentity({ type: 'wifi', isConnected: false, details: { ipAddress: '10.0.0.5' } })).not.toBe(base);
  });

  it('copes with no details', () => {
    expect(networkIdentity({ type: 'none', details: null })).toBe('none|up||||||');
  });
});
