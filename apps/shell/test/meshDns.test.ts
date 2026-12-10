import { describe, expect, it } from 'vitest';
import { meshDnsAdvice, settingsPathFor, type MeshDnsObservation } from '../src/shell/meshDns';

const CLOUDFLARE = ['104.21.39.130', '172.67.145.78'];
const base: MeshDnsObservation = { onWifi: true, privateDnsHost: null, vpn: false, wifiAnswer: ['10.254.30.1'], systemAnswer: ['10.254.30.1'] };

describe('mesh DNS advice', () => {
  it('stays quiet when the phone sees the mesh answer', () => {
    expect(meshDnsAdvice(base)).toBeNull();
  });

  it('names Private DNS when a hostname is set and hides the mesh', () => {
    expect(meshDnsAdvice({ ...base, privateDnsHost: 'dns.google', systemAnswer: CLOUDFLARE })).toBe('private-dns');
  });

  it('names Private DNS when strict mode gets no answer at all (no internet pass)', () => {
    expect(meshDnsAdvice({ ...base, privateDnsHost: 'one.one.one.one', systemAnswer: [] })).toBe('private-dns');
  });

  it('names a VPN when no Private DNS hostname is set', () => {
    expect(meshDnsAdvice({ ...base, vpn: true, systemAnswer: CLOUDFLARE })).toBe('vpn');
  });

  it('prefers Private DNS when both are present', () => {
    expect(meshDnsAdvice({ ...base, vpn: true, privateDnsHost: 'dns.adguard.com', systemAnswer: [] })).toBe('private-dns');
  });

  it('never fires on a home Wi-Fi whose DNS gives the public answer', () => {
    expect(meshDnsAdvice({ ...base, privateDnsHost: 'dns.google', wifiAnswer: CLOUDFLARE, systemAnswer: CLOUDFLARE })).toBeNull();
    expect(meshDnsAdvice({ ...base, privateDnsHost: 'dns.google', wifiAnswer: [], systemAnswer: [] })).toBeNull();
  });

  it('stays quiet off Wi-Fi, on iOS, and without a cause it can name', () => {
    expect(meshDnsAdvice(null)).toBeNull();
    expect(meshDnsAdvice({ ...base, onWifi: false, privateDnsHost: 'dns.google', systemAnswer: [] })).toBeNull();
    expect(meshDnsAdvice({ ...base, unsupported: true, privateDnsHost: 'dns.google', systemAnswer: [] })).toBeNull();
    expect(meshDnsAdvice({ ...base, systemAnswer: CLOUDFLARE })).toBeNull();
  });

  it('treats only local addresses as a mesh answer', () => {
    for (const ip of ['192.168.1.5', '172.16.0.1', '172.31.255.1', '100.64.0.1', '100.127.0.1']) {
      expect(meshDnsAdvice({ ...base, wifiAnswer: [ip], systemAnswer: [], privateDnsHost: 'x' })).toBe('private-dns');
    }
    for (const ip of ['172.32.0.1', '100.128.0.1', '8.8.8.8', '10.0.0', 'x10.0.0.1']) {
      expect(meshDnsAdvice({ ...base, wifiAnswer: [ip], systemAnswer: [], privateDnsHost: 'x' })).toBeNull();
    }
  });
});

describe('settings wording', () => {
  it('matches the phone maker', () => {
    expect(settingsPathFor('Xiaomi')).toBe('xiaomi');
    expect(settingsPathFor('Redmi')).toBe('xiaomi');
    expect(settingsPathFor('samsung')).toBe('samsung');
    expect(settingsPathFor('Google')).toBe('generic');
    expect(settingsPathFor('')).toBe('generic');
  });
});
