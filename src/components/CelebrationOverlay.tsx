import { useEffect, useRef, useState } from "react";

export type CelebrationKind = "section" | "project";

export interface CelebrationEvent {
  kind: CelebrationKind;
  nonce: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  rotationSpeed: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
  shape: "rect" | "circle" | "ribbon";
}

const SECTION_COLORS = [
  "#16a34a",
  "#0d9488",
  "#2563eb",
  "#f59e0b",
  "#fbbf24",
  "#34d399",
  "#38bdf8",
  "#fef3c7",
];

const PROJECT_COLORS = [
  "#16a34a",
  "#22c55e",
  "#0d9488",
  "#2dd4bf",
  "#2563eb",
  "#38bdf8",
  "#f59e0b",
  "#fbbf24",
  "#fde047",
  "#ffffff",
];

function spawnBurst(
  list: Particle[],
  originX: number,
  originY: number,
  count: number,
  angleCenterDeg: number,
  spreadDeg: number,
  speedMin: number,
  speedMax: number,
  colors: string[],
  decayMin: number,
  decayMax: number,
  gravity = 0.28
) {
  for (let i = 0; i < count; i++) {
    const angleRad =
      ((angleCenterDeg + (Math.random() - 0.5) * spreadDeg) * Math.PI) / 180;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const roll = Math.random();
    const shape: Particle["shape"] =
      roll > 0.65 ? "rect" : roll > 0.35 ? "ribbon" : "circle";

    list.push({
      x: originX,
      y: originY,
      vx: Math.cos(angleRad) * speed,
      vy: Math.sin(angleRad) * speed,
      size: 4.5 + Math.random() * 5.5,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.26,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      decay: decayMin + Math.random() * (decayMax - decayMin),
      gravity,
      shape,
    });
  }
}

function spawnTopRain(list: Particle[], width: number, count: number, colors: string[]) {
  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    const shape: Particle["shape"] =
      roll > 0.5 ? "ribbon" : roll > 0.2 ? "rect" : "circle";
    list.push({
      x: Math.random() * width,
      y: -15 - Math.random() * 60,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 1.5 + Math.random() * 3.5,
      size: 5 + Math.random() * 5.5,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      decay: 0.0032 + Math.random() * 0.0028,
      gravity: 0.06,
      shape,
    });
  }
}

