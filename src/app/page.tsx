"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./page.module.css";
import { useSupabaseAuth } from "@/hooks/useSupabaseAuth";

interface Game {
  id: string;
  name: string;
  host_user_id: string | null;
  live_chat_id: string | null;
  youtube_video_id: string | null;
  current_skill: string | null;
  difficulty_level: number | null;
}

interface Question {
  id: string;
  text: string;
  answer: number;
  skill: string;
  level: number;
  status: string;
  issued_at: string;
  answered_at: string | null;
  answer_ms: number | null;
  winner_name: string | null;
  winner_source: string | null;
}

interface LeaderboardEntry {
  id: string;
  display_name: string;
  correct_count: number;
  source: string;
}

interface AnswerItem {
  id: string;
  display_name: string;
  answer: number;
  source: string;
  created_at: string;
}

const formatElapsed = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const extractVideoId = (input: string) => {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("youtu.be")) {
      return url.pathname.replace("/", "");
    }
    const fromParam = url.searchParams.get("v");
    if (fromParam) {
      return fromParam;
    }
  } catch {
    // fall through
  }
  return trimmed;
};

const maskId = (value: string | null) => {
  if (!value) {
    return "--";
  }
  if (value.length <= 10) {
    return value;
  }
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
};

export default function Home() {
  const {
    supabase,
    session,
    user,
    loading,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    signOut,
    upsertProfile,
  } = useSupabaseAuth();

  const [game, setGame] = useState<Game | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [winner, setWinner] = useState<Question | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [recentAnswers, setRecentAnswers] = useState<AnswerItem[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authError, setAuthError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  const [answerInput, setAnswerInput] = useState("");
  const [answerStatus, setAnswerStatus] = useState<string | null>(null);

  const [youtubeStatus, setYoutubeStatus] = useState<
    "unknown" | "connected" | "missing"
  >("unknown");
  const [youtubeMessage, setYoutubeMessage] = useState<string | null>(null);
  const [liveChatId, setLiveChatId] = useState("");
  const [videoInput, setVideoInput] = useState("");

  const [polling, setPolling] = useState(false);
  const [pollStatus, setPollStatus] = useState<{
    lastPollAt: string | null;
    processed: number;
    totalMessages: number;
    openQuestion: boolean;
    error: string | null;
  }>({
    lastPollAt: null,
    processed: 0,
    totalMessages: 0,
    openQuestion: false,
    error: null,
  });
  const pollRef = useRef<{
    active: boolean;
    timeoutId: number | null;
    pageToken: string | null;
  }>({ active: false, timeoutId: null, pageToken: null });

  const isHost = useMemo(
    () => Boolean(user?.id && game?.host_user_id === user?.id),
    [game?.host_user_id, user?.id]
  );

  const fetchGame = useCallback(async () => {
    if (user?.id) {
      const { data: ownedGame } = await supabase
        .from("games")
        .select(
          "id, name, host_user_id, live_chat_id, youtube_video_id, current_skill, difficulty_level"
        )
        .eq("is_active", true)
        .eq("host_user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (ownedGame) {
        setGame(ownedGame as Game);
        setLiveChatId(ownedGame.live_chat_id ?? "");
        setVideoInput(ownedGame.youtube_video_id ?? "");
        return;
      }
    }

    const { data } = await supabase
      .from("games")
      .select(
        "id, name, host_user_id, live_chat_id, youtube_video_id, current_skill, difficulty_level"
      )
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    setGame((data as Game) ?? null);
    setLiveChatId(data?.live_chat_id ?? "");
    setVideoInput(data?.youtube_video_id ?? "");
  }, [supabase, user?.id]);

  const refreshQuestion = useCallback(async () => {
    if (!game?.id) {
      return;
    }

    const { data } = await supabase
      .from("questions")
      .select(
        "id, text, answer, skill, level, status, issued_at, answered_at, answer_ms, winner_name, winner_source"
      )
      .eq("game_id", game.id)
      .eq("status", "open")
      .order("issued_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    setQuestion((data as Question) ?? null);
  }, [game?.id, supabase]);

  const refreshWinner = useCallback(async () => {
    if (!game?.id) {
      return;
    }

    const { data } = await supabase
      .from("questions")
      .select(
        "id, text, answer, skill, level, status, issued_at, answered_at, answer_ms, winner_name, winner_source"
      )
      .eq("game_id", game.id)
      .eq("status", "closed")
      .order("answered_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    setWinner((data as Question) ?? null);
  }, [game?.id, supabase]);

  const refreshLeaderboard = useCallback(async () => {
    if (!game?.id) {
      return;
    }

    const { data } = await supabase
      .from("leaderboard")
      .select("id, display_name, correct_count, source")
      .eq("game_id", game.id)
      .order("correct_count", { ascending: false })
      .order("last_correct_at", { ascending: false })
      .limit(10);

    setLeaderboard((data as LeaderboardEntry[]) ?? []);
  }, [game?.id, supabase]);

  const refreshRecentAnswers = useCallback(async () => {
    if (!game?.id) {
      return;
    }

    const { data } = await supabase
      .from("answers")
      .select("id, display_name, answer, source, created_at")
      .eq("game_id", game.id)
      .eq("correct", true)
      .order("created_at", { ascending: false })
      .limit(6);

    setRecentAnswers((data as AnswerItem[]) ?? []);
  }, [game?.id, supabase]);

  useEffect(() => {
    fetchGame();
  }, [fetchGame]);

  useEffect(() => {
    if (!user) {
      setDisplayName("");
      return;
    }

    const loadProfile = async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (data?.display_name) {
        setDisplayName(data.display_name);
      }
    };

    loadProfile();
  }, [supabase, user]);

  useEffect(() => {
    if (!user) {
      setYoutubeStatus("unknown");
      return;
    }

    const checkYoutube = async () => {
      const { data } = await supabase
        .from("youtube_tokens")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      setYoutubeStatus(data ? "connected" : "missing");
    };

    checkYoutube();
  }, [supabase, user]);

  useEffect(() => {
    if (!game?.id) {
      setQuestion(null);
      setWinner(null);
      setLeaderboard([]);
      setRecentAnswers([]);
      return;
    }

    refreshQuestion();
    refreshWinner();
    refreshLeaderboard();
    refreshRecentAnswers();

    const channel = supabase
      .channel(`game-${game.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "questions", filter: `game_id=eq.${game.id}` },
        () => {
          refreshQuestion();
          refreshWinner();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leaderboard", filter: `game_id=eq.${game.id}` },
        () => {
          refreshLeaderboard();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "answers", filter: `game_id=eq.${game.id}` },
        () => {
          refreshRecentAnswers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    game?.id,
    refreshLeaderboard,
    refreshQuestion,
    refreshRecentAnswers,
    refreshWinner,
    supabase,
  ]);

  useEffect(() => {
    if (!question?.issued_at) {
      setElapsedSeconds(0);
      return;
    }

    const issuedMs = new Date(question.issued_at).getTime();

    const updateElapsed = () => {
      const next = Math.max(0, Math.floor((Date.now() - issuedMs) / 1000));
      setElapsedSeconds(next);
    };

    updateElapsed();
    const intervalId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(intervalId);
  }, [question?.issued_at]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const status = params.get("yt");
    if (status) {
      setYoutubeMessage(
        status === "connected"
          ? "YouTube connected. Ready to sync live chat."
          : "YouTube connection failed. Try again."
      );
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const handleAuthSubmit = async () => {
    setAuthError(null);
    if (!email || !password) {
      setAuthError("Enter email and password.");
      return;
    }

    const response =
      authMode === "signin"
        ? await signInWithPassword(email, password)
        : await signUpWithPassword(email, password);

    if (response.error) {
      setAuthError(response.error.message);
    }
  };

  const handleGoogleAuth = async () => {
    setAuthError(null);
    const redirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
    const response = await signInWithGoogle(redirectTo);
    if (response.error) {
      setAuthError(response.error.message);
    }
  };

  const handleSaveDisplayName = async () => {
    setProfileMessage(null);
    if (!displayName.trim()) {
      setProfileMessage("Add a display name first.");
      return;
    }
    const { error } = await upsertProfile(displayName.trim());
    if (error) {
      setProfileMessage("Could not save name.");
      return;
    }
    setProfileMessage("Saved.");
  };

  const handleAnswerSubmit = async () => {
    setAnswerStatus(null);

    if (!session?.access_token) {
      setAnswerStatus("Sign in to answer.");
      return;
    }
    if (!game?.id || !question?.id) {
      setAnswerStatus("No active question yet.");
      return;
    }
    if (!answerInput.trim()) {
      setAnswerStatus("Enter an answer.");
      return;
    }

    const response = await fetch("/api/game/answer", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        gameId: game.id,
        questionId: question.id,
        answer: answerInput,
        source: "web",
        displayName: displayName.trim(),
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      setAnswerStatus(data?.error ?? "Answer failed.");
      return;
    }

    setAnswerInput("");
    if (data.duplicate) {
      setAnswerStatus("You already answered this question.");
      return;
    }

    if (data.correct) {
      setAnswerStatus(
        isHost
          ? "Correct! Click Next question to continue."
          : "Correct! Waiting for the host to open the next question."
      );
    } else {
      setAnswerStatus(`Not quite. Answer was ${data.expected}.`);
    }

    await Promise.all([
      refreshQuestion(),
      refreshWinner(),
      refreshLeaderboard(),
      refreshRecentAnswers(),
    ]);
  };

  const handleCreateGame = async () => {
    if (!session?.access_token) {
      return;
    }

    const response = await fetch("/api/game/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ name: "Main" }),
    });

    const data = await response.json();
    if (response.ok && data?.game) {
      setGame(data.game as Game);
      setLiveChatId("");
      setVideoInput("");
      pollRef.current.active = false;
      if (pollRef.current.timeoutId) {
        window.clearTimeout(pollRef.current.timeoutId);
      }
      pollRef.current.timeoutId = null;
      setPolling(false);
    }
  };

  const handleNextQuestion = async () => {
    if (!session?.access_token || !game?.id) {
      return;
    }

    const response = await fetch("/api/game/next-question", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ gameId: game.id }),
    });

    if (response.ok) {
      await Promise.all([
        refreshQuestion(),
        refreshWinner(),
        refreshLeaderboard(),
        refreshRecentAnswers(),
      ]);
    }
  };

  const handleConnectYoutube = async () => {
    setYoutubeMessage(null);
    if (!session?.access_token) {
      setYoutubeMessage("Sign in first.");
      return;
    }

    const response = await fetch("/api/youtube/auth", {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });

    const data = await response.json();
    if (!response.ok || !data?.url) {
      setYoutubeMessage("Could not start YouTube OAuth.");
      return;
    }

    window.location.href = data.url;
  };

  const handleFetchChatId = async () => {
    setYoutubeMessage(null);
    if (!session?.access_token || !game?.id) {
      setYoutubeMessage("Sign in as host first.");
      return;
    }
    const accessToken = session.access_token;
    if (!isHost) {
      setYoutubeMessage("Only the host can update the live chat id.");
      return;
    }

    const videoId = extractVideoId(videoInput);
    if (!videoId) {
      setYoutubeMessage("Paste a video URL or ID.");
      return;
    }

    const response = await fetch(`/api/youtube/live-chat-id?videoId=${videoId}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });

    const data = await response.json();
    if (!response.ok || !data?.liveChatId) {
      setYoutubeMessage(data?.error ?? "Could not fetch live chat id.");
      return;
    }

    const saveResponse = await fetch("/api/game/update", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        gameId: game.id,
        liveChatId: data.liveChatId,
        youtubeVideoId: videoId,
      }),
    });

    const saveData = await saveResponse.json();
    if (!saveResponse.ok || !saveData?.game) {
      setYoutubeMessage(saveData?.error ?? "Failed to save live chat id.");
      return;
    }

    setLiveChatId(saveData.game.live_chat_id ?? "");
    setGame(saveData.game as Game);
    setYoutubeMessage("Live chat id saved.");
  };

  const handleSaveChatId = async () => {
    if (!game?.id) {
      return;
    }
    if (!isHost) {
      setYoutubeMessage("Only the host can update the live chat id.");
      return;
    }
    if (!session?.access_token) {
      setYoutubeMessage("Sign in as host first.");
      return;
    }
    const accessToken = session.access_token;

    const response = await fetch("/api/game/update", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        gameId: game.id,
        liveChatId: liveChatId || null,
      }),
    });

    const data = await response.json();
    if (!response.ok || !data?.game) {
      setYoutubeMessage(data?.error ?? "Failed to save live chat id.");
      return;
    }

    setLiveChatId(data.game.live_chat_id ?? "");
    setGame(data.game as Game);
    setYoutubeMessage(
      data.game.live_chat_id ? "Live chat id saved." : "Live chat id cleared."
    );
  };

  useEffect(() => {
    if (!polling) {
      return;
    }

    pollRef.current.active = true;
    let timeoutId: number | null = null;

    const poll = async () => {
      if (!pollRef.current.active || !game?.id || !session?.access_token) {
        return;
      }

      const params = new URLSearchParams({ gameId: game.id });
      if (game.live_chat_id) {
        params.set("liveChatId", game.live_chat_id);
      }
      if (question?.id) {
        params.set("questionId", question.id);
      }
      if (pollRef.current.pageToken) {
        params.set("pageToken", pollRef.current.pageToken);
      }

      const response = await fetch(`/api/youtube/poll?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      if (response.ok) {
        const data = await response.json();
        pollRef.current.pageToken = data.nextPageToken ?? null;
        const wait = data.pollingIntervalMillis ?? 4000;
        setPollStatus({
          lastPollAt: new Date().toLocaleTimeString(),
          processed: data.processed ?? 0,
          totalMessages: data.totalMessages ?? 0,
          openQuestion: Boolean(data.openQuestionId),
          error: null,
        });
        if ((data.processed ?? 0) > 0) {
          await Promise.all([
            refreshQuestion(),
            refreshWinner(),
            refreshLeaderboard(),
            refreshRecentAnswers(),
          ]);
        }
        timeoutId = window.setTimeout(poll, wait);
      } else {
        let errorMessage = "Chat sync failed.";
        try {
          const data = await response.json();
          errorMessage = data?.detail || data?.error || errorMessage;
          if (data?.error === "Missing liveChatId") {
            errorMessage = "Missing live chat id. Fetch and save it first.";
          }
        } catch {
          // ignore
        }
        setPollStatus((prev) => ({
          ...prev,
          lastPollAt: new Date().toLocaleTimeString(),
          error: errorMessage,
        }));
        timeoutId = window.setTimeout(poll, 5000);
      }
    };

    poll();

    return () => {
      pollRef.current.active = false;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [
    polling,
    game,
    question,
    session,
    refreshLeaderboard,
    refreshQuestion,
    refreshRecentAnswers,
    refreshWinner,
  ]);

  const handleTogglePolling = () => {
    if (!polling) {
      if (!game?.live_chat_id) {
        setPollStatus((prev) => ({
          ...prev,
          error: "Missing live chat id. Fetch and save it first.",
        }));
        return;
      }
      if (!question?.id) {
        setPollStatus((prev) => ({
          ...prev,
          error: "No open question. Click Next question first.",
        }));
        return;
      }
      pollRef.current.pageToken = null;
      setPollStatus((prev) => ({ ...prev, error: null }));
      setPolling(true);
    } else {
      setPolling(false);
    }
  };

  useEffect(() => {
    const pollState = pollRef.current;
    return () => {
      pollState.active = false;
      if (pollState.timeoutId) {
        window.clearTimeout(pollState.timeoutId);
      }
    };
  }, []);

  useEffect(() => {
    setPollStatus((prev) => ({
      ...prev,
      openQuestion: Boolean(question?.id),
    }));
  }, [question]);

  const stageSkill = question?.skill ? question.skill.toUpperCase() : "--";
  const stageLevel = question?.level ? `Level ${question.level}` : "--";

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>LIBRA</div>
          <div>
            <h1 className={styles.brandTitle}>Live Math Arena</h1>
            <p className={styles.brandSubtitle}>
              Adaptive questions. Live chat answers. Instant leaderboard.
            </p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.statusPill}>
            <span className={styles.statusDot} />
            {game ? `Game: ${game.name}` : "No game"}
          </div>
          {user ? (
            <button type="button" className={styles.secondaryButton} onClick={signOut}>
              Sign out
            </button>
          ) : null}
        </div>
      </header>

      {youtubeMessage ? <div className={styles.banner}>{youtubeMessage}</div> : null}

      <main className={styles.main}>
        <section className={styles.stage}>
          <div className={styles.stageHeader}>
            <div>
              <p className={styles.stageTitle}>Current Question</p>
              <p className={styles.stageMeta}>Answer fast. Stay sharp.</p>
            </div>
            <div className={styles.stageBadges}>
              <span className={styles.metaPill}>{stageSkill}</span>
              <span className={styles.metaPill}>{stageLevel}</span>
              <span className={styles.metaPill}>Time {formatElapsed(elapsedSeconds)}</span>
            </div>
          </div>

          <div className={styles.questionCard}>
            <div className={styles.questionText}>
              {question?.text ?? "Waiting for the next prompt..."}
            </div>
            <div className={styles.questionHint}>
              {question ? "Reply in chat or submit below." : "Host will start the round."}
            </div>
          </div>

          <div className={styles.winnerRow}>
            <div className={styles.winnerCard}>
              <p className={styles.winnerTitle}>Last Winner</p>
              <p className={styles.winnerName}>
                {winner?.winner_name ?? "No winner yet"}
              </p>
              <p className={styles.winnerMeta}>
                {winner?.answer_ms
                  ? `Solved in ${(winner.answer_ms / 1000).toFixed(1)}s`
                  : "Waiting for a correct answer."}
              </p>
            </div>
            <div className={styles.answerCard}>
              <p className={styles.answerLabel}>Answer Reveal</p>
              <p className={styles.answerValue}>
                {winner ? winner.answer : "--"}
              </p>
              <p className={styles.answerMeta}>
                {winner?.winner_source ? `Source: ${winner.winner_source}` : ""}
              </p>
            </div>
          </div>
        </section>

        <aside className={styles.sidebar}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>Leaderboard</h2>
              <p className={styles.panelSub}>Top 10 correct answers</p>
            </div>
            <div className={styles.leaderboardList}>
              {leaderboard.length === 0 ? (
                <div className={styles.emptyState}>No scores yet.</div>
              ) : (
                leaderboard.map((entry, index) => (
                  <div key={entry.id} className={styles.leaderboardItem}>
                    <span className={styles.leaderboardRank}>#{index + 1}</span>
                    <span className={styles.leaderboardName}>{entry.display_name}</span>
                    <span className={styles.leaderboardScore}>{entry.correct_count}</span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>Recent Correct</h2>
              <p className={styles.panelSub}>Latest verified answers</p>
            </div>
            <div className={styles.recentList}>
              {recentAnswers.length === 0 ? (
                <div className={styles.emptyState}>No correct answers yet.</div>
              ) : (
                recentAnswers.map((entry) => (
                  <div key={entry.id} className={styles.recentItem}>
                    <span className={styles.recentName}>{entry.display_name}</span>
                    <span className={styles.recentAnswer}>{entry.answer}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </main>

      <section className={styles.controlsGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Player Console</h2>
            <p className={styles.panelSub}>Sign in to submit answers</p>
          </div>

          {!user ? (
            <div className={styles.authBox}>
              <div className={styles.authToggle}>
                <button
                  type="button"
                  className={authMode === "signin" ? styles.primaryButton : styles.ghostButton}
                  onClick={() => setAuthMode("signin")}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className={authMode === "signup" ? styles.primaryButton : styles.ghostButton}
                  onClick={() => setAuthMode("signup")}
                >
                  Create account
                </button>
              </div>
              <input
                className={styles.textInput}
                type="email"
                placeholder="Email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <input
                className={styles.textInput}
                type="password"
                placeholder="Password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button type="button" className={styles.primaryButton} onClick={handleAuthSubmit}>
                {authMode === "signin" ? "Sign in" : "Create account"}
              </button>
              <button type="button" className={styles.secondaryButton} onClick={handleGoogleAuth}>
                Continue with Google
              </button>
              {authError ? <p className={styles.errorText}>{authError}</p> : null}
            </div>
          ) : (
            <div className={styles.playerBox}>
              <div className={styles.fieldRow}>
                <label className={styles.fieldLabel}>Display name</label>
                <input
                  className={styles.textInput}
                  type="text"
                  placeholder="Your name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
                <button type="button" className={styles.secondaryButton} onClick={handleSaveDisplayName}>
                  Save name
                </button>
                {profileMessage ? <p className={styles.helperText}>{profileMessage}</p> : null}
              </div>

              <div className={styles.answerRow}>
                <input
                  className={styles.answerInput}
                  type="text"
                  inputMode="numeric"
                  placeholder="Type answer"
                  value={answerInput}
                  onChange={(event) => setAnswerInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleAnswerSubmit();
                    }
                  }}
                />
                <button type="button" className={styles.primaryButton} onClick={handleAnswerSubmit}>
                  Submit
                </button>
              </div>
              {answerStatus ? <p className={styles.helperText}>{answerStatus}</p> : null}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Host Console</h2>
            <p className={styles.panelSub}>Control rounds and YouTube sync</p>
          </div>

          {!game ? (
            <div className={styles.emptyState}>
              {loading ? "Loading game..." : "No game found."}
              {user ? (
                <button type="button" className={styles.primaryButton} onClick={handleCreateGame}>
                  Create game
                </button>
              ) : null}
            </div>
          ) : (
            <div className={styles.hostBox}>
              {!isHost ? (
                <p className={styles.helperText}>
                  You are viewing a game hosted by another account. Create a new game to take control.
                </p>
              ) : null}
              {user ? (
                <button type="button" className={styles.ghostButton} onClick={handleCreateGame}>
                  Create new game
                </button>
              ) : null}
              <div className={styles.hostRow}>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={handleNextQuestion}
                  disabled={!isHost}
                >
                  Next question
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleTogglePolling}
                  disabled={!isHost || youtubeStatus !== "connected"}
                >
                  {polling ? "Stop chat sync" : "Start chat sync"}
                </button>
              </div>
              <div className={styles.syncStatus}>
                <div className={styles.syncRow}>
                  <span className={styles.syncLabel}>Chat sync</span>
                  <span className={styles.syncValue}>
                    {polling ? "Running" : "Stopped"}
                  </span>
                </div>
                <div className={styles.syncRow}>
                  <span className={styles.syncLabel}>Live chat id</span>
                  <span className={styles.syncValue}>
                    {maskId(game?.live_chat_id ?? null)}
                  </span>
                </div>
                <div className={styles.syncRow}>
                  <span className={styles.syncLabel}>Last poll</span>
                  <span className={styles.syncValue}>
                    {pollStatus.lastPollAt ?? "--"}
                  </span>
                </div>
                <div className={styles.syncRow}>
                  <span className={styles.syncLabel}>Processed</span>
                  <span className={styles.syncValue}>
                    {pollStatus.processed}/{pollStatus.totalMessages}
                  </span>
                </div>
                <div className={styles.syncRow}>
                  <span className={styles.syncLabel}>Open question</span>
                  <span className={styles.syncValue}>
                    {pollStatus.openQuestion ? "Yes" : "No"}
                  </span>
                </div>
                {pollStatus.error ? (
                  <div className={styles.syncError}>{pollStatus.error}</div>
                ) : null}
              </div>

              <div className={styles.hostRow}>
                <button
                  type="button"
                  className={styles.ghostButton}
                  onClick={handleConnectYoutube}
                  disabled={!isHost}
                >
                  {youtubeStatus === "connected" ? "Reconnect YouTube" : "Connect YouTube"}
                </button>
                <span className={styles.helperText}>
                  {youtubeStatus === "connected" ? "Connected" : "Not connected"}
                </span>
              </div>

              <div className={styles.fieldRow}>
                <label className={styles.fieldLabel}>YouTube video URL</label>
                <input
                  className={styles.textInput}
                  type="text"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={videoInput}
                  onChange={(event) => setVideoInput(event.target.value)}
                />
                <button type="button" className={styles.secondaryButton} onClick={handleFetchChatId}>
                  Fetch live chat id
                </button>
              </div>

              <div className={styles.fieldRow}>
                <label className={styles.fieldLabel}>Live chat id</label>
                <input
                  className={styles.textInput}
                  type="text"
                  placeholder="Live chat id"
                  value={liveChatId}
                  onChange={(event) => setLiveChatId(event.target.value)}
                />
                <button type="button" className={styles.secondaryButton} onClick={handleSaveChatId}>
                  Save chat id
                </button>
              </div>
              {youtubeMessage ? <p className={styles.helperText}>{youtubeMessage}</p> : null}
            </div>
          )}
        </section>
      </section>
    </div>
  );
}
