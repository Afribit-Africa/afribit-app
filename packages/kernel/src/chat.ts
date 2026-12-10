/**
 * Chat's host-integration values (C1): the fixed mesh origins and Matrix server
 * name the shell hands to Chat, plus the mapping from a broker outcome to the
 * payment outcome Chat's host promises.
 */
import type { CapabilityOutcome } from '@afribit/feature-sdk';

/**
 * The gate Chat signs NIP-98 requests for (CR-3). Phones reach it, and the Matrix
 * homeserver, through mesh-core's Caddy on the mesh's private link, under the name the
 * mesh router resolves locally, so Chat keeps working when the site's internet line is
 * down. The shell's signing allow-list (`chatOrigins.ts`) limits signatures to the
 * gate's `/v1/` paths on this origin; a shell test pins the two together.
 */
export const CHAT_GATE_ORIGIN = 'https://mesh-core.afribit.africa';
/** The Matrix homeserver Chat syncs with (client and media paths only, for guests on the mesh). */
export const CHAT_MATRIX_ORIGIN = 'https://mesh-core.afribit.africa';
/** The Matrix server name in user ids (`@user:chat.mesh.afribit.africa`). */
export const CHAT_MATRIX_SERVER_NAME = 'chat.mesh.afribit.africa';

/** A payment hand-off outcome: a payment never carries an identity profile or an address read. */
export type PaymentOutcome = Exclude<CapabilityOutcome, { status: 'profile' } | { status: 'address' }>;

/**
 * Narrows a broker outcome to the payment outcome the Chat host returns. Only
 * `profile.read` yields a `profile` result, so a payment can never receive one;
 * treat that as a failed hand-off rather than leak a profile through `pay`.
 */
export function chatPaymentOutcome(outcome: CapabilityOutcome): PaymentOutcome {
  if (outcome.status === 'profile') {
    return { requestId: outcome.requestId, status: 'failed', code: 'unexpected-profile' };
  }
  if (outcome.status === 'address') {
    return { requestId: outcome.requestId, status: 'failed', code: 'unexpected-address' };
  }
  return outcome;
}
