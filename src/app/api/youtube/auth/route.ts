import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import { getYoutubeAuthUrl } from "@/lib/youtube/client";
import { getUserFromAccessToken } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const user = await getUserFromAccessToken(token);
    const state = randomUUID();
    const url = getYoutubeAuthUrl(state);

    const response = NextResponse.json({ url });
    response.cookies.set({
      name: "yt_oauth_state",
      value: JSON.stringify({ state, userId: user.id }),
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 600,
      path: "/",
    });

    return response;
  } catch {
    return NextResponse.json({ error: "Failed to start OAuth" }, { status: 500 });
  }
}
