import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import { getUserFromAccessToken } from "@/lib/supabase/server";
import { getYoutubeClientForUser } from "@/lib/youtube/client";

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const videoId = url.searchParams.get("videoId");

  if (!videoId) {
    return NextResponse.json({ error: "Missing videoId" }, { status: 400 });
  }

  try {
    const user = await getUserFromAccessToken(token);
    const youtube = await getYoutubeClientForUser(user.id);

    const response = await youtube.videos.list({
      part: ["liveStreamingDetails"],
      id: [videoId],
    });

    const details = response.data.items?.[0]?.liveStreamingDetails;
    const liveChatId = details?.activeLiveChatId || null;

    if (!liveChatId) {
      return NextResponse.json({ error: "Live chat not found" }, { status: 404 });
    }

    return NextResponse.json({ liveChatId });
  } catch {
    return NextResponse.json({ error: "Failed to fetch live chat id" }, { status: 500 });
  }
}
