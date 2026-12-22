const TEAM_JERSEYS: Record<string, { jersey: string; collar: string; bg: string }> = {
  IND: { jersey: "#2563EB", collar: "#1E3A8A", bg: "#EFF6FF" },
  AUS: { jersey: "#FACC15", collar: "#166534", bg: "#FEFCE8" },
  ENG: { jersey: "#DC2626", collar: "#1E3A8A", bg: "#FEF2F2" },
  PAK: { jersey: "#15803D", collar: "#86EFAC", bg: "#F0FDF4" },
  NZ: { jersey: "#111827", collar: "#94A3B8", bg: "#F1F5F9" },
  SA: { jersey: "#15803D", collar: "#FACC15", bg: "#F0FDF4" },
  SL: { jersey: "#1D4ED8", collar: "#FACC15", bg: "#EFF6FF" },
  BAN: { jersey: "#047857", collar: "#DC2626", bg: "#ECFDF5" },
  AFG: { jersey: "#2563EB", collar: "#DC2626", bg: "#EFF6FF" },
  WI: { jersey: "#7F1D1D", collar: "#FACC15", bg: "#FEF2F2" },
  ZIM: { jersey: "#DC2626", collar: "#FACC15", bg: "#FEF2F2" },
  IRE: { jersey: "#16A34A", collar: "#0F172A", bg: "#F0FDF4" },
  NEP: { jersey: "#1D4ED8", collar: "#DC2626", bg: "#EFF6FF" },
  NED: { jersey: "#F97316", collar: "#1E3A8A", bg: "#FFF7ED" },
  SCO: { jersey: "#1E3A8A", collar: "#93C5FD", bg: "#EFF6FF" },
  USA: { jersey: "#1E3A8A", collar: "#DC2626", bg: "#EFF6FF" },
  CAN: { jersey: "#DC2626", collar: "#FFFFFF", bg: "#FEF2F2" },
  UAE: { jersey: "#1E293B", collar: "#DC2626", bg: "#F1F5F9" },
  OMA: { jersey: "#B91C1C", collar: "#15803D", bg: "#FEF2F2" },
  NAM: { jersey: "#1E3A8A", collar: "#FACC15", bg: "#EFF6FF" },
};

