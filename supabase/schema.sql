create extension if not exists "pgcrypto";

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Main',
  host_user_id uuid references auth.users(id) on delete set null,
  difficulty_level int not null default 1,
  current_skill text not null default 'mix',
  stats jsonb,
  live_chat_id text,
  youtube_video_id text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  text text not null,
  answer int not null,
  skill text not null,
  level int not null,
  status text not null default 'open',
  issued_at timestamptz not null default now(),
  answered_at timestamptz,
  answer_ms int,
  winner_key text,
  winner_name text,
  winner_source text
);

alter table public.questions
  add constraint questions_skill_check
  check (skill in ('add', 'sub', 'mul', 'div'));

alter table public.questions
  add constraint questions_status_check
  check (status in ('open', 'closed'));

create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  source text not null,
  source_user_key text not null,
  display_name text not null,
  answer int not null,
  correct boolean not null,
  created_at timestamptz not null default now()
);

alter table public.answers
  add constraint answers_source_check
  check (source in ('web', 'youtube'));

create unique index if not exists answers_question_user_unique
  on public.answers(question_id, source_user_key);

create table if not exists public.leaderboard (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  source text not null,
  source_user_key text not null,
  display_name text not null,
  correct_count int not null default 0,
  last_correct_at timestamptz not null default now()
);

alter table public.leaderboard
  add constraint leaderboard_source_check
  check (source in ('web', 'youtube'));

create unique index if not exists leaderboard_game_user_unique
  on public.leaderboard(game_id, source_user_key);

create index if not exists leaderboard_game_score_idx
  on public.leaderboard(game_id, correct_count desc);

create table if not exists public.youtube_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_token text,
  refresh_token text,
  scope text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger youtube_tokens_touch_updated_at
before update on public.youtube_tokens
for each row execute function public.touch_updated_at();

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.questions enable row level security;
alter table public.answers enable row level security;
alter table public.leaderboard enable row level security;
alter table public.youtube_tokens enable row level security;

create policy "Profiles readable" on public.profiles
  for select using (auth.role() = 'authenticated');

create policy "Profiles insert" on public.profiles
  for insert with check (auth.uid() = user_id);

create policy "Profiles update" on public.profiles
  for update using (auth.uid() = user_id);

create policy "Games readable" on public.games
  for select using (true);

create policy "Games insert by host" on public.games
  for insert with check (auth.uid() = host_user_id);

create policy "Games update by host" on public.games
  for update using (auth.uid() = host_user_id);

create policy "Questions readable" on public.questions
  for select using (true);

create policy "Questions insert by host" on public.questions
  for insert with check (
    auth.uid() = (select host_user_id from public.games where id = game_id)
  );

create policy "Questions update by host" on public.questions
  for update using (
    auth.uid() = (select host_user_id from public.games where id = game_id)
  );

create policy "Answers readable" on public.answers
  for select using (true);

create policy "Leaderboard readable" on public.leaderboard
  for select using (true);

create policy "Youtube tokens readable" on public.youtube_tokens
  for select using (auth.uid() = user_id);

create policy "Youtube tokens insert" on public.youtube_tokens
  for insert with check (auth.uid() = user_id);

create policy "Youtube tokens update" on public.youtube_tokens
  for update using (auth.uid() = user_id);
