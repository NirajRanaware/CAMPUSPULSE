import type { NextRequest } from "next/server";
import { handleAuthCallback } from "@/features/authentication/service";

/**
 * Handles Supabase Auth email confirmation & password-recovery PKCE code exchanges.
 */
export async function GET(request: NextRequest) {
  return handleAuthCallback(request);
}
