'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth-store';
import { ContentSkeleton } from '@/components/content-skeleton';
import { NoAccess } from '@/components/no-access';

export function CalendarRouteAccess({ clientId, children }: { clientId: string; children: React.ReactNode }) {
  const router = useRouter();
  const [result, setResult] = useState<{ internal?: boolean; error?: string } | null>(null);
  useEffect(() => {
    let active = true;
    async function resolve() {
      try {
        const { data } = await getSupabase().auth.getSession();
        const token = data.session?.access_token || useAuthStore.getState().token;
        const params = new URLSearchParams(window.location.search);
        params.set('client_id', clientId);
        const response = await fetch(`/api/calendar-links/resolve?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        const json = await response.json();
        if (!active) return;
        if (!response.ok) { setResult({ error: json.error || 'No se pudo abrir el calendario.' }); return; }
        if (json.href?.startsWith('/c/')) { router.replace(json.href); return; }
        setResult({ internal: json.internal === true });
      } catch {
        if (active) setResult({ error: 'No se pudo abrir el calendario. Volve a intentarlo.' });
      }
    }
    void resolve();
    return () => { active = false; };
  }, [clientId, router]);
  if (!result) return <ContentSkeleton variant="calendar" />;
  if (!result.internal) return <NoAccess message={result.error || 'No tenes acceso a este calendario.'} />;
  return children;
}
