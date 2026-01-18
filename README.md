# Libra Live Math

A livestream-friendly math game that pulls answers from YouTube LiveChat and signed-in web players, validates them in real time, and keeps a live leaderboard.

## Features

- Supabase auth (email/password + Google)
- Adaptive question engine (random skill mix, difficulty scaling)
- YouTube LiveChat ingestion with OAuth
- Live leaderboard + recent correct feed
- Stream-ready single-window dashboard UI

## Setup

1. Install dependencies

```bash
npm install
```

2. Create a Supabase project and run the schema

- Open the SQL editor in Supabase.
- Paste and run `supabase/schema.sql`.
- Enable Realtime for `games`, `questions`, `answers`, and `leaderboard` tables.

3. Configure Supabase Auth

- Enable Email and Google providers.
- Add your site URL (e.g. `http://localhost:3000`) in Supabase Auth settings.

4. Configure Google OAuth for YouTube

- Create OAuth credentials in Google Cloud Console.
- Add `http://localhost:3000/api/youtube/callback` as an authorized redirect URI.

5. Add environment variables

Create a `.env.local` based on `.env.example`:

```env
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
NEXT_PUBLIC_SITE_URL=http://localhost:3000
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/api/youtube/callback
```

6. Run the app

```bash
npm run dev
```

## Host Flow

1. Sign in and create a game.
2. Connect YouTube (Host Console).
3. Paste a YouTube live video URL and fetch the live chat id.
4. Start chat sync and click Next Question.

## Player Flow

1. Sign in.
2. Set a display name.
3. Submit answers directly in the Player Console.

## Notes

- The host account controls question flow and chat polling.
- Leaderboard and answers update via Supabase Realtime subscriptions.
