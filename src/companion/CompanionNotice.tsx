import { useEffect, useState } from 'react';

const NOTICE_DURATION_MS = 3000;

/** A short message near the bottom of the page that goes away on its own. */
export function useCompanionNotice() {
  const [notice, setNotice] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  return {
    show: (message: string) => setNotice({ message }),
    element: notice ? <div className="pointer-events-none fixed inset-x-0 bottom-24 z-floating flex justify-center px-4" role="status">
      <p className="max-w-full rounded-full bg-companion-subtle px-4 py-2 text-sm text-foreground shadow-popover">{notice.message}</p>
    </div> : null
  };
}
