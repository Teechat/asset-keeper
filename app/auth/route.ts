import { NextRequest, NextResponse } from "next/server";
import { redeemLoginToken, setSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

// GET /auth?t=<one-time token>[&to=add]
// Opened from a link the LINE bot sends. Uses up the token, signs this phone
// in with a session cookie, then sends you on to the dashboard — so the token
// never stays in the address bar or browser history.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const to = req.nextUrl.searchParams.get("to");

  const dest = new URL("/dashboard", req.nextUrl.origin);
  let userId: string | null = null;
  try {
    userId = await redeemLoginToken(token);
  } catch (err) {
    console.error("Sign-in link check failed:", err);
  }

  if (!userId) {
    dest.searchParams.set("signin", "expired");
    const res = NextResponse.redirect(dest, 303);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  if (to === "add") dest.searchParams.set("action", "add");
  const res = NextResponse.redirect(dest, 303);
  setSessionCookie(res, userId);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
