import type { CapabilityOutcome } from '@afribit/feature-sdk';
import { Passkey } from 'react-native-passkey';
import { FUND_RP_ID } from './memberOrigins';

export async function fundPasskey(challenge: string, requestId: string): Promise<CapabilityOutcome> {
  if (!Passkey.isSupported()) return { requestId, status: 'unavailable', reason: 'passkey-unavailable' };
  try {
    const assertion = await Passkey.get({ rpId: FUND_RP_ID, challenge, userVerification: 'required' });
    return {
      requestId,
      status: 'completed',
      data: {
        kind: 'fund.assertion',
        assertion: {
          id: assertion.id,
          rawId: assertion.rawId ?? assertion.id,
          type: 'public-key',
          response: {
            authenticatorData: assertion.response.authenticatorData,
            clientDataJSON: assertion.response.clientDataJSON,
            signature: assertion.response.signature,
            userHandle: assertion.response.userHandle ?? null,
          },
        },
      },
    };
  } catch (error) {
    if (error && typeof error === 'object' && 'error' in error && error.error === 'UserCancelled') {
      return { requestId, status: 'cancelled' };
    }
    return { requestId, status: 'unavailable', reason: 'passkey-unavailable' };
  }
}
