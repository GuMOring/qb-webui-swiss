import { useEffect, useRef, useState } from 'react';
import type { ResolvedTheme, ThemePreference, ViewportMode } from '../types/qbt';

function resolveViewport(width: number): ViewportMode {
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

export function useViewportMode(): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(() => resolveViewport(window.innerWidth));

  useEffect(() => {
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const mqTablet = window.matchMedia('(min-width: 768px) and (max-width: 1023px)');

    const update = () => setMode(resolveViewport(window.innerWidth));
    mqMobile.addEventListener('change', update);
    mqTablet.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      mqMobile.removeEventListener('change', update);
      mqTablet.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return mode;
}

export function useResolvedTheme(pref: ThemePreference): ResolvedTheme {
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq?.removeEventListener('change', onChange);
  }, []);

  const resolved: ResolvedTheme = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.style.colorScheme = resolved;
    try {
      localStorage.setItem('qb-swiss-theme', pref);
    } catch {
      // ignore storage errors in private/sandboxed environments
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#101010' : '#ffffff');
  }, [pref, resolved]);

  return resolved;
}

/**
 * Visibility-aware polling hook: slows polling interval when tab is hidden
 * and triggers an immediate tick on resume.
 */
export function useVisibilityPolling(
  callback: () => void,
  activeIntervalMs = 2000,
  hiddenIntervalMs = 15000,
  enabled = true,
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;

    const schedule = (isVis: boolean) => {
      window.clearInterval(timer);
      timer = window.setInterval(() => callbackRef.current(), isVis ? activeIntervalMs : hiddenIntervalMs);
    };

    const onVisibility = () => {
      const isVis = document.visibilityState !== 'hidden';
      if (isVis) callbackRef.current();
      schedule(isVis);
    };

    schedule(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeIntervalMs, hiddenIntervalMs, enabled]);
}
