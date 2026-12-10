import { CHAT_GATE_ORIGIN, assertAllowedRequest } from '@afribit/kernel';
import { describe, expect, it } from 'vitest';
import { CHAT_GATE_ORIGINS } from '../src/shell/chatOrigins';

describe('chat signing origins', () => {
  it('allows only the gate paths on mesh-core', () => {
    expect(CHAT_GATE_ORIGINS).toEqual(['https://mesh-core.afribit.africa/v1/']);
  });

  it('matches the gate origin Chat runs against', () => {
    expect(CHAT_GATE_ORIGINS).toEqual([`${CHAT_GATE_ORIGIN}/v1/`]);
  });

  it('covers the gate requests and none of the controller paths', () => {
    for (const path of ['/v1/session', '/v1/device/revoke']) {
      expect(() => assertAllowedRequest(`${CHAT_GATE_ORIGIN}${path}`, CHAT_GATE_ORIGINS)).not.toThrow();
    }
    for (const path of ['/start', '/.well-known/afribit-mesh-proof', '/_matrix/client/v3/sync', '/v1', '/v1/../start', '/V1/session']) {
      expect(() => assertAllowedRequest(`${CHAT_GATE_ORIGIN}${path}`, CHAT_GATE_ORIGINS)).toThrow();
    }
  });
});
