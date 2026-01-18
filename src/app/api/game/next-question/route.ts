import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import { createNextQuestion } from "@/lib/game/engine";
import { createServerSupabaseClient, getUserFromAccessToken } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { gameId?: string } | null = null;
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
      .select("id, host_user_id, stats, current_skill, difficulty_level")
      .eq("id", body.gameId)
      .single();

    if (gameError || !game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    if (game.host_user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const question = await createNextQuestion(supabase, game);

    return NextResponse.json({ question });
  } catch {
    return NextResponse.json(
      { error: "Failed to create next question." },
      { status: 500 }
    );
  }
}
