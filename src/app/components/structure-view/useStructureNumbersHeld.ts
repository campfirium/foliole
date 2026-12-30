import { useEffect, useState } from 'react';

const HOLD_DELAY = 300;

/** True while Option (Alt) is held on its own; pressing it as part of a shortcut or a character shows nothing. */
export function useStructureNumbersHeld() {
  const [isHeld, setIsHeld] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      setIsHeld(false);
    };
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Alt' && event.repeat) return;
      release();
      if (event.key !== 'Alt' || event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return;
      timer = setTimeout(() => setIsHeld(true), HOLD_DELAY);
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', release, true);
    window.addEventListener('blur', release);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', release, true);
      window.removeEventListener('blur', release);
    };
  }, []);
  return isHeld;
}
