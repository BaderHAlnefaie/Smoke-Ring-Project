import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/database";

let cached: ReturnType<typeof createSupabaseClient<Database>> | null = null;

/**
 * Cookie-less anon client for public reads under RLS. Unlike the SSR client
 * it never touches cookies(), so it can be used inside unstable_cache.
 */
export function createAnonClient() {
  if (cached) return cached;
  cached = createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return cached;
}
