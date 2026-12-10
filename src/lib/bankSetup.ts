export const BANK_SETUP_PENDING = "availo_bank_setup_pending";
export const BANK_SETUP_PATH = "/onboarding";

export function needsBankSetup(user: { user_metadata?: Record<string, unknown> }) {
  return user.user_metadata?.[BANK_SETUP_PENDING] === true;
}
