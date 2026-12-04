'use client';

import { useState } from 'react';

export function ReviewGuestAvatar({ seed }: { seed: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span aria-label="Avatar de invitado" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fuchsia-200 text-violet-800">:)</span> : <img src={`https://api.dicebear.com/9.x/fun-emoji/svg?seed=${encodeURIComponent(seed)}`} alt="Avatar de invitado" referrerPolicy="no-referrer" className="size-7 shrink-0 rounded-full bg-amber-100" onError={() => setFailed(true)} />;
}
