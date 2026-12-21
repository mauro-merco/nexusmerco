'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Session } from '@supabase/supabase-js';
import type { User } from '@/lib/types';
import { getSupabase } from '@/lib/supabase';

let revision = 0;
let loginAttempt = 0;
let signingIn = false;

export function isSigningIn() { return signingIn; }

interface AuthState {
  user: User | null;
  token: string;
  isLoading: boolean;
  hydrated: boolean;
  pending2FA: boolean;
  pendingUserId: string | null;
  manualLogout: boolean;
  profileError: string | null;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; needs2FA?: boolean }>;
  verify2FA: (code: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  restoreSession: (session?: Session | null) => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: '',
      isLoading: true,
      hydrated: false,
      pending2FA: false,
      pendingUserId: null,
      manualLogout: false,
      profileError: null,

      login: async (email, password) => {
        const attempt = ++loginAttempt;
        signingIn = true;
        ++revision;
        set({ user: null, token: '', profileError: null, pending2FA: false, pendingUserId: null, isLoading: true });
        try {
          const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
          if (attempt !== loginAttempt) return { success: false, error: 'La sesión cambió. Intentá nuevamente.' };
          if (error || !data.session) {
            set({ isLoading: false });
            return { success: false, error: error?.message || 'No se pudo autenticar el usuario' };
          }
          const userEmail = data.session.user.email?.toLowerCase() || '';
          if (!userEmail.endsWith('@mercodigital.com') && !userEmail.endsWith('@mercouser.com')) {
            await get().logout();
            return { success: false, error: 'Acceso denegado. Solo usuarios autorizados de Merco pueden iniciar sesión.' };
          }
          await get().restoreSession(data.session);
          const state = get();
          if (attempt !== loginAttempt || state.token !== data.session.access_token) {
            return { success: false, error: 'La sesión cambió. Intentá nuevamente.' };
          }
          if (state.pending2FA) return { success: true, needs2FA: true };
          return state.user?.id === data.session.user.id
            ? { success: true }
            : { success: false, error: state.profileError || 'No se pudo verificar el perfil. Intentá iniciar sesión nuevamente.' };
        } catch {
          if (attempt === loginAttempt) set({ isLoading: false });
          return { success: false, error: 'Error al conectar con el servidor' };
        } finally {
          if (attempt === loginAttempt) signingIn = false;
        }
      },

      verify2FA: async (code) => {
        const { pendingUserId, token } = get();
        if (!pendingUserId || !token) return { success: false, error: 'No hay sesión pendiente' };
        const request = revision;
        set({ isLoading: true });
        try {
          const res = await fetch('/api/auth/2fa/challenge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ userId: pendingUserId, code }),
          });
          const json = await res.json();
          if (request !== revision) return { success: false, error: 'La sesión cambió. Intentá nuevamente.' };
          if (!res.ok) throw new Error(json.error || 'Código inválido');
          await get().restoreSession();
          return get().user?.id === pendingUserId && !get().pending2FA
            ? { success: true }
            : { success: false, error: 'No se pudo verificar el perfil. Intentá nuevamente.' };
        } catch (err) {
          if (request === revision) set({ isLoading: false });
          return { success: false, error: err instanceof Error ? err.message : 'Error' };
        }
      },

      logout: async () => {
        signingIn = false;
        ++loginAttempt;
        const request = ++revision;
        set({ user: null, token: '', pending2FA: false, pendingUserId: null, isLoading: false, manualLogout: true });
        try {
          // Local scope must not revoke the same account on another origin/device.
          await getSupabase().auth.signOut({ scope: 'local' });
        } finally {
          if (request === revision) set({ manualLogout: false });
        }
      },

      restoreSession: async (providedSession) => {
        // Login owns reconciliation until its profile request finishes.
        if (signingIn && providedSession === undefined) return;
        const request = ++revision;
        // Persisted permissions are never trusted while reconciling the SDK session.
        set({ user: null, token: providedSession?.access_token || '', profileError: null, pending2FA: false, pendingUserId: null, isLoading: true, manualLogout: false });
        try {
          const session = providedSession === undefined
            ? (await getSupabase().auth.getSession()).data.session
            : providedSession;
          if (request !== revision) return;
          if (!session) {
            set({ user: null, token: '', isLoading: false });
            return;
          }
          const token = session.access_token;
          set({ token });
          // Leave the SDK auth callback before starting profile reconciliation.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (request !== revision) return;
          const res = await fetch('/api/auth/profile', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
          const json = await res.json();
          if (request !== revision) return;
          if (res.status === 401 && /dos pasos/i.test(json?.error || '')) {
            // Keep the SDK session for the public portal; dashboard access still
            // requires a successful challenge followed by a verified profile.
            set({ pending2FA: true, pendingUserId: session.user.id, isLoading: false });
            return;
          }
          const profile = json.data;
          if (!res.ok || !profile || profile.id !== session.user.id
            || !['admin', 'operador', 'client'].includes(profile.role)) {
            set({ user: null, isLoading: false, profileError: !res.ok ? json.error || `No se pudo cargar el perfil (${res.status}).` : 'El perfil recibido no corresponde a la cuenta autenticada o no tiene un rol válido.' });
            return;
          }
          set({
            user: {
              id: profile.id,
              email: profile.email,
              full_name: profile.full_name || profile.email,
              avatar_url: profile.avatar_url || '',
              role: profile.role,
              visible_modules: profile.visible_modules || [],
              allowed_client_ids: profile.allowed_client_ids ?? null,
              client_id: profile.client_id ?? null,
              totp_enabled: !!profile.totp_enabled,
              bio: profile.bio || '',
              headline: profile.headline || '',
              is_public: profile.is_public !== false,
            },
            isLoading: false,
          });
        } catch {
          if (request === revision) set({ user: null, isLoading: false, profileError: 'No se pudo conectar con el servicio de perfil. Intentá nuevamente.' });
        }
      },
    }),
    {
      name: 'nexus-auth',
      // Ignore legacy persisted identities without deleting unrelated application data.
      partialize: () => ({}),
      merge: (_persisted, current) => current,
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.hydrated = true;
          void import('@/lib/auth-sync').then(({ initAuthSync }) => initAuthSync());
          void state.restoreSession();
        }
      },
    }
  )
);
