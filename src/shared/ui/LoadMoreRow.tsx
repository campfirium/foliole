import { useEffect, useRef } from 'react';

/**
 * The last row of a list drawn only where it is seen: it is drawn once the end comes near, and asks for the next page
 * then. Key it by the list length, so it asks again if it is still near after the page lands.
 */
export function LoadMoreRow({ onVisible }: { onVisible: () => void }) {
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;
  useEffect(() => {
    onVisibleRef.current();
  }, []);
  return <div aria-hidden="true" className="h-px w-full" data-testid="load-more-row" />;
}
