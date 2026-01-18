import { NextResponse } from "next/server";
import { createDefaultStats } from "@/lib/math";
import { getBearerToken } from "@/lib/api/auth";
import { createServerSupabaseClient, getUserFromAccessToken } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string } | null = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const name = body?.name?.trim() || "Main";

  try {
    const user = await getUserFromAccessToken(token);
    const supabase = createServerSupabaseClient();

    const { data, error } = await supabase
      .from("games")
      .insert({
        name,
        host_user_id: user.id,
        current_skill: "mix",
        stats: createDefaultStats(),
      })
      .select("id, name, host_user_id, created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ game: data });
  } catch {
    return NextResponse.json({ error: "Failed to create game." }, { status: 500 });
  }
}
