export const TASKS_ORIGIN = 'https://tasks-api.insats.org';
export const FUND_RP_ID = 'fund.afribit.africa';
export const FUND_ORIGIN = 'https://' + FUND_RP_ID;

/** The origins each member feature may have the device identity sign for. */
export const MEMBER_SIGNING: Readonly<Record<string, readonly string[]>> = {
  tasks: [TASKS_ORIGIN],
  fund: [FUND_ORIGIN],
};

/** The only paths a member feature may sign: its sign-in endpoints, never a data route. */
export const MEMBER_AUTH_PATHS: Readonly<Record<string, readonly string[]>> = {
  tasks: ['/v1/app/session'],
  fund: ['/api/app/session', '/api/app/passkey/options', '/api/app/passkey/link'],
};
