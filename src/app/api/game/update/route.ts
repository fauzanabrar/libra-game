import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import {
  createServerSupabaseClient,
  getUserFromAccessToken,
} from "@/lib/supabase/server";

export async function POST(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body:
    | {
        gameId?: string;
        liveChatId?: string | null;
        youtubeVideoId?: string | null;
      }
    | null = null;

  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body?.gameId) {
    return NextResponse.json({ error: "Missing gameId" }, { status: 400 });
  }

  try {
    const user = await getUserFromAccessToken(token);
    const supabase = createServerSupabaseClient();

    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("id, host_user_id")
      .eq("id", body.gameId)
      .single();

    if (gameError || !game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    if (game.host_user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updates: Record<string, string | null> = {};
    if (body.liveChatId !== undefined) {
      updates.live_chat_id = body.liveChatId;
    }
    if (body.youtubeVideoId !== undefined) {
      updates.youtube_video_id = body.youtubeVideoId;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No updates provided" }, { status: 400 });
    }

    const { data: updated, error: updateError } = await supabase
      .from("games")
      .update(updates)
      .eq("id", body.gameId)
      .select(
        "id, name, host_user_id, live_chat_id, youtube_video_id, current_skill, difficulty_level"
      )
      .single();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: updateError?.message ?? "Failed to update game" },
        { status: 500 }
      );
    }

    return NextResponse.json({ game: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update game" },
      { status: 500 }
    );
  }
}
