export function TeamFlag({ team, size = 34 }: { team: string; size?: number }) {
  const code = team.toUpperCase();

  if (code === "IND") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className="shrink-0 rounded-full ring-1 ring-slate-200 dark:ring-[#30363D]"
        aria-label="India flag"
      >
        <clipPath id="ind-clip">
          <circle cx="18" cy="18" r="18" />
        </clipPath>
        <g clipPath="url(#ind-clip)">
          <rect width="36" height="12" y="0" fill="#FF9933" />
          <rect width="36" height="12" y="12" fill="#FFFFFF" />
          <rect width="36" height="12" y="24" fill="#138808" />
          <circle cx="18" cy="18" r="4.2" fill="none" stroke="#000080" strokeWidth="1" />
          <circle cx="18" cy="18" r="1" fill="#000080" />
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * 30 * Math.PI) / 180;
            const x2 = 18 + Math.cos(angle) * 4;
            const y2 = 18 + Math.sin(angle) * 4;
            return (
              <line
                key={i}
                x1="18"
                y1="18"
                x2={x2}
                y2={y2}
                stroke="#000080"
                strokeWidth="0.45"
              />
            );
          })}
        </g>
      </svg>
    );
  }

  if (code === "AUS") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className="shrink-0 rounded-full ring-1 ring-slate-200 dark:ring-[#30363D]"
        aria-label="Australia flag"
      >
        <clipPath id="aus-clip">
          <circle cx="18" cy="18" r="18" />
        </clipPath>
        <g clipPath="url(#aus-clip)">
          <rect width="36" height="36" fill="#00247D" />
          <rect x="0" y="0" width="18" height="18" fill="#012169" />
          <path d="M0 0 L18 18 M18 0 L0 18" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M0 0 L18 18 M18 0 L0 18" stroke="#C8102E" strokeWidth="1.2" />
          <path d="M9 0 V18 M0 9 H18" stroke="#FFFFFF" strokeWidth="4.2" />
          <path d="M9 0 V18 M0 9 H18" stroke="#C8102E" strokeWidth="2.2" />
          <circle cx="9.5" cy="26.5" r="2.2" fill="#FFFFFF" />
          <circle cx="27" cy="10" r="1.3" fill="#FFFFFF" />
          <circle cx="30" cy="18" r="1.1" fill="#FFFFFF" />
          <circle cx="24" cy="19" r="1.2" fill="#FFFFFF" />
          <circle cx="27" cy="26" r="1.4" fill="#FFFFFF" />
          <circle cx="29.5" cy="22.5" r="0.7" fill="#FFFFFF" />
        </g>
      </svg>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white"
    >
      {code.slice(0, 3)}
    </div>
  );
}

export function PlayerAvatar({
  team,
  name,
  shape = "square",
  size = 48,
}: {
  team: string;
  name: string;
  shape?: "square" | "circle";
  size?: number;
}) {
  const isAus = team.toUpperCase() === "AUS";
  const jersey = isAus ? "#FACC15" : "#2563EB";
  const collar = isAus ? "#166534" : "#1E40AF";
  const bgClass = isAus
    ? "bg-emerald-950/15 dark:bg-[#0f2419]"
    : "bg-slate-100 dark:bg-[#21262D]";
  const radiusClass = shape === "circle" ? "rounded-full" : "rounded";

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative flex shrink-0 items-end justify-center overflow-hidden border border-slate-200 dark:border-[#30363D] ${radiusClass} ${bgClass}`}
      title={name}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
        <path d="M5 48 C5 35 14 30 24 30 C34 30 43 35 43 48 Z" fill={jersey} />
        <path d="M19 30 L24 36.5 L29 30" fill="none" stroke={collar} strokeWidth="2.4" />
        <rect x="20.5" y="23.5" width="7" height="8" rx="3" fill="#E8C39E" />
        <ellipse cx="24" cy="17.5" rx="7.2" ry="8.4" fill="#EAC5A0" />
        <path
          d="M16.8 16 C16.5 10 20.5 7.5 24.5 7.7 C28.5 7.9 31.6 10.7 31.2 16 C29.5 12.1 19.2 12 16.8 16 Z"
          fill="#1F2937"
        />
      </svg>
    </div>
  );
}
