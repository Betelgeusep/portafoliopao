import { useState } from "react";

type Category =
  | "core"
  | "field"
  | "publication"
  | "build"
  | "talk"
  | "award"
  | "content";

interface SignalNode {
  id: string;
  label: string;
  detail: string;
  category: Category;
  /** Position in the 100 x 62 viewBox. */
  x: number;
  y: number;
  href?: string;
  labelAbove?: boolean;
}

const CATEGORY_LABELS: Record<Category, string> = {
  core: "Core",
  field: "Field",
  publication: "Research",
  build: "Build",
  talk: "Talk",
  award: "Recognition",
  content: "Content",
};

/* ── Hertzsprung–Russell mapping ──────────────────────────
   Every node is a star: COLOR = spectral class, SIZE = mass/age.
   Betelgeuse — the red supergiant, the biggest object on the map —
   is the research question (and the owner's own nickname).        */
interface StarProfile {
  /** Radius in viewBox units — stands in for stellar mass/age. */
  r: number;
  /** Spectral color: corona + rim of the disc. */
  color: string;
  /** Warm/white center of the disc. */
  core: string;
  /** Optional mid tone between core and rim. */
  mid?: string;
  /** Spectral class line shown in the console on hover. */
  cls: string;
}

const STARS: Record<string, StarProfile> = {
  question: {
    r: 3.4,
    color: "#ff5a3c",
    core: "#ffe4d4",
    mid: "#ff8a5c",
    cls: "M1-2 Ia-Ib · red supergiant · supernova pending (in stellar time)",
  },
  hcs: {
    r: 1.5,
    color: "#9bb0ff",
    core: "#e8eeff",
    cls: "O · blue · the hottest class on the map",
  },
  xai: {
    r: 1.4,
    color: "#a8cfff",
    core: "#eef5ff",
    cls: "B · blue-white",
  },
  ti: {
    r: 1.3,
    color: "#fff2ce",
    core: "#fffdf4",
    cls: "F · yellow-white",
  },
  ds: {
    r: 1.3,
    color: "#ffd27d",
    core: "#fff6e0",
    cls: "G · yellow",
  },
  edr: {
    r: 2.1,
    color: "#a8cfff",
    core: "#eef5ff",
    cls: "B · blue-white · hot, young, massive",
  },
  paper: {
    r: 2.1,
    color: "#9bd7ff",
    core: "#f0f8ff",
    cls: "A · blue-white",
  },
  nawi: {
    r: 2.3,
    color: "#ffd27d",
    core: "#fff6e0",
    cls: "G2 V · sun-like — the guide",
  },
  talk1: {
    r: 1.7,
    color: "#ffb347",
    core: "#ffeed6",
    cls: "K · orange",
  },
  talk2: {
    r: 1.6,
    color: "#ffb347",
    core: "#ffeed6",
    cls: "K · orange",
  },
  cispa: {
    r: 1.6,
    color: "#eef2ff",
    core: "#ffffff",
    cls: "A · white",
  },
  yt: {
    r: 1.15,
    color: "#ff6b6b",
    core: "#ffdcd6",
    cls: "M5 V · red dwarf — small, long-lived, constant",
  },
};

const NODES: SignalNode[] = [
  {
    id: "question",
    label: "Research Question",
    detail:
      "How can intelligent cybersecurity systems help people make better security decisions under uncertainty?",
    category: "core",
    x: 50,
    y: 30,
  },
  {
    id: "hcs",
    label: "Human-Centered Security",
    detail: "Security designed around how people perceive risk, decide and act.",
    category: "field",
    x: 50,
    y: 7,
  },
  {
    id: "xai",
    label: "Explainable AI",
    detail: "Recommendations people can understand, trust and act on.",
    category: "field",
    x: 50,
    y: 53,
  },
  {
    id: "ti",
    label: "Threat Intelligence",
    detail: "Turning adversary signals into context for better decisions.",
    category: "field",
    x: 17,
    y: 30,
  },
  {
    id: "ds",
    label: "Decision Support",
    detail: "Systems that reduce cognitive load under uncertainty.",
    category: "field",
    x: 83,
    y: 30,
  },
  {
    id: "edr",
    label: "EDR for SMEs · Thesis",
    detail: "B.Sc. thesis · 234 malware · 60.94% trojans · 16 endpoints · first EDR threat data from Bolivian SMEs.",
    category: "publication",
    x: 27,
    y: 12,
    href: "/research/edr-pymes",
  },
  {
    id: "paper",
    label: "M.Sc. Thesis · WIP",
    detail: "Multimodal scam detection in Spanish with conversational explainability — Universidad de Alcalá, in progress.",
    category: "publication",
    x: 73,
    y: 12,
    href: "/research",
  },
  {
    id: "nawi",
    label: "NAWI",
    detail: "Decision-support prototype: alerts into understandable guidance.",
    category: "build",
    x: 74,
    y: 50,
    href: "/projects/nawi",
  },
  {
    id: "talk1",
    label: "Ciberinteligencia · Keynote",
    detail: "El Arte de la Ciberinteligencia — keynote, 2025 (Spanish).",
    category: "talk",
    x: 17,
    y: 50,
    href: "/talks",
  },
  {
    id: "talk2",
    label: "Taller Brechas · Workshop",
    detail: "'¿Tu equipo ya fue hackeado?' — workshop on silent breaches and IOCs, 2024 (Spanish).",
    category: "talk",
    x: 32,
    y: 57,
    href: "/talks",
  },
  {
    id: "cispa",
    label: "CISPA Grand Finalist 2026",
    detail: "European Cybersecurity & AI Hackathon Championship — Barcelona regional → Saarbrücken final (Jul 2–3, 2026).",
    category: "award",
    x: 89,
    y: 52,
    href: "/about",
  },
  {
    id: "yt",
    label: "YouTube · @pwn3dbypao",
    detail: "4.37K subscribers · security explainers, career guides and research-in-progress.",
    category: "content",
    x: 90,
    y: 10,
    href: "/talks",
    labelAbove: true,
  },
];

