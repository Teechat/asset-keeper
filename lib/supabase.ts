import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// Server-only. The service role key bypasses row-level security, so this
// client must never be imported into a browser component. All browser
// access goes through the /api routes, which check the signed-in user.
if (typeof window !== "undefined") {
  throw new Error("lib/supabase is server-only");
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export const supabaseAdmin = createClient<Database>(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
