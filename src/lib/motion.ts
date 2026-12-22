import { useEffect, useState } from 'react';

/** True when the user asked the OS for reduced motion, or when motion can't be detected (tests, SSR). */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Smooth for long jumps, instant when the user prefers reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

export type PresenceState = 'open' | 'closed';

/**
 * Keeps an element mounted long enough to play its exit, and flips `state` a frame after
 * mounting so CSS transitions (not keyframes) run the entrance and stay interruptible.
 * Without motion support (or with reduced motion and no exit) it mounts and unmounts instantly.
 */
export function usePresence(open: boolean, exitMs: number): { mounted: boolean; state: PresenceState } {
  const animate = !prefersReducedMotion();
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<PresenceState>(open && !animate ? 'open' : 'closed');

  useEffect(() => {
    if (open) {
      setMounted(true);
      if (!animate) {
        setState('open');
        return;
      }
      // Two frames: the first paints the closed state, the second starts the transition.
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setState('open'));
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    setState('closed');
    if (!animate) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [open, animate, exitMs]);

  return { mounted: mounted || open, state };
}

/**
 * For enter-on-mount / exit-on-close components (dialogs, sheets): stays mounted for `exitMs`
 * after `open` turns false so the exit can play, reporting `closing` meanwhile.
 * Unmounts immediately when motion is reduced or unavailable.
 */
export function useExitDelay(open: boolean, exitMs: number): { mounted: boolean; closing: boolean } {
  const animate = !prefersReducedMotion();
  const [lingering, setLingering] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open && animate) setLingering(true);
  }

  useEffect(() => {
    if (!lingering) return;
    const timer = window.setTimeout(() => setLingering(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [lingering, exitMs]);

  useEffect(() => {
    if (open) setLingering(false);
  }, [open]);

  return { mounted: open || lingering, closing: !open && lingering };
}
