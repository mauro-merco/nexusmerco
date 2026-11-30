'use client';

import { useRef, useState } from 'react';
import { Loader2, PackageCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function MaterialProvidedButton({ onProvide, disabled = false }: { onProvide: () => Promise<void>; disabled?: boolean }) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <div className="mt-3 space-y-2">
    <Button type="button" size="sm" variant="outline" title="MATERIAL BRINDADO" aria-busy={pending} className="h-auto min-h-9 max-w-full rounded-full border-tint-teal-foreground/25 bg-tint-teal px-4 py-2 text-xs font-semibold tracking-wide text-tint-teal-foreground shadow-sm transition-[transform,box-shadow,background-color,border-color] duration-150 hover:-translate-y-0.5 hover:border-tint-teal-foreground/45 hover:bg-tint-teal hover:text-tint-teal-foreground hover:shadow-md focus-visible:border-tint-teal-foreground focus-visible:ring-2 focus-visible:ring-tint-teal-foreground/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:translate-y-0 disabled:shadow-none motion-reduce:transform-none motion-reduce:transition-none" disabled={disabled || pending} onClick={async event => {
      event.stopPropagation();
      if (busy.current) return;
      busy.current = true; setPending(true); setError('');
      try { await onProvide(); window.dispatchEvent(new Event('calendar-comments-changed')); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar el material brindado'); }
      finally { busy.current = false; setPending(false); }
    }}>{pending ? <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" /> : <PackageCheck aria-hidden="true" className="h-4 w-4 shrink-0" />}<span className="whitespace-normal">{pending ? 'Guardando material...' : 'MATERIAL BRINDADO'}</span></Button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