const EDGES: Array<[string, string]> = [
  ["question", "hcs"],
  ["question", "xai"],
  ["question", "ti"],
  ["question", "ds"],
  ["question", "cispa"],
  ["question", "yt"],
  ["hcs", "edr"],
  ["xai", "nawi"],
  ["xai", "paper"],
  ["ds", "nawi"],
  ["ti", "talk1"],
  ["ti", "talk2"],
];

const byId: Record<string, SignalNode> = Object.fromEntries(
  NODES.map((n) => [n.id, n]),
);

/* Radial-gradient ids, keyed by the star's (core · mid · color) triple. */
const gradKey = (s: StarProfile) =>
  `${s.core}${s.mid ?? ""}${s.color}`.replace(/#/g, "");

const bodyDefs = Object.values(STARS).filter(
  (s, i, arr) => arr.findIndex((t) => gradKey(t) === gradKey(s)) === i,
);
const coronaColors = Array.from(
  new Set(Object.values(STARS).map((s) => s.color)),
);

const touches = (nodeId: string, edge: [string, string]) =>
  edge[0] === nodeId || edge[1] === nodeId;

export default function SignalGraph() {
  const [hovered, setHovered] = useState<string | null>(null);
  const active = hovered ? (byId[hovered] ?? null) : null;

  const handleClick = (n: SignalNode) => {
    if (!n.href) return;
    if (n.href.startsWith("#")) {
      document.querySelector(n.href)?.scrollIntoView({ behavior: "smooth" });
    } else {
      window.location.href = n.href;
    }
  };

  return (
    <div>
      <svg
        viewBox="-6 -4 115 72"
        className="sg w-full select-none"
        role="img"
        aria-label="Signal map of Paola's research universe"
      >
        <style>{`
          @keyframes sg-breathe {
            0%, 100% { opacity: 0.3; }
            50% { opacity: 0.8; }
          }
          .sg-breathe { animation: sg-breathe 6s ease-in-out infinite; }
          @media (prefers-reduced-motion: reduce) {
            .sg-breathe { animation: none; }
          }
        `}</style>
        <defs>
          {/* stellar discs: warm core → spectral color → rim */}
          {bodyDefs.map((s) => (
            <radialGradient id={`sg-body-${gradKey(s)}`} key={gradKey(s)}>
              <stop offset="0%" stopColor={s.core} />
              <stop offset="42%" stopColor={s.mid ?? s.color} />
              <stop offset="100%" stopColor={s.color} />
            </radialGradient>
          ))}
          {/* coronae: color fading to alpha 0 */}
          {coronaColors.map((c) => (
            <radialGradient id={`sg-corona-${c.slice(1)}`} key={c}>
              <stop offset="0%" stopColor={c} stopOpacity={0.5} />
              <stop offset="45%" stopColor={c} stopOpacity={0.14} />
              <stop offset="100%" stopColor={c} stopOpacity={0} />
            </radialGradient>
          ))}
          {/* shared limb darkening: gives every disc a spherical edge */}
          <radialGradient id="sg-shade">
            <stop offset="0%" stopColor="#02040a" stopOpacity={0} />
            <stop offset="72%" stopColor="#02040a" stopOpacity={0} />
            <stop offset="100%" stopColor="#02040a" stopOpacity={0.4} />
          </radialGradient>
        </defs>

        {/* Edges */}
        {EDGES.map((edge, i) => {
          const [a, b] = edge;
          const na = byId[a];
          const nb = byId[b];
          const isActive = hovered != null && touches(hovered, edge);
          const dimmed = hovered != null && !isActive;
          const stroke = isActive
            ? STARS[hovered].color
            : "rgba(155, 215, 255, 0.35)";
          return (
            <line
              key={i}
              x1={na.x}
              y1={na.y}
              x2={nb.x}
              y2={nb.y}
              stroke={stroke}
              strokeWidth={isActive ? 0.45 : 0.25}
              strokeOpacity={dimmed ? 0.08 : isActive ? 1 : 0.4}
              strokeLinecap="round"
              strokeDasharray={isActive ? undefined : "0.9 1.7"}
              style={isActive ? { filter: `drop-shadow(0 0 1.2px ${stroke})` } : undefined}
            />
          );
        })}

        {/* Nodes — H-R stars: spheres colored by class, sized by mass */}
        {NODES.map((n, i) => {
          const star = STARS[n.id];
          const c = star.color;
          const key = gradKey(star);
          const isActive = hovered === n.id;
          const dimmed = hovered != null && !isActive;
          const r = star.r;
          const isCore = n.category === "core";
          const isBetelgeuse = n.id === "question";
          const bodyR = isActive ? r * 1.12 : r;
          const dur = 3.6 + ((i * 37) % 23) / 10;
          const delay = -(((i * 53) % 40) / 10);
          const twDur = 2.8 + ((i * 29) % 17) / 5;
          const twDelay = -(((i * 71) % 60) / 10);
          const ringR = r + 3.1;
          const labelY = n.labelAbove ? -(r + 2.3) : r + 3.3;
          return (
            <g
              key={n.id}
              transform={`translate(${n.x} ${n.y})`}
              opacity={dimmed ? 0.22 : 1}
              onMouseEnter={() => setHovered(n.id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => handleClick(n)}
              style={{ cursor: n.href ? "pointer" : "default" }}
            >
              <g
                className="sg-float"
                style={{ animationDuration: `${dur}s`, animationDelay: `${delay}s` }}
              >
                {/* generous hit area so small dwarfs stay easy to inspect */}
                <circle r={Math.max(r * 2.3, 3.1)} fill="transparent" />
                {/* corona */}
                <circle
                  r={r * 2.9}
                  fill={`url(#sg-corona-${c.slice(1)})`}
                  opacity={isActive ? 0.9 : 0.6}
                  className={isBetelgeuse ? "sg-breathe" : undefined}
                />
                {/* Betelgeuse only: a wide halo that breathes on a ~6s cycle */}
                {isBetelgeuse && (
                  <circle
                    r={r * 4.3}
                    fill={`url(#sg-corona-${c.slice(1)})`}
                    className="sg-breathe"
                    style={{ animationDelay: "-3s" }}
                  />
                )}
                {isCore && (
                  <g className="sg-pulse" style={{ animationDuration: "6s" }}>
                    {/* compass ring around the supergiant — you are here */}
                    <circle
                      r={ringR}
                      fill="none"
                      stroke={c}
                      strokeOpacity={0.35}
                      strokeWidth={0.16}
                      strokeDasharray="0.5 1.6"
                    />
                    {[0, 90, 180, 270].map((deg) => {
                      const rad = (deg * Math.PI) / 180;
                      const r1 = ringR + 1.2;
                      const r2 = ringR + 2.4;
                      return (
                        <line
                          key={deg}
                          x1={Math.cos(rad) * r1}
                          y1={Math.sin(rad) * r1}
                          x2={Math.cos(rad) * r2}
                          y2={Math.sin(rad) * r2}
                          stroke={c}
                          strokeOpacity={0.5}
                          strokeWidth={0.18}
                          strokeLinecap="round"
                        />
                      );
                    })}
                  </g>
                )}
                {/* stellar disc: radial core → spectral rim, limb-darkened */}
                <g
                  className={isBetelgeuse ? undefined : "sg-twinkle"}
                  style={{
                    animationDuration: `${twDur}s`,
                    animationDelay: `${twDelay}s`,
                    filter: `drop-shadow(0 0 ${isActive ? 6 : 2.5}px ${c})`,
                  }}
                >
                  <circle r={bodyR} fill={`url(#sg-body-${key})`} />
                  <circle r={bodyR} fill="url(#sg-shade)" pointerEvents="none" />
                </g>
                <text
                  y={labelY}
                  textAnchor="middle"
                  fontSize={isCore ? 3 : 2.4}
                  fontWeight={isActive ? 600 : 400}
                  fill={isActive ? "#ffffff" : "#9db0d3"}
                  fontFamily='"Geist Mono Variable", ui-monospace, monospace'
                >
                  {n.label}
                </text>
              </g>
            </g>
          );
        })}
      </svg>

      {/* HUD console */}
      <div className="mt-3 border-t border-white/10 pt-3 font-mono text-[11px] leading-relaxed text-ink-muted min-h-[3.25rem]">
        {active ? (
          <div>
            <div>
              <span style={{ color: STARS[active.id].color }}>
                › [{CATEGORY_LABELS[active.category]}]
              </span>{" "}
              <span className="font-semibold text-white">{active.label}</span>
              {" — "}
              {active.detail}
              {active.href && (
                <span className="text-ink-dim"> · click to travel ↵</span>
              )}
            </div>
            <div className="text-ink-dim">
              <span style={{ color: STARS[active.id].color }}>[class]</span>{" "}
              {STARS[active.id].cls}
            </div>
          </div>
        ) : (
          <span className="text-ink-dim">
            › hover a star to inspect · colored by spectral class · sized by mass · 12 objects
          </span>
        )}
      </div>
    </div>
  );
}
