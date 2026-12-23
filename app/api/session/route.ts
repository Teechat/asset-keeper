import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getSessionUserId, notSignedIn } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// GET /api/session — who is signed in on this phone (name and picture for the header)
export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return notSignedIn();

  const { data: user } = await supabaseAdmin
    .from("users")
    .select("display_name, picture_url")
    .eq("id", userId)
    .maybeSingle();

  if (!user) {
    const res = notSignedIn();
    clearSessionCookie(res);
    return res;
  }

  return NextResponse.json(
    { displayName: user.display_name ?? "", pictureUrl: user.picture_url ?? "" },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// DELETE /api/session — sign out on this phone
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
