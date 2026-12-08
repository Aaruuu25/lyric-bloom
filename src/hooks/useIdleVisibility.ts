import { useCallback, useEffect, useRef, useState } from 'react';

export function useIdleVisibility(isPlaying: boolean, forceVisible: boolean, timeoutMs = 3000): boolean {
  const [isVisible, setIsVisible] = useState(true);
  const timerRef = useRef<number | null>(null);

  const scheduleHide = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!isPlaying || forceVisible) {
      setIsVisible(true);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      setIsVisible(false);
    }, timeoutMs);
  }, [isPlaying, forceVisible, timeoutMs]);

  const wake = useCallback(() => {
    setIsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    scheduleHide();
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [scheduleHide]);

  useEffect(() => {
    const events: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'touchstart', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, wake, { passive: true }));
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, wake));
    };
  }, [wake]);

  return forceVisible || !isPlaying || isVisible;
}
