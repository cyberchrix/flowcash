import { BANK_SETUP_PENDING } from "@/lib/bankSetup";
import { supabase } from "@/lib/supabase";

export async function completeBankSetup() {
  const { error } = await supabase.auth.updateUser({ data: { [BANK_SETUP_PENDING]: false } });
  if (error) throw error;
}
