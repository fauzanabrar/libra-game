import { NextResponse } from "next/server";
import { getBearerToken } from "@/lib/api/auth";
import { processAnswer } from "@/lib/game/answers";
import { createServerSupabaseClient, getUserFromAccessToken } from "@/lib/supabase/server";

const parseNumber = (value: unknown) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

export async function POST(request: Request) {
  let body:
    | {
        gameId?: string;
        questionId?: string;
        answer?: string | number;
        source?: "web" | "youtube";
        sourceUserKey?: string;
        displayName?: string;
      }
    | null = null;

  try {
    body = await request.json();
  } catch {
    body = null;
  }

  if (!body?.gameId || !body.questionId) {
    return NextResponse.json({ error: "Missing gameId or questionId" }, { status: 400 });
  }

  const numericAnswer = parseNumber(body.answer);
  if (numericAnswer === null) {
    return NextResponse.json({ error: "Invalid answer" }, { status: 400 });
  }

  const source = body.source ?? "web";
  const supabase = createServerSupabaseClient();

  try {
    if (source === "web") {
      const token = getBearerToken(request);
      if (!token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const user = await getUserFromAccessToken(token);
      const displayName =
        body.displayName?.trim() ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email ||
        "Player";

      const result = await processAnswer(supabase, {
        gameId: body.gameId,
        questionId: body.questionId,
        answer: numericAnswer,
        source: "web",
        sourceUserKey: user.id,
        displayName,
      });

      return NextResponse.json(result);
    }

    if (source === "youtube") {
      if (!body.sourceUserKey || !body.displayName) {
        return NextResponse.json({ error: "Missing YouTube user info" }, { status: 400 });
      }

      const result = await processAnswer(supabase, {
        gameId: body.gameId,
        questionId: body.questionId,
        answer: numericAnswer,
        source: "youtube",
        sourceUserKey: body.sourceUserKey,
        displayName: body.displayName,
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Invalid source" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Failed to process answer" }, { status: 500 });
  }
}
