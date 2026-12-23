import { createHmac, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "./supabase";
import { isUuid, safeEqual, sha256 } from "./security";

// How sign-in works
// -----------------
// 1. The LINE bot knows who you are (LINE signs every webhook), so when you
//    type /dashboard it creates a one-time sign-in link that expires after
//    LOGIN_LINK_MINUTES. Only a hash of the link's token is stored.
// 2. Opening the link (/auth?t=...) uses up the token and sets a signed,
//    HttpOnly session cookie on that phone for SESSION_DAYS.
// 3. Every API call reads the user from that cookie. Nothing the browser
//    sends (no ?uid=, no user ID in the body) decides whose data you get.

export const SESSION_COOKIE = "keepr_session";
const SESSION_DAYS = 90;
const LOGIN_LINK_MINUTES = 15;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function appUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (!url) throw new Error("NEXT_PUBLIC_APP_URL is not set");
  return url;
}

// ---- Sessions ---------------------------------------------------------

export function setSessionCookie(res: NextResponse, userId: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const exp = Math.floor(Date.now() / 1000) + maxAge;
  const payload = `${userId}.${exp}`;
  res.cookies.set(SESSION_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
}

/** Returns the signed-in user's id (users.id), or null. */
export function getSessionUserId(req: NextRequest): string | null {
  const raw = req.cookies.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;

  if (!isUuid(userId)) return null;
  const exp = Number(expStr);
  if (!Number.isInteger(exp) || exp * 1000 < Date.now()) return null;
  if (!safeEqual(sig, sign(`${userId}.${expStr}`))) return null;

  return userId;
}

export function notSignedIn() {
  return NextResponse.json({ error: "Not signed in" }, { status: 401 });
}

// ---- One-time sign-in links -------------------------------------------

/** Creates a single-use sign-in link for this user. `to: "add"` opens the Add form. */
export async function createLoginLink(userId: string, to?: "add"): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LOGIN_LINK_MINUTES * 60 * 1000).toISOString();

  const { error } = await supabaseAdmin
    .from("login_tokens")
    .insert({ token_hash: sha256(token), user_id: userId, expires_at: expiresAt });
  if (error) throw new Error("Failed to create sign-in link: " + error.message);

  const url = new URL("/auth", appUrl());
  url.searchParams.set("t", token);
  if (to) url.searchParams.set("to", to);
  return url.toString();
}

/** Uses up a sign-in token. Returns the user id, or null if it is unknown, used or expired. */
export async function redeemLoginToken(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const now = new Date().toISOString();
  // The update only matches an unused, unexpired token, so two taps on the
  // same link can never both succeed.
  const { data, error } = await supabaseAdmin
    .from("login_tokens")
    .update({ used_at: now })
    .eq("token_hash", sha256(token))
    .is("used_at", null)
    .gt("expires_at", now)
    .select("user_id")
    .maybeSingle();

  if (error || !data) return null;
  return data.user_id as string;
}

export const LOGIN_LINK_LIFETIME_MINUTES = LOGIN_LINK_MINUTES;
