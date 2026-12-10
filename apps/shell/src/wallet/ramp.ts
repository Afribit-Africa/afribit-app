import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { authorizeRequest } from '../shell/identity';
import { RAMP_ORIGIN } from '../shell/rampOrigins';
import { createRampClient } from './rampCore';

/**
 * The Wallet's Buy-with-M-Pesa client. The shell signs each call with the Afribit identity,
 * limited to the ramp origin and its three Buy paths; the Wallet only sees the results.
 */
export const walletRamp = createRampClient({
  origin: RAMP_ORIGIN,
  fetch: (input, init) => fetch(input, init),
  authorize: async (url, body) =>
    authorizeRequest('wallet', {
      method: 'POST',
      url,
      bodySha256: await digestStringAsync(CryptoDigestAlgorithm.SHA256, body),
      allowedOrigins: [RAMP_ORIGIN],
    }),
});
