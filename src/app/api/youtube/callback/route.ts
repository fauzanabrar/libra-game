import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { exchangeCodeForTokens } from "@/lib/youtube/client";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const stateCookie = cookieStore.get("yt_oauth_state");
  let returnUrl = process.env.NEXT_PUBLIC_SITE_URL || "/";
  returnUrl = returnUrl.replace(/\/$/, "");

  if (!code || !state || !stateCookie?.value) {
    const response = NextResponse.redirect(`${returnUrl}/?yt=error`);
    response.cookies.delete("yt_oauth_state");
    return response;
  }

  let parsed: { state?: string; userId?: string } | null = null;
  try {
    parsed = JSON.parse(stateCookie.value);
  } catch {
    parsed = null;
  }

  if (!parsed || parsed.state !== state || !parsed.userId) {
    const response = NextResponse.redirect(`${returnUrl}/?yt=error`);
    response.cookies.delete("yt_oauth_state");
    return response;
  }

  try {
    const tokens = await exchangeCodeForTokens(code);
    const supabase = createServerSupabaseClient();

    await supabase.from("youtube_tokens").upsert({
      user_id: parsed.userId,
      access_token: tokens.access_token ?? null,
      refresh_token: tokens.refresh_token ?? null,
      scope: tokens.scope ?? null,
      expires_at: tokens.expiry_date
        ? new Date(tokens.expiry_date).toISOString()
        : null,
    });

    const response = NextResponse.redirect(`${returnUrl}/?yt=connected`);
    response.cookies.delete("yt_oauth_state");
    return response;
  } catch {
    const response = NextResponse.redirect(`${returnUrl}/?yt=error`);
    response.cookies.delete("yt_oauth_state");
    return response;
  }
}
