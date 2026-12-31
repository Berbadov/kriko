import { useEffect, useMemo, useRef } from 'react';
import { orbBins, ORB_STILL_T, type AgentOrbState } from '@engine/orb';

import { Icon } from './Icon';

const DOT_BIN_COLOR = [0.32, 0.55, 0.85, 1] as const;

export function AgentOrb({
  state = 'thinking',
  size = 22,
  running = true,
  className = '',
}: {
  state?: AgentOrbState;
  size?: number;
  running?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    const host = canvas.closest('.app') ?? document.documentElement;
    const resolveInk = () => {
      const styles = getComputedStyle(host);
      const isError = state === 'error';
      const base = (isError ? styles.getPropertyValue('--attention-ink') : styles.getPropertyValue('--brand')).trim() || '#1F3A63';
      const accent = (isError ? styles.getPropertyValue('--attention') : styles.getPropertyValue('--link')).trim() || '#2B5B84';
      return { base, accent };
    };
    let ink = resolveInk();
    const themeObserver = new MutationObserver(() => { ink = resolveInk(); });
    themeObserver.observe(host, { attributes: true, attributeFilter: ['data-theme', 'data-transparency'] });

    const draw = (t: number) => {
      const { base, accent } = ink;
      const bins = orbBins(state, t, size, state === 'listening' ? 0.5 : 0);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, size, size);
      const radius = Math.max(0.7, size * 0.036);
      bins.forEach((points, binIndex) => {
        if (!points.length) return;
        context.fillStyle = binIndex === 3 ? accent : base;
        context.globalAlpha = DOT_BIN_COLOR[binIndex];
        context.beginPath();
        for (const point of points) {
          context.moveTo(point.x + radius, point.y);
          context.arc(point.x, point.y, radius * (binIndex === 3 ? 1.2 : 1), 0, Math.PI * 2);
        }
        context.fill();
      });
      context.globalAlpha = 1;
    };

    if (!running || reduced) {
      draw(ORB_STILL_T);
      return () => themeObserver.disconnect();
    }

    let raf = 0;
    const start = performance.now();
    const frame = (now: number) => {
      if (document.visibilityState !== 'hidden') {
        draw((now - start) / 1000);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      themeObserver.disconnect();
    };
  }, [size, state, running, reduced]);

  if (!running && state !== 'error') {
    return (
      <span className={`orb-done ${className}`} style={{ width: size, height: size }} aria-hidden="true">
        <Icon name="check" size={Math.max(13, size - 4)} />
      </span>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={`agent-orb ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}
