import { NextRequest, NextResponse } from "next/server";
import { runReminderCheck, runMonthlySummary } from "@/lib/reminder-scheduler";
import { supabaseAdmin } from "@/lib/supabase";
import { safeEqual } from "@/lib/security";

export const dynamic = "force-dynamic";

// Called by Vercel Cron (see vercel.json), which sends
// "Authorization: Bearer <CRON_SECRET>" automatically.
//   mode=check   → daily 08:00 Bangkok: advance notices and due/overdue alerts
//   mode=monthly → 1st of the month: full month overview
// The secret is accepted only in the header, never in the URL, so it can't
// end up in access logs or browser history.

function authorized(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  return safeEqual(header.slice(7), expected);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const mode = req.nextUrl.searchParams.get("mode") ?? "check";

  try {
    if (mode === "monthly") {
      await runMonthlySummary();
      return NextResponse.json({ ok: true, mode: "monthly" });
    }

    const result = await runReminderCheck();

    // Housekeeping: drop sign-in links that expired more than a day ago.
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { error: cleanupError } = await supabaseAdmin.from("login_tokens").delete().lt("expires_at", cutoff);
    if (cleanupError) console.error("Sign-in link cleanup failed:", cleanupError);

    return NextResponse.json({ ok: true, mode: "check", ...result });
  } catch (err) {
    console.error("Reminder run failed:", err);
    return NextResponse.json({ error: "Reminder run failed" }, { status: 500 });
  }
}
