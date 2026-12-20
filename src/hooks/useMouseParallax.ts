import { useEffect, useRef } from 'react';

export interface PointerState {
  /** Normalized target pointer X (-1 left .. +1 right) */
  targetX: number;
  /** Normalized target pointer Y (-1 top .. +1 bottom) */
  targetY: number;
  /** Smoothed pointer X */
  currentX: number;
  /** Smoothed pointer Y */
  currentY: number;
  /** Cumulative movement distance since last read (detects active circling) */
  moveDelta: number;
  /** 0 = idle (auto animation owns motion), 1 = active user interaction */
  activeWeight: number;
  /** Timestamp of most recent user pointer activity (ms) */
  lastMoveTime: number;
  /** True when pointer is hovering over the card */
  isHoveringCard: boolean;
  /** True when pointer/touch is down */
  isDragging: boolean;
}

/**
 * Tracks mouse and touch movement across the full viewport without React re-renders.
 * Smoothly returns control to the idle orbital animation after inactivity.
 */
export function useMouseParallax() {
  const stateRef = useRef<PointerState>({
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    moveDelta: 0,
    activeWeight: 0,
    lastMoveTime: 0,
    isHoveringCard: false,
    isDragging: false,
  });

  useEffect(() => {
    const updateFromClient = (clientX: number, clientY: number) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      // Slightly amplify responsiveness inside the central 80% so circling around
      // the card reaches full dramatic 3D tilt effortlessly without hitting screen borders
      const rawX = (clientX / w) * 2 - 1;
      const rawY = (clientY / h) * 2 - 1;
      const nx = Math.max(-1, Math.min(1, rawX * 1.25));
      const ny = Math.max(-1, Math.min(1, rawY * 1.25));
      const s = stateRef.current;
      s.moveDelta += Math.hypot(nx - s.targetX, ny - s.targetY);
      s.targetX = nx;
      s.targetY = ny;
      s.lastMoveTime = performance.now();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && !stateRef.current.isDragging) return;
      updateFromClient(e.clientX, e.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      stateRef.current.isDragging = true;
      updateFromClient(e.clientX, e.clientY);
    };

    const onPointerUp = () => {
      stateRef.current.isDragging = false;
    };

    const onPointerLeave = () => {
      stateRef.current.isDragging = false;
      stateRef.current.isHoveringCard = false;
      stateRef.current.lastMoveTime = 0;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return stateRef;
}
