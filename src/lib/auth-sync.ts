'use client';

import { getSupabase } from '@/lib/supabase';
import { isSigningIn, useAuthStore } from '@/store/auth-store';

let started = false;

export function initAuthSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const supabase = getSupabase();

  supabase.auth.onAuthStateChange((_event, session) => {
    if (isSigningIn()) return;
    // Clear old permissions synchronously. Passing the supplied session avoids
    // awaiting SDK auth methods inside its auth-state callback (SDK lock).
    const state = useAuthStore.getState();
    if (session && state.token === session.access_token && (state.user?.id === session.user.id || state.isLoading || state.pendingUserId === session.user.id)) return;
    void state.restoreSession(session);
  });

  const sync = async () => {
    const state = useAuthStore.getState();
    if (state.isLoading || isSigningIn()) return;
    const { data } = await supabase.auth.getSession();
    if (useAuthStore.getState() !== state) return;
    if (data.session && state.user?.id === data.session.user.id && state.token === data.session.access_token) return;
    if (!data.session && !state.token && !state.user) return;
    await state.restoreSession(data.session);
  };
  setInterval(() => { void sync(); }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync();
  });
}
