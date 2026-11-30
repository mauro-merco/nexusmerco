import { Skeleton } from '@/components/ui/skeleton';

export function ClientPortalSkeleton({ overview = true }: { overview?: boolean }) {
  return <div role="status" className="space-y-6">
    <span className="sr-only">Cargando los módulos del portal</span>
    <div aria-hidden="true" className="space-y-6">
      {overview && <>
        <div className="space-y-5 rounded-[2rem] border bg-card p-6 md:p-10"><Skeleton className="h-3 w-56 max-w-full" /><Skeleton className="h-12 w-96 max-w-full" /><Skeleton className="h-4 w-80 max-w-full" /><Skeleton className="mt-8 h-11 w-64 max-w-full rounded-full" /></div>
        {['border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30', 'border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/30', 'border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30'].map(color => <div key={color} className={`space-y-4 rounded-[1.6rem] border p-6 md:p-8 ${color}`}><Skeleton className="h-6 w-96 max-w-full bg-current/10" /><Skeleton className="h-4 w-64 max-w-full bg-current/10" /><Skeleton className="h-14 w-72 max-w-full rounded-2xl bg-current/10" /></div>)}
        <Skeleton className="h-7 w-48" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="space-y-4 rounded-[1.6rem] border bg-card p-5"><Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-10 w-36 rounded-full" /></div>)}</div>
        <div className="flex flex-wrap gap-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-36 rounded-full" />)}</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="space-y-4 rounded-[1.6rem] border bg-card p-5"><Skeleton className="h-7 w-36 rounded-full" /><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-28" /><Skeleton className="mt-5 h-8 w-full" /></div>)}</div>
      </>}
      <div className="space-y-4 rounded-[1.6rem] border bg-card p-5"><Skeleton className="h-6 w-32" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-20 w-full rounded-2xl" /></div>
    </div>
  </div>;
}

export function PublicClientShell() {
  return <div className="min-h-dvh space-y-8 bg-background px-4 py-4 md:px-8" role="status"><span className="sr-only">Cargando el espacio compartido</span><div aria-hidden="true" className="space-y-10"><div className="flex items-center justify-between"><Skeleton className="h-6 w-28" /><Skeleton className="h-10 w-24 rounded-full" /></div><div className="flex items-center gap-3"><Skeleton className="h-12 w-12 shrink-0 rounded-2xl" /><div className="w-full space-y-3"><Skeleton className="h-9 w-96 max-w-full" /><Skeleton className="h-4 w-48 max-w-full" /></div></div></div></div>;
}
