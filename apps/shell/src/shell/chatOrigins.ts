/**
 * What Chat may get a NIP-98 signature for (CR-3): the gate's paths under `/v1/` on
 * mesh-core, which phones on the mesh reach over its private link. The gate shares that
 * host with the mesh controller, so the entry carries a path prefix: a signature can never
 * be had for the controller's own paths. A lookalike host, another port or an http URL is
 * refused by the kernel check too.
 */
export const CHAT_GATE_ORIGINS: readonly string[] = ['https://mesh-core.afribit.africa/v1/'];
