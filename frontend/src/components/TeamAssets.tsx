import { useEffect, useState } from "react";
import { getPlayerImageUrlById, resolvePlayerId } from "./playerMeta";
import { useOpenPlayer } from "./PlayerNavContext";

// Remember broken URLs for the session so we never repeatedly re-fetch dead images
const FAILED_IMAGE_URLS = new Set<string>();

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
  playerId,
  team,
  name,
  imageUrl,
  shape = "circle",
  size = 28,
  className = "",
}: {
  playerId?: string;
  team: string;
  name: string;
  imageUrl?: string | null;
  shape?: "square" | "circle";
  size?: number;
  className?: string;
}) {
  const resolvedId = playerId?.trim() || resolvePlayerId(team, name);
  const candidateUrl =
    (imageUrl !== undefined ? imageUrl?.trim() || null : getPlayerImageUrlById(resolvedId)) || null;

  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    setFailedUrl(null);
  }, [candidateUrl]);

  const showPhoto =
    Boolean(candidateUrl) &&
    candidateUrl !== failedUrl &&
    !FAILED_IMAGE_URLS.has(candidateUrl!);
  const isPhotoLoaded = showPhoto && loadedUrl === candidateUrl;

  const openPlayer = useOpenPlayer();
  const hasCustomRadius = /\brounded(?:-|$|\s)/.test(className);
  const radiusClass = hasCustomRadius ? "" : shape === "circle" ? "rounded-full" : "rounded-sm";
  const inlineSize = className ? undefined : { width: size, height: size };

  return (
    <span
      style={inlineSize}
      data-player-id={resolvedId}
      onClick={
        openPlayer
          ? (e) => {
              e.stopPropagation();
              openPlayer(resolvedId);
            }
          : undefined
      }
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[#CBD5E1]/80 bg-[#E2E8F0] dark:border-[#30363D] dark:bg-[#21262D] ${radiusClass} ${openPlayer ? "cursor-pointer" : ""} ${className}`}
      title={name}
    >
      {showPhoto ? (
        <>
          {!isPhotoLoaded && (
            <span
              className="skeleton-shimmer absolute inset-0"
              aria-hidden="true"
            />
          )}
          <img
            src={candidateUrl!}
            alt={name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoadedUrl(candidateUrl)}
            className={`relative h-full w-full object-cover object-top transition-opacity duration-300 ${
              isPhotoLoaded ? "opacity-100" : "opacity-0"
            }`}
            onError={() => {
              FAILED_IMAGE_URLS.add(candidateUrl!);
              setFailedUrl(candidateUrl!);
            }}
          />
        </>
      ) : (
        <svg
          viewBox="0 0 40 40"
          className="h-full w-full text-[#94A3B8] dark:text-[#64748B]"
          aria-hidden="true"
        >
          <circle cx="20" cy="14.5" r="7" fill="currentColor" />
          <path
            d="M7 37c0-7.2 5.8-12.5 13-12.5S33 29.8 33 37"
            fill="currentColor"
          />
        </svg>
      )}
    </span>
  );
}
