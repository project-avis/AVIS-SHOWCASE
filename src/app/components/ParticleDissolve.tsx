import { useEffect, useRef } from 'react';

export type PageSnapshot = {
  canvas: HTMLCanvasElement;
  rect: { x: number; y: number; width: number; height: number };
  rgbEdges?: Array<{ x: number; y: number; width: number; height: number; borderWidth: number }>;
  excludedRects?: Array<{ x: number; y: number; width: number; height: number }>;
};

type Particle = { x: number; y: number; vx: number; vy: number; seed: number; life: number; size: number; color: string };

export function ParticleDissolve({ snapshot, duration = 1050, onComplete }: { snapshot: PageSnapshot; duration?: number; onComplete: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete();
      return;
    }

    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const source = snapshot.canvas.getContext('2d', { willReadFrequently: true });
    if (!source) return;
    const pixels = source.getImageData(0, 0, snapshot.canvas.width, snapshot.canvas.height);
    const sourceScale = snapshot.canvas.width / snapshot.rect.width;
    const step = Math.max(3, Math.ceil(Math.sqrt((snapshot.canvas.width * snapshot.canvas.height) / 18000)));
    const particles: Particle[] = [];
    const addParticle = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= snapshot.canvas.width || y >= snapshot.canvas.height) return;
      if ((snapshot.excludedRects ?? []).some((rect) => {
        const cssX = x / sourceScale;
        const cssY = y / sourceScale;
        return cssX >= rect.x && cssX < rect.x + rect.width && cssY >= rect.y && cssY < rect.y + rect.height;
      })) return;
      const offset = (y * snapshot.canvas.width + x) * 4;
      const alpha = pixels.data[offset + 3];
      if (alpha < 40) return;
      if (Math.max(pixels.data[offset], pixels.data[offset + 1], pixels.data[offset + 2]) < 24) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = 35 + Math.random() * 125;
      particles.push({
        x: snapshot.rect.x + x / sourceScale,
        y: snapshot.rect.y + y / sourceScale,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        seed: Math.random() * 10,
        life: 0.68 + Math.random() * 0.32,
        size: step / sourceScale,
        color: `rgba(${pixels.data[offset]}, ${pixels.data[offset + 1]}, ${pixels.data[offset + 2]}, ${alpha / 255})`,
      });
    };

    for (let y = 0; y < snapshot.canvas.height; y += step) {
      for (let x = 0; x < snapshot.canvas.width; x += step) {
        addParticle(x, y);
      }
    }

    // The RGB stroke is thinner than the general particle grid, so sample its edges directly.
    for (const edge of snapshot.rgbEdges ?? []) {
      const left = Math.max(0, Math.floor(edge.x * sourceScale));
      const top = Math.max(0, Math.floor(edge.y * sourceScale));
      const right = Math.min(snapshot.canvas.width - 1, Math.ceil((edge.x + edge.width) * sourceScale) - 1);
      const bottom = Math.min(snapshot.canvas.height - 1, Math.ceil((edge.y + edge.height) * sourceScale) - 1);
      const stroke = Math.max(1, Math.round(edge.borderWidth * sourceScale / 2));
      const stride = Math.max(1, Math.floor(step / 2));
      for (let x = left + stroke; x < right - stroke; x += stride) {
        for (let offset = 0; offset < stroke; offset += 1) {
          addParticle(x, top + offset);
          addParticle(x, bottom - offset);
        }
      }
      for (let y = top + stroke; y < bottom - stroke; y += stride) {
        for (let offset = 0; offset < stroke; offset += 1) {
          addParticle(left + offset, y);
          addParticle(right - offset, y);
        }
      }
    }

    let elapsed = 0;
    let previousAt = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      elapsed += now - previousAt;
      const delta = Math.min((now - previousAt) / 1000, 0.04);
      previousAt = now;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const progress = Math.min(elapsed / duration, 1);

      for (const particle of particles) {
        const gust = Math.sin(particle.y * 0.014 + elapsed * 0.003 + particle.seed) * 3.8;
        const crosswind = Math.cos(particle.x * 0.009 - elapsed * 0.002 + particle.seed) * 2.1;
        particle.vx += gust * delta * 60;
        particle.vy += crosswind * delta * 60;
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        const alpha = Math.max(0, 1 - progress / particle.life);
        if (alpha === 0) continue;
        context.globalAlpha = alpha;
        context.fillStyle = particle.color;
        context.fillRect(particle.x, particle.y, particle.size, particle.size);
      }
      context.globalAlpha = 1;
      if (progress < 1) frame = requestAnimationFrame(draw);
      else onComplete();
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [duration, snapshot, onComplete]);

  return <canvas ref={canvasRef} className="particle-dissolve" aria-hidden="true" />;
}
