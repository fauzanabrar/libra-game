
import {
  createDefaultStats,
  generateQuestion,
  pickSkill,
  updateStats,
  type Question,
  type SkillKey,
  type Stats,
} from "@/lib/math";
import { SupabaseClient } from "@supabase/supabase-js";

const SKILL_LIST: SkillKey[] = ["add", "sub", "mul", "div"];

const isSkillKey = (value: string): value is SkillKey =>
  SKILL_LIST.includes(value as SkillKey);

export const coerceStats = (value: unknown): Stats => {
  if (!value || typeof value !== "object") {
    return createDefaultStats();
  }

  const record = value as Stats;
  const hasAllSkills = SKILL_LIST.every((skill) =>
    Boolean(record[skill] && typeof record[skill].level === "number")
  );

  return hasAllSkills ? record : createDefaultStats();
};

export const selectSkill = (currentSkill: string | null, stats: Stats) => {
  if (currentSkill && isSkillKey(currentSkill)) {
    return currentSkill;
  }
  return pickSkill(stats);
};

export const getSkillLevel = (stats: Stats, skill: SkillKey) =>
  stats[skill]?.level ?? 1;

export const buildQuestion = (skill: SkillKey, level: number): Question =>
  generateQuestion(skill, level, { allowNegative: false });

export const updateGameStats = (
  stats: Stats,
  skill: SkillKey,
  correct: boolean,
  elapsedMs: number
) => updateStats(stats, skill, correct, elapsedMs);

export const calculateOverallLevel = (stats: Stats) => {
  const total = SKILL_LIST.reduce((sum, skill) => sum + stats[skill].level, 0);
  return Math.round(total / SKILL_LIST.length);
};

export const createNextQuestion = async (
  supabase: SupabaseClient,
  game: {
    id: string;
    stats: unknown;
    current_skill: string | null;
    difficulty_level: number | null;
  }
) => {
  await supabase
    .from("questions")
    .update({ status: "closed" })
    .eq("game_id", game.id)
    .eq("status", "open");

  const stats = coerceStats(game.stats);
  const skill = selectSkill(game.current_skill, stats);
  const level = getSkillLevel(stats, skill) || game.difficulty_level || 1;
  const question = buildQuestion(skill, level);

  const { data: inserted, error: insertError } = await supabase
    .from("questions")
    .insert({
      game_id: game.id,
      text: question.text,
      answer: question.answer,
      skill,
      level,
      status: "open",
    })
    .select("id, text, answer, skill, level, issued_at")
    .single();

  if (insertError || !inserted) {
    throw new Error(insertError?.message ?? "Failed to create question.");
  }

  await supabase
    .from("games")
    .update({
      stats,
      difficulty_level: calculateOverallLevel(stats),
    })
    .eq("id", game.id);

  return inserted;
};

