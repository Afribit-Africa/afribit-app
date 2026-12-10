import { createContactAddressStore } from './contactAddressCore';

/** The shell's single record of the Wallet's own receive address (#148). */
export const walletContactAddress = createContactAddressStore();
