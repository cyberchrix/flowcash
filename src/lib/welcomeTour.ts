import { BANK_SETUP_PENDING } from "@/lib/bankSetup";

export const welcomeTourDeviceKey = "availo.welcome-tour.v1";

export function welcomeTourKey(
  pathname: string,
  user: { id: string; user_metadata?: Record<string, unknown> } | null,
  loading: boolean,
) {
  if (loading) return null;
  if (pathname === "/auth") return user ? null : welcomeTourDeviceKey;
  if (pathname !== "/" || !user) return null;

  const bankSetupPending = user.user_metadata?.[BANK_SETUP_PENDING];
  if (bankSetupPending === true) return null;
  return bankSetupPending === false ? `${welcomeTourDeviceKey}.${user.id}` : welcomeTourDeviceKey;
}
