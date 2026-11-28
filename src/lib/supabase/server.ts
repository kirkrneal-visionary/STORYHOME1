import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeSupabaseUrl } from "@/lib/supabase/url";

const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

/**
 * Bearer access token from `Authorization: Bearer …` (native iOS / non-cookie clients).
 * Empty when absent or malformed. Never logs the token.
 */
export function bearerAccessTokenFromAuthorization(
  authorization: string | null | undefined,
): string | null {
  if (!authorization) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  const token = match?.[1]?.trim() ?? "";
  return token || null;
}

/**
 * Server-side Supabase client for the current request, or null.
 *
 * - Web (cookie session): `@supabase/ssr` bound to request cookies.
 * - Native iOS (and other non-cookie clients): `Authorization: Bearer <access_token>`
 *   with the same anon key + RLS. No service-role path here.
 *
 * Cookie session wins when both are present (browser pages). Bearer alone is
 * enough for the native app's Story Pro API calls.
 */
export async function getServerSupabase(): Promise<SupabaseClient | null> {
  if (!url || !anonKey) return null;

  const headerStore = await headers();
  const bearer = bearerAccessTokenFromAuthorization(
    headerStore.get("authorization"),
  );
  if (bearer) {
    return createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component render — safe to ignore; the
          // middleware refreshes the session cookie.
        }
      },
    },
  });
}
