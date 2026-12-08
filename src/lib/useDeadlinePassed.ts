import { useEffect, useState } from 'react';

/** True once an Opus task deadline has passed; re-checked every 30 s. */
export function useDeadlinePassed(deadline: string | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [deadline]);
  return !!deadline && now > Date.parse(deadline);
}
