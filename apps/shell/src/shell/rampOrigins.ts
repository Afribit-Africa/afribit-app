/** The ramp service (services/ramp) on Afribit's server: Buy bitcoin with M-Pesa. */
export const RAMP_ORIGIN = 'https://ramp.afribit.africa';

/**
 * The only requests the shell signs for the Wallet. The Wallet never sees the identity key and
 * cannot ask the broker for a signature; the shell's own ramp client calls these paths for it.
 */
export const RAMP_PATHS: readonly string[] = ['/v1/buy/quote', '/v1/buy/orders', '/v1/buy/orders/status'];
