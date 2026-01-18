import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateOverallLevel,
  coerceStats,
  updateGameStats,
} from "@/lib/game/engine";
import type { SkillKey } from "@/lib/math";

export type AnswerSource = "web" | "youtube";

export interface AnswerInput {
  gameId: string;
  questionId: string;
  answer: number;
  source: AnswerSource;
  sourceUserKey: string;
  displayName: string;
}

export interface AnswerResult {
  correct: boolean;
  expected: number;
  duplicate: boolean;
  winner: boolean;
  elapsedMs: number | null;
}

const buildElapsedMs = (issuedAt: string | null) => {
  if (!issuedAt) {
    return null;
  }
  const issuedMs = new Date(issuedAt).getTime();
  if (Number.isNaN(issuedMs)) {
    return null;
  }
  return Math.max(0, Date.now() - issuedMs);
};

export const processAnswer = async (
  supabase: SupabaseClient,
  input: AnswerInput
): Promise<AnswerResult> => {
  const { data: question, error: questionError } = await supabase
    .from("questions")
    .select(
      "id, game_id, answer, skill, level, issued_at, status, answered_at"
    )
    .eq("id", input.questionId)
    .eq("game_id", input.gameId)
    .single();

  if (questionError || !question) {
    throw questionError ?? new Error("Question not found.");
  }

  const correct = input.answer === question.answer;
  const elapsedMs = buildElapsedMs(question.issued_at);

  const { error: insertError } = await supabase.from("answers").insert({
    game_id: input.gameId,
    question_id: input.questionId,
    source: input.source,
    source_user_key: input.sourceUserKey,
    display_name: input.displayName,
    answer: input.answer,
    correct,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        correct,
        expected: question.answer,
        duplicate: true,
        winner: false,
        elapsedMs,
      };
    }
    throw insertError;
  }

  const winner = Boolean(correct && !question.answered_at);

  if (winner) {
    await supabase
      .from("questions")
      .update({
        status: "closed",
        answered_at: new Date().toISOString(),
        answer_ms: elapsedMs,
        winner_key: input.sourceUserKey,
        winner_name: input.displayName,
        winner_source: input.source,
      })
      .eq("id", input.questionId);
  }

  if (correct) {
    const { data: existing } = await supabase
      .from("leaderboard")
      .select("id, correct_count")
      .eq("game_id", input.gameId)
      .eq("source_user_key", input.sourceUserKey)
      .maybeSingle();

    if (existing) {
      await supabase
        .from("leaderboard")
        .update({
          display_name: input.displayName,
          correct_count: existing.correct_count + 1,
          last_correct_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await supabase.from("leaderboard").insert({
        game_id: input.gameId,
        source: input.source,
        source_user_key: input.sourceUserKey,
        display_name: input.displayName,
        correct_count: 1,
        last_correct_at: new Date().toISOString(),
      });
    }
  }

  if (winner && elapsedMs !== null) {
    const { data: game } = await supabase
      .from("games")
      .select("stats")
      .eq("id", input.gameId)
      .single();

    if (game) {
      const stats = coerceStats(game.stats);
      const nextStats = updateGameStats(
        stats,
        question.skill as SkillKey,
        true,
        elapsedMs
      );

      await supabase
        .from("games")
        .update({
          stats: nextStats,
          difficulty_level: calculateOverallLevel(nextStats),
        })
        .eq("id", input.gameId);
    }
  }

  return {
    correct,
    expected: question.answer,
    duplicate: false,
    winner,
    elapsedMs,
  };
};