function renderFlagContent(code: string) {
  switch (code) {
    case "IND":
      return (
        <>
          <rect width="36" height="12" y="0" fill="#FF9933" />
          <rect width="36" height="12" y="12" fill="#FFFFFF" />
          <rect width="36" height="12" y="24" fill="#138808" />
          <circle cx="18" cy="18" r="4.2" fill="none" stroke="#000080" strokeWidth="1" />
          <circle cx="18" cy="18" r="1" fill="#000080" />
        </>
      );
    case "AUS":
      return (
        <>
          <rect width="36" height="36" fill="#00247D" />
          <rect width="18" height="18" fill="#012169" />
          <path d="M0 0 L18 18 M18 0 L0 18" stroke="#FFFFFF" strokeWidth="2.6" />
          <path d="M0 0 L18 18 M18 0 L0 18" stroke="#C8102E" strokeWidth="1.2" />
          <path d="M9 0 V18 M0 9 H18" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M9 0 V18 M0 9 H18" stroke="#C8102E" strokeWidth="2" />
          <circle cx="10" cy="26.5" r="2.2" fill="#FFFFFF" />
          <circle cx="27" cy="10" r="1.4" fill="#FFFFFF" />
          <circle cx="30" cy="19" r="1.2" fill="#FFFFFF" />
          <circle cx="24" cy="20" r="1.3" fill="#FFFFFF" />
          <circle cx="27" cy="26.5" r="1.4" fill="#FFFFFF" />
        </>
      );
    case "ENG":
      return (
        <>
          <rect width="36" height="36" fill="#FFFFFF" />
          <rect x="14.5" width="7" height="36" fill="#CE1124" />
          <rect y="14.5" width="36" height="7" fill="#CE1124" />
        </>
      );
    case "PAK":
      return (
        <>
          <rect width="36" height="36" fill="#01411C" />
          <rect width="10" height="36" fill="#FFFFFF" />
          <circle cx="23" cy="18" r="7" fill="#FFFFFF" />
          <circle cx="25" cy="16.5" r="6" fill="#01411C" />
          <circle cx="26.5" cy="13.5" r="1.6" fill="#FFFFFF" />
        </>
      );
    case "NZ":
      return (
        <>
          <rect width="36" height="36" fill="#00247D" />
          <rect width="18" height="18" fill="#012169" />
          <path d="M0 0 L18 18 M18 0 L0 18" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M9 0 V18 M0 9 H18" stroke="#FFFFFF" strokeWidth="3.8" />
          <path d="M9 0 V18 M0 9 H18" stroke="#C8102E" strokeWidth="1.9" />
          <circle cx="27" cy="10" r="1.8" fill="#C8102E" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="24" cy="19" r="1.8" fill="#C8102E" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="30" cy="18" r="1.6" fill="#C8102E" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="27" cy="27" r="1.9" fill="#C8102E" stroke="#FFFFFF" strokeWidth="0.6" />
        </>
      );
    case "SA":
      return (
        <>
          <rect width="36" height="18" fill="#E03C31" />
          <rect y="18" width="36" height="18" fill="#001489" />
          <path d="M0 13 H36 V23 H0 Z" fill="#FFFFFF" />
          <path d="M0 14.5 H36 V21.5 H0 Z" fill="#007749" />
          <polygon points="0,0 18,18 0,36" fill="#007749" />
          <polygon points="0,5 13,18 0,31" fill="#FFB81C" />
          <polygon points="0,8 10,18 0,28" fill="#000000" />
        </>
      );
    case "SL":
      return (
        <>
          <rect width="36" height="36" fill="#FFBE29" />
          <rect x="2" y="2" width="6" height="32" fill="#00534E" />
          <rect x="8" y="2" width="6" height="32" fill="#EB7400" />
          <rect x="16" y="3" width="18" height="30" fill="#8D153A" />
          <circle cx="25" cy="18" r="4.5" fill="#FFBE29" />
        </>
      );
    case "BAN":
      return (
        <>
          <rect width="36" height="36" fill="#006A4E" />
          <circle cx="16.5" cy="18" r="8" fill="#F42A41" />
        </>
      );
    case "AFG":
      return (
        <>
          <rect width="12" height="36" x="0" fill="#000000" />
          <rect width="12" height="36" x="12" fill="#D32011" />
          <rect width="12" height="36" x="24" fill="#007A36" />
          <circle cx="18" cy="18" r="3.6" fill="none" stroke="#FFFFFF" strokeWidth="1.2" />
        </>
      );
    case "WI":
      return (
        <>
          <rect width="36" height="36" fill="#7B0041" />
          <circle cx="18" cy="19" r="9.5" fill="#FACC15" opacity="0.92" />
          <rect x="16.8" y="13" width="2.4" height="12" fill="#7B0041" />
          <path d="M12 14 Q18 9 24 14" stroke="#7B0041" strokeWidth="2.2" fill="none" />
        </>
      );
    case "ZIM":
      return (
        <>
          <rect width="36" height="5.2" y="0" fill="#319208" />
          <rect width="36" height="5.2" y="5.2" fill="#FFD200" />
          <rect width="36" height="5.2" y="10.4" fill="#DE2010" />
          <rect width="36" height="5.2" y="15.6" fill="#000000" />
          <rect width="36" height="5.2" y="20.8" fill="#DE2010" />
          <rect width="36" height="5.2" y="26" fill="#FFD200" />
          <rect width="36" height="5.2" y="31.2" fill="#319208" />
          <polygon points="0,0 16,18 0,36" fill="#FFFFFF" stroke="#000000" strokeWidth="1.2" />
          <circle cx="6.5" cy="18" r="2.8" fill="#DE2010" />
        </>
      );
    case "IRE":
      return (
        <>
          <rect width="12" height="36" x="0" fill="#169B62" />
          <rect width="12" height="36" x="12" fill="#FFFFFF" />
          <rect width="12" height="36" x="24" fill="#FF883E" />
        </>
      );
    case "NEP":
      return (
        <>
          <rect width="36" height="36" fill="#FFFFFF" />
          <polygon points="7,3 28,16 14,16 29,33 7,33" fill="#DC143C" stroke="#003893" strokeWidth="2" />
          <circle cx="13" cy="12" r="2" fill="#FFFFFF" />
          <circle cx="14" cy="25" r="2.4" fill="#FFFFFF" />
        </>
      );
    case "NED":
      return (
        <>
          <rect width="36" height="12" y="0" fill="#AE1C28" />
          <rect width="36" height="12" y="12" fill="#FFFFFF" />
          <rect width="36" height="12" y="24" fill="#21468B" />
        </>
      );
    case "SCO":
      return (
        <>
          <rect width="36" height="36" fill="#005EB8" />
          <path d="M0 0 L36 36 M36 0 L0 36" stroke="#FFFFFF" strokeWidth="6" />
        </>
      );
    case "USA":
      return (
        <>
          <rect width="36" height="36" fill="#FFFFFF" />
          {[0, 6, 12, 18, 24, 30].map((y) => (
            <rect key={y} y={y} width="36" height="3" fill="#B22234" />
          ))}
          <rect width="17" height="18" fill="#3C3B6E" />
          <circle cx="5" cy="5" r="1" fill="#FFFFFF" />
          <circle cx="11" cy="5" r="1" fill="#FFFFFF" />
          <circle cx="8" cy="9" r="1" fill="#FFFFFF" />
          <circle cx="5" cy="13" r="1" fill="#FFFFFF" />
          <circle cx="11" cy="13" r="1" fill="#FFFFFF" />
        </>
      );
    case "CAN":
      return (
        <>
          <rect width="9" height="36" x="0" fill="#D80621" />
          <rect width="18" height="36" x="9" fill="#FFFFFF" />
          <rect width="9" height="36" x="27" fill="#D80621" />
          <polygon points="18,11 20,16 24,15 21,19 22,22 18,21 14,22 15,19 12,15 16,16" fill="#D80621" />
        </>
      );
    case "UAE":
      return (
        <>
          <rect width="36" height="12" y="0" fill="#00732F" />
          <rect width="36" height="12" y="12" fill="#FFFFFF" />
          <rect width="36" height="12" y="24" fill="#000000" />
          <rect width="10" height="36" x="0" fill="#FF0000" />
        </>
      );
    case "OMA":
      return (
        <>
          <rect width="36" height="12" y="0" fill="#FFFFFF" />
          <rect width="36" height="12" y="12" fill="#DB161B" />
          <rect width="36" height="12" y="24" fill="#008000" />
          <rect width="11" height="36" x="0" fill="#DB161B" />
        </>
      );
    case "NAM":
      return (
        <>
          <rect width="36" height="36" fill="#003580" />
          <polygon points="0,36 36,0 36,36" fill="#009543" />
          <path d="M-2 38 L38 -2" stroke="#FFFFFF" strokeWidth="9" />
          <path d="M-2 38 L38 -2" stroke="#D21034" strokeWidth="5.5" />
          <circle cx="9" cy="10" r="3.4" fill="#FFCE00" />
        </>
      );
    default:
      return (
        <>
          <rect width="36" height="36" fill="#1E293B" />
          <text
            x="18"
            y="22"
            textAnchor="middle"
            fontSize="10"
            fontWeight="800"
            fill="#FFFFFF"
          >
            {code.slice(0, 3)}
          </text>
        </>
      );
  }
}

export function TeamFlag({ team, size = 34 }: { team: string; size?: number }) {
  const code = team.toUpperCase();
  const clipId = `flag-clip-${code}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      className="shrink-0 rounded-full ring-1 ring-slate-200 dark:ring-[#30363D]"
      aria-label={`${code} flag`}
    >
      <clipPath id={clipId}>
        <circle cx="18" cy="18" r="18" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>{renderFlagContent(code)}</g>
    </svg>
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
  const colors = TEAM_JERSEYS[team.toUpperCase()] ?? {
    jersey: "#2563EB",
    collar: "#1E3A8A",
    bg: "#F1F5F9",
  };
  const radiusClass = shape === "circle" ? "rounded-full" : "rounded";

  return (
    <div
      style={{ width: size, height: size, backgroundColor: colors.bg }}
      className={`relative flex shrink-0 items-end justify-center overflow-hidden border border-slate-200 dark:border-[#30363D] dark:!bg-[#21262D] ${radiusClass}`}
      title={name}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
        <path d="M5 48 C5 35 14 30 24 30 C34 30 43 35 43 48 Z" fill={colors.jersey} />
        <path d="M19 30 L24 36.5 L29 30" fill="none" stroke={colors.collar} strokeWidth="2.4" />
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