function BeaverMascot({ kind }: { kind: CelebrationKind }) {
  const isDancing = kind === "project";
  const svg = (
    <svg
      width={isDancing ? "180" : "156"}
      height={isDancing ? "180" : "156"}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="drop-shadow-md"
    >
      {/* Paddle tail */}
      <g className={isDancing ? "beaver-dance-tail" : undefined}>
        <ellipse cx="17" cy="80" rx="14" ry="8" transform="rotate(-24 17 80)" fill="#5c3a1e" />
        <path
          d="M8 76 L24 84 M11 82 L21 74"
          stroke="#3f2612"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.55"
        />
      </g>

      {/* Feet */}
      <ellipse cx="40" cy="91" rx="7" ry="4" fill="#5c3a1e" />
      <ellipse cx="60" cy="91" rx="7" ry="4" fill="#5c3a1e" />

      {/* Body */}
      <ellipse cx="50" cy="68" rx="24" ry="23" fill="#8b5a2b" />
      {/* Cozy cream tummy */}
      <ellipse cx="50" cy="72" rx="14" ry="15" fill="#f5e6d3" />

      {/* Left paw */}
      <g className={isDancing ? "beaver-dance-arm-left" : undefined}>
        <ellipse cx="26" cy="63" rx="6" ry="9" transform="rotate(28 26 63)" fill="#7c4d24" />
      </g>

      {/* Right paw (waves on section, dances on project!) */}
      <g className={isDancing ? "beaver-dance-arm-right" : "beaver-wave-arm"}>
        <ellipse
          cx="75"
          cy={isDancing ? "57" : "54"}
          rx="6"
          ry="10"
          transform={isDancing ? "rotate(-32 75 57)" : "rotate(32 75 54)"}
          fill="#7c4d24"
        />
      </g>

      {/* Head group (tilts and looks around on section!) */}
      <g className={!isDancing ? "beaver-wave-head" : undefined}>
        {/* Ears */}
        <circle cx="34" cy="24" r="7.5" fill="#7c4d24" />
        <circle cx="34" cy="24" r="4" fill="#d9a982" />
        <circle cx="66" cy="24" r="7.5" fill="#7c4d24" />
        <circle cx="66" cy="24" r="4" fill="#d9a982" />

        {/* Head */}
        <ellipse cx="50" cy="39" rx="23" ry="19" fill="#8b5a2b" />

        {/* Cheeks */}
        <circle cx="35" cy="45" r="4" fill="#e8a598" opacity="0.5" />
        <circle cx="65" cy="45" r="4" fill="#e8a598" opacity="0.5" />

        {/* Eyes */}
        <g className={!isDancing ? "beaver-wave-pupils" : undefined}>
          <circle cx="41" cy="36" r="3" fill="#1c1917" />
          <circle cx="42" cy="35" r="1" fill="#ffffff" />
          <circle cx="59" cy="36" r="3" fill="#1c1917" />
          <circle cx="60" cy="35" r="1" fill="#ffffff" />
        </g>

        {/* Snout */}
        <ellipse cx="50" cy="45" rx="9" ry="6.5" fill="#f5e6d3" />
        {/* Buck teeth */}
        <rect
          x="46.2"
          y="47.5"
          width="3.4"
          height="5.5"
          rx="1"
          fill="#ffffff"
          stroke="#d6d3d1"
          strokeWidth="0.6"
        />
        <rect
          x="50.4"
          y="47.5"
          width="3.4"
          height="5.5"
          rx="1"
          fill="#ffffff"
          stroke="#d6d3d1"
          strokeWidth="0.6"
        />
        {/* Cute nose */}
        <ellipse cx="50" cy="42.5" rx="4.2" ry="2.8" fill="#292524" />
        <ellipse cx="48.8" cy="41.7" rx="1.2" ry="0.7" fill="#78716c" />
      </g>
    </svg>
  );

  if (isDancing) {
    return (
      <div
        className="fixed inset-x-0 bottom-9 h-64 overflow-hidden pointer-events-none z-[101]"
        aria-hidden="true"
      >
        <div className="beaver-dance-container absolute bottom-0 left-0">{svg}</div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-x-0 bottom-9 h-44 overflow-hidden pointer-events-none z-[101]"
      aria-hidden="true"
    >
      <div className="beaver-wave-container absolute bottom-0 left-1/2">{svg}</div>
    </div>
  );
}

interface CelebrationOverlayProps {
  event: CelebrationEvent | null;
}

export function CelebrationOverlay({ event }: CelebrationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [activeBeaver, setActiveBeaver] = useState<CelebrationEvent | null>(null);

  useEffect(() => {
    if (!event) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    setActiveBeaver(event);
    const beaverDuration = event.kind === "project" ? 4900 : 4300;
    const beaverTimer = window.setTimeout(() => {
      setActiveBeaver((curr) => (curr?.nonce === event.nonce ? null : curr));
    }, beaverDuration);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: Particle[] = [];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const timers: number[] = [];
    let wavesRemaining = 0;

    const schedule = (delayMs: number, fn: () => void) => {
      wavesRemaining += 1;
      const id = window.setTimeout(() => {
        wavesRemaining -= 1;
        fn();
      }, delayMs);
      timers.push(id);
    };

    if (event.kind === "section") {
      // Upgraded section celebration (dual lower cannons + delayed starburst)
      spawnBurst(particles, w * 0.14, h - 24, 55, -62, 48, 10, 20, SECTION_COLORS, 0.0055, 0.01);
      spawnBurst(particles, w * 0.86, h - 24, 55, -118, 48, 10, 20, SECTION_COLORS, 0.0055, 0.01);
      schedule(320, () => {
        spawnBurst(particles, w * 0.5, h * 0.32, 65, -90, 360, 3, 12, SECTION_COLORS, 0.006, 0.011);
      });
    } else {
      // Grand multi-wave project finale (~4.5–5 seconds)
      spawnBurst(particles, w * 0.12, h - 20, 65, -62, 50, 11, 22, PROJECT_COLORS, 0.0042, 0.0072, 0.25);
      spawnBurst(particles, w * 0.88, h - 20, 65, -118, 50, 11, 22, PROJECT_COLORS, 0.0042, 0.0072, 0.25);
      spawnBurst(particles, w * 0.5, h - 24, 55, -90, 75, 11, 21, PROJECT_COLORS, 0.0045, 0.0075, 0.26);

      schedule(380, () => {
        spawnBurst(particles, w * 0.28, h * 0.28, 60, -90, 360, 3.5, 13, PROJECT_COLORS, 0.0045, 0.008, 0.22);
        spawnBurst(particles, w * 0.72, h * 0.28, 60, -90, 360, 3.5, 13, PROJECT_COLORS, 0.0045, 0.008, 0.22);
      });

      schedule(900, () => {
        spawnBurst(particles, w * 0.5, h * 0.22, 85, -90, 360, 4, 15, PROJECT_COLORS, 0.0042, 0.0075, 0.2);
        spawnBurst(particles, w * 0.18, h - 20, 50, -65, 45, 11, 20, PROJECT_COLORS, 0.0045, 0.0078, 0.24);
        spawnBurst(particles, w * 0.82, h - 20, 50, -115, 45, 11, 20, PROJECT_COLORS, 0.0045, 0.0078, 0.24);
      });

      schedule(1450, () => {
        spawnTopRain(particles, w, 90, PROJECT_COLORS);
      });

      schedule(2150, () => {
        spawnBurst(particles, w * 0.14, h - 20, 55, -60, 45, 11, 21, PROJECT_COLORS, 0.0042, 0.0072, 0.24);
        spawnBurst(particles, w * 0.86, h - 20, 55, -120, 45, 11, 21, PROJECT_COLORS, 0.0042, 0.0072, 0.24);
        spawnBurst(particles, w * 0.5, h * 0.3, 80, -90, 360, 3.5, 14, PROJECT_COLORS, 0.004, 0.007, 0.19);
      });
    }

    let rafId = 0;
    const drag = 0.985;

    const tick = () => {
      ctx.clearRect(0, 0, w, h);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y > h + 50) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === "rect") {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        } else if (p.shape === "ribbon") {
          ctx.fillRect(-p.size * 0.95, -p.size * 0.2, p.size * 1.9, p.size * 0.4);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (particles.length > 0 || wavesRemaining > 0) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(beaverTimer);
      timers.forEach((id) => window.clearTimeout(id));
      ctx.clearRect(0, 0, w, h);
    };
  }, [event]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[100]"
      />
      {activeBeaver && <BeaverMascot key={activeBeaver.nonce} kind={activeBeaver.kind} />}
    </>
  );
}
