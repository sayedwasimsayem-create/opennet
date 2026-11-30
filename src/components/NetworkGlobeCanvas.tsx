import React, { useEffect, useRef } from 'react';

interface NetworkNode {
  id: string;
  label: string;
  lat: number;
  lon: number;
  status: 'nominal' | 'alert';
}

const TOPOLOGY_NODES: NetworkNode[] = [
  { id: 'dhaka', label: 'Dhaka', lat: 23.81, lon: 90.41, status: 'nominal' },
  { id: 'frankfurt', label: 'Frankfurt', lat: 50.11, lon: 8.68, status: 'nominal' },
  { id: 'tokyo', label: 'Tokyo', lat: 35.67, lon: 139.65, status: 'nominal' },
  { id: 'virginia', label: 'Virginia', lat: 38.9, lon: -77.03, status: 'nominal' },
  { id: 'singapore', label: 'Singapore', lat: -8.2, lon: 105.8, status: 'nominal' },
  { id: 'saopaulo', label: 'Sao Paulo', lat: -23.55, lon: -46.63, status: 'alert' },
  { id: 'sydney', label: 'Sydney', lat: -33.86, lon: 151.2, status: 'nominal' },
];

interface NetworkGlobeCanvasProps {
  height?: number;
  alertActive?: boolean;
  caption?: string;
}

export const NetworkGlobeCanvas: React.FC<NetworkGlobeCanvasProps> = ({
  height = 240,
  alertActive = false,
  caption = 'Simulated Defensive Topology',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let frameId = 0;
    let rotation = 0.4;

    const project = (lat: number, lon: number, rot: number, r: number, cx: number, cy: number) => {
      const phi = (lat * Math.PI) / 180;
      const theta = ((lon * Math.PI) / 180) + rot;
      const x = r * Math.cos(phi) * Math.sin(theta);
      const y = -r * Math.sin(phi);
      const z = r * Math.cos(phi) * Math.cos(theta);
      return { x: cx + x, y: cy + y, z, visible: z > -r * 0.2 };
    };

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 520;
      const h = height;
      if (canvas.width !== width * dpr || canvas.height !== h * dpr) {
        canvas.width = width * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, h);

      const cx = width * 0.5;
      const cy = h * 0.5;
      const radius = Math.min(width, h) * 0.38;

      // Subtle radial core glow in dark crimson
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius * 1.35);
      glow.addColorStop(0, 'rgba(201, 0, 32, 0.16)');
      glow.addColorStop(0.65, 'rgba(201, 0, 32, 0.04)');
      glow.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, h);

      // Sphere outline
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(201, 0, 32, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Latitude & longitude wireframe arcs
      ctx.strokeStyle = 'rgba(153, 153, 153, 0.14)';
      ctx.lineWidth = 0.8;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        for (let lon = -180; lon <= 180; lon += 12) {
          const p = project(lat, lon, rotation, radius, cx, cy);
          if (p.z >= 0) {
            if (lon === -180) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          } else {
            ctx.moveTo(p.x, p.y);
          }
        }
        ctx.stroke();
      }

      for (let lon = 0; lon < 360; lon += 45) {
        ctx.beginPath();
        let started = false;
        for (let lat = -85; lat <= 85; lat += 10) {
          const p = project(lat, lon, rotation, radius, cx, cy);
          if (p.z >= 0) {
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }

      // Project nodes and draw telemetry arcs
      const projected = TOPOLOGY_NODES.map((node) => ({
        node,
        ...project(node.lat, node.lon, rotation, radius, cx, cy),
      }));

      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        const b = projected[(i + 2) % projected.length];
        if (!a.visible || !b.visible) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5 - 18;
        ctx.quadraticCurveTo(midX, midY, b.x, b.y);
        ctx.strokeStyle = alertActive ? 'rgba(255, 48, 61, 0.55)' : 'rgba(201, 0, 32, 0.38)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Draw nodes with collision-free labels
      const placedLabels: Array<{ x: number; y: number }> = [];
      for (const p of projected) {
        if (!p.visible) continue;
        const isAlert = alertActive && p.node.status === 'alert';
        ctx.beginPath();
        ctx.arc(p.x, p.y, isAlert ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = isAlert ? '#FF303D' : '#F5F5F5';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, isAlert ? 8 : 6, 0, Math.PI * 2);
        ctx.strokeStyle = isAlert ? 'rgba(255, 48, 61, 0.7)' : 'rgba(201, 0, 32, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const labelX = p.x + 8;
        const labelY = p.y + 3;
        const collides = placedLabels.some(
          (prev) => Math.abs(prev.x - labelX) < 62 && Math.abs(prev.y - labelY) < 14
        );
        if (!collides) {
          placedLabels.push({ x: labelX, y: labelY });
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(245, 245, 245, 0.85)';
          ctx.fillText(p.node.label, labelX, labelY);
        }
      }

      if (!prefersReducedMotion) {
        rotation += 0.0025;
        frameId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [height, alertActive]);

  return (
    <div
      data-testid="network-globe-panel"
      className="relative overflow-hidden rounded-xl border border-[#292929] bg-[#050505]"
    >
      <canvas
        ref={canvasRef}
        style={{ height: `${height}px` }}
        className="block w-full"
        aria-label={caption}
      />
      <div className="flex items-center justify-between border-t border-[#292929] bg-[#0A0A0A] px-3.5 py-2 text-xs text-[#999999]">
        <span>{caption}</span>
        <span className="font-mono text-[#F5F5F5] tabular-nums">7 Reference Nodes</span>
      </div>
    </div>
  );
};
