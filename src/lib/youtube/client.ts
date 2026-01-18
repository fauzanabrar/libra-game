import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const SCOPES = ["https://www.googleapis.com/auth/youtube.readonly"];

const getRedirectUri = () => {
  const explicit = process.env.GOOGLE_OAUTH_REDIRECT_URI;
  if (explicit) {
    return explicit;
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    throw new Error("Missing NEXT_PUBLIC_SITE_URL");
  }
  return `${siteUrl.replace(/\/$/, "")}/api/youtube/callback`;
};

const createOAuthClient = (): OAuth2Client => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing Google OAuth environment variables");
  }

  return new google.auth.OAuth2(clientId, clientSecret, getRedirectUri());
};

export const getYoutubeAuthUrl = (state: string) => {
  const oauth2 = createOAuthClient();
  return oauth2.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
  });
};

export const exchangeCodeForTokens = async (code: string) => {
  const oauth2 = createOAuthClient();
  const { tokens } = await oauth2.getToken(code);
  return tokens;
};

const persistTokens = async (
  userId: string,
  tokens: {
    access_token?: string | null;
    refresh_token?: string | null;
    scope?: string | null;
    expiry_date?: number | null;
  }
) => {
  const supabase = createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("youtube_tokens")
    .select("refresh_token")
    .eq("user_id", userId)
    .maybeSingle();

  const refreshToken = tokens.refresh_token || existing?.refresh_token || null;

  await supabase.from("youtube_tokens").upsert({
    user_id: userId,
    access_token: tokens.access_token ?? null,
    refresh_token: refreshToken,
    scope: tokens.scope ?? null,
    expires_at: tokens.expiry_date
      ? new Date(tokens.expiry_date).toISOString()
      : null,
  });
};

export const getYoutubeClientForUser = async (userId: string) => {
  const supabase = createServerSupabaseClient();
  const { data: record, error } = await supabase
    .from("youtube_tokens")
    .select("access_token, refresh_token, scope, expires_at")
    .eq("user_id", userId)
    .single();

  if (error || !record) {
    throw new Error("YouTube tokens not found");
  }

  const oauth2 = createOAuthClient();
  oauth2.setCredentials({
    access_token: record.access_token ?? undefined,
    refresh_token: record.refresh_token ?? undefined,
    expiry_date: record.expires_at ? new Date(record.expires_at).getTime() : undefined,
  });

  oauth2.on("tokens", (tokens) => {
    if (!tokens.access_token && !tokens.refresh_token) {
      return;
    }
    persistTokens(userId, tokens).catch(() => undefined);
  });

  return google.youtube({ version: "v3", auth: oauth2 });
};
