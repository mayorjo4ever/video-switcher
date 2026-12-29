import { useEffect, useRef } from 'react';
import { useAppearance } from '../lib/appearance';
import type { AudioEngine } from '../lib/audioEngine';

interface WaveformMeterProps {
  engine: AudioEngine | null;
  width?: number;
  height?: number;
}

export function WaveformMeter({ engine, width = 96, height = 32 }: WaveformMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const appearance = useAppearance((s) => s.appearance);

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    const idleColor = styles.getPropertyValue('--border-strong');
    const liveColor = styles.getPropertyValue('--accent');
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const draw = () => {
      const data = engine?.getWaveformData();
      ctx.clearRect(0, 0, width, height);

      if (!data) {
        // Flat line when there's no active audio source, so the row still
        // reads as "audio slot" rather than blank space.
        ctx.strokeStyle = idleColor;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        rafRef.current = requestAnimationFrame(draw);
        return;
      }

      ctx.strokeStyle = liveColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const step = data.length / width;
      for (let x = 0; x < width; x++) {
        const sample = data[Math.floor(x * step)];
        const y = (sample / 255) * height;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [engine, width, height, appearance]);

  return <canvas ref={canvasRef} width={width} height={height} className="waveform-meter" />;
}
