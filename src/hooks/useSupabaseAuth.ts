import { useEffect, useMemo, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";

export const useSupabaseAuth = () => {
  const supabase = useMemo(() => getBrowserSupabaseClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (active) {
        setSession(data.session ?? null);
        setLoading(false);
      }
    };

    loadSession();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (active) {
          setSession(nextSession);
          setLoading(false);
        }
      }
    );

    return () => {
      active = false;
      listener?.subscription.unsubscribe();
    };
  }, [supabase]);

  const user: User | null = session?.user ?? null;

  const signInWithPassword = (email: string, password: string) =>
    supabase.auth.signInWithPassword({ email, password });

  const signUpWithPassword = (email: string, password: string) =>
    supabase.auth.signUp({ email, password });

  const signInWithGoogle = (redirectTo?: string) =>
    supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        scopes: "openid email profile",
      },
    });

  const signOut = () => supabase.auth.signOut();

  const upsertProfile = async (displayName: string) => {
    if (!user) {
      return { data: null, error: new Error("Not signed in") } as const;
    }

    return supabase
      .from("profiles")
      .upsert({ user_id: user.id, display_name: displayName })
      .select("display_name")
      .single();
  };

  return {
    supabase,
    session,
    user,
    loading,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    signOut,
    upsertProfile,
  };
};
