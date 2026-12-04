"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { guestUser, isGuestSession } from "@/lib/guest/session";

let knownUser: User | null = null;
let knownReady = false;

function rememberUser(next: User | null) {
  knownUser = next;
  knownReady = true;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    if (!knownReady) return;
    setUser(knownUser);
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;

    if (isGuestSession()) {
      const guest = guestUser();
      rememberUser(guest);
      setUser(guest);
      setLoading(false);
      return () => {
        mounted = false;
      };
    }
    
    // Get initial session first (fastest method)
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!mounted) return;
      
      if (session?.user) {
        rememberUser(session.user);
        setUser(session.user);
        setLoading(false);
        
        // Then try to refresh user metadata in background
        supabase.auth.getUser().then(({ data: { user: fullUser } }) => {
          if (!mounted) return;
          if (fullUser) {
            rememberUser(fullUser);
            setUser(fullUser);
          }
        }).catch(() => {
          // Ignore errors in background refresh
        });
      } else {
        rememberUser(null);
        setUser(null);
        setLoading(false);
      }
    }).catch((error) => {
      console.error("Error getting session:", error);
      if (!mounted) return;
      rememberUser(null);
      setUser(null);
      setLoading(false);
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      
      if (session?.user) {
        rememberUser(session.user);
        setUser(session.user);
        
        // Try to refresh user metadata in background
        supabase.auth.getUser().then(({ data: { user: fullUser } }) => {
          if (!mounted) return;
          if (fullUser) {
            rememberUser(fullUser);
            setUser(fullUser);
          }
        }).catch(() => {
          // Ignore errors in background refresh
        });
      } else {
        rememberUser(null);
        setUser(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return { user, loading };
}

