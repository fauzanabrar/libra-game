import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import { processAnswer } from "@/lib/game/answers";
import { createNextQuestion } from "@/lib/game/engine";
import { createServerSupabaseClient, getUserFromAccessToken } from "@/lib/supabase/server";
import { getYoutubeClientForUser } from "@/lib/youtube/client";

const parseAnswer = (message: string) => {
  const match = message.match(/-?\d+/);
  if (!match) {
    return null;
  }
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function GET(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const gameId = url.searchParams.get("gameId");
  const liveChatId = url.searchParams.get("liveChatId");
  const questionId = url.searchParams.get("questionId");
  const pageToken = url.searchParams.get("pageToken") || undefined;

  if (!gameId) {
    return NextResponse.json({ error: "Missing gameId" }, { status: 400 });
  }

  try {
    const user = await getUserFromAccessToken(token);
    const supabase = createServerSupabaseClient();

    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("id, host_user_id, stats, current_skill, difficulty_level")
      .eq("id", gameId)
      .single();

    if (gameError || !game) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    if (game.host_user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!liveChatId) {
      return NextResponse.json({ error: "Missing liveChatId" }, { status: 400 });
    }

    let openQuestionId = questionId;

    const youtube = await getYoutubeClientForUser(user.id);
    const response = await youtube.liveChatMessages.list({
      liveChatId: liveChatId,
      part: ["snippet", "authorDetails"],
      pageToken,
      maxResults: 200,
    });

    const items = response.data.items ?? [];
    let processed = 0;
    let questionClosed = false;

    for (const item of items) {
      const snippet = item.snippet;
      const author = item.authorDetails;

      if (!snippet || snippet.type !== "textMessageEvent") {
        continue;
      }

      const message =
        snippet.textMessageDetails?.messageText || snippet.displayMessage || "";
      const answer = parseAnswer(message);

      if (answer === null || !questionId || !author?.channelId) {
        continue;
      }

      const result = await processAnswer(supabase, {
        gameId,
        questionId: questionId,
        answer,
        source: "youtube",
        sourceUserKey: author.channelId,
        displayName: author.displayName || "YouTube Player",
      });

      processed += 1;

      if (result.correct && !questionClosed) {
        const newQuestion = await createNextQuestion(supabase, game);
        openQuestionId = newQuestion.id;
        questionClosed = true;
        break;
      }
    }

    return NextResponse.json({
      openQuestionId,
      nextPageToken: response.data.nextPageToken ?? null,
      pollingIntervalMillis: response.data.pollingIntervalMillis ?? 4000,
      totalMessages: items.length,
      processed,
    });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Unknown YouTube API error";
    return NextResponse.json(
      {
        error: "Failed to poll YouTube chat",
        detail: process.env.NODE_ENV === "production" ? undefined : detail,
      },
      { status: 500 }
    );
  }
}
