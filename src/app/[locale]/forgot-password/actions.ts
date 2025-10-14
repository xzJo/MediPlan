"use server";

import { supabaseServer } from "@/lib/supabaseServer";

export async function resetPasswordForEmail(email: string, locale: string) {
  const redirectTo = `${process.env.NEXT_PUBLIC_APP_URL}/${locale}/reset-password`;

  const { error } = await supabaseServer.auth.resetPasswordForEmail(email, {
    redirectTo,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}
