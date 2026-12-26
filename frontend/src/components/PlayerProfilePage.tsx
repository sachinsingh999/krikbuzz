import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { api } from "../api/client";
import type { PlayerProfilePayload } from "../types";
import { getBatterStyle, getBowlerStyle } from "./playerMeta";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

interface PlayerProfilePageProps {
  playerId: string;
  onBack: () => void;
  onOpenPlayer: (playerId: string) => void;
  onOpenMatch: (matchId: string, tab?: "report" | "live") => void;
  onOpenNews: (articleId: string) => void;
}

const ROLE_LABEL: Record<string, string> = {
  batter: "Batter",
  bowler: "Bowler",
  allrounder: "All-rounder",
  wicketkeeper: "Wicketkeeper",
};

function CardHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 px-4 pb-2 pt-3.5">
      <h2 className="shrink-0 text-[13px] font-bold tracking-tight text-[#111827] dark:text-[#F8FAFC]">
        {title}
      </h2>
      <div className="h-px flex-1 border-t border-dashed border-[#CBD5E1] dark:border-[#30363D]" />
    </div>
  );
}

function BioItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="border-t border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
      <p className="text-[11px] font-normal text-[#64748B] dark:text-[#94A3B8]">{label}</p>
      <p className="mt-0.5 text-[12.5px] font-medium text-[#111827] dark:text-[#F8FAFC]">
        {value}
      </p>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string | number;
  bold?: boolean;
}) {
  return (
    <tr className="border-t border-[#E2E8F0] dark:border-[#30363D]">
      <td
        className={`py-2 pl-4 pr-2 text-[12px] ${
          bold
            ? "font-semibold text-[#111827] dark:text-[#F8FAFC]"
            : "font-normal text-[#64748B] dark:text-[#94A3B8]"
        }`}
      >
        {label}
      </td>
      <td className="py-2 pl-2 pr-4 text-right text-[12.5px] font-medium tabular-nums text-[#111827] dark:text-[#E2E8F0]">
        {value}
      </td>
    </tr>
  );
}

export function PlayerProfilePage({
  playerId,
  onBack,
  onOpenPlayer,
  onOpenMatch,
  onOpenNews: _onOpenNews,
}: PlayerProfilePageProps) {
  const [profile, setProfile] = useState<PlayerProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rankTab, setRankTab] = useState<"batting" | "bowling" | "allrounder">("batting");
  const [showAllBat, setShowAllBat] = useState(false);
  const [showAllBowl, setShowAllBowl] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setShowAllBat(false);
    setShowAllBowl(false);
    api
      .getPlayerProfile(playerId)
      .then((res) => {
        if (active) setProfile(res);
      })
      .catch((err) => {
        if (active) {
          setProfile(null);
          setError(err instanceof Error ? err.message : "Could not load player profile");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [playerId]);

  if (loading) {
    return (
      <div className="grid gap-3 lg:grid-cols-[270px_1fr]" aria-busy="true" aria-label="Loading player profile">
        <div className="space-y-3">
          <div className="editorial-card overflow-hidden">
            <div className="loading-progress-bar" aria-hidden="true" />
            <div className="space-y-3 p-5">
              <div className="skeleton-shimmer mx-auto h-28 w-28 rounded-full" />
              <div className="skeleton-shimmer mx-auto h-5 w-2/3" />
              <div className="skeleton-shimmer mx-auto h-3.5 w-1/2" />
            </div>
          </div>
          <div className="editorial-card skeleton-shimmer h-44" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="editorial-card skeleton-shimmer h-60" />
          <div className="editorial-card skeleton-shimmer h-60" />
          <div className="editorial-card skeleton-shimmer h-72" />
          <div className="editorial-card skeleton-shimmer h-72" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <section className="rounded-none border border-[#E2E8F0] bg-white p-8 text-center dark:border-[#30363D] dark:bg-[#161B22]">
        <p className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
          {error ?? "Player not found"}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 rounded-none bg-[#111827] px-4 py-1.5 text-xs font-bold text-white dark:bg-[#21262D]"
        >
          Go Back
        </button>
      </section>
    );
  }

  const { player, team, batting, bowling, recentMatches, teammates } = profile;
  const batStyle = getBatterStyle(player.name);
  const bowlStyle = player.canBowl ? getBowlerStyle(player.name) : "—";
  const batRows = showAllBat ? recentMatches : recentMatches.slice(0, 5);
  const bowlRows = showAllBowl ? recentMatches : recentMatches.slice(0, 5);

  const openMatchRow = (m: PlayerProfilePayload["recentMatches"][number]) => {
    if (m.archiveMatchId) onOpenMatch(m.archiveMatchId, "report");
    else onOpenMatch("demo", "live");
  };

  return (
    <div className="grid gap-3 px-2 py-2 sm:px-0 sm:py-0 lg:grid-cols-[270px_1fr] lg:items-start">
      {/* LEFT COLUMN: Bio Card + Rankings Card + Teams / Teammates */}
      <div className="space-y-3">
        {/* Bio Card */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="flex items-center gap-3.5 p-4">
            <PlayerAvatar
              playerId={player.id}
              team={team.code}
              name={player.name}
              imageUrl={player.imageUrl}
              shape="square"
              className="h-14 w-14 rounded-none border border-[#E2E8F0] dark:border-[#30363D]"
            />
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-bold leading-tight text-[#111827] dark:text-[#F8FAFC]">
                {player.name}
              </h1>
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-none border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11.5px] font-medium text-[#334155] dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#E2E8F0]">
                <TeamFlag team={team.code} size={14} />
                <span>{team.name}</span>
              </div>
            </div>
          </div>

          <BioItem
            label="Role"
            value={`${ROLE_LABEL[player.role] ?? player.role}${player.isCaptain ? " (C)" : ""}${player.isWicketkeeper ? " (WK)" : ""}`}
          />
          <BioItem label="Batting Order" value={`#${player.battingOrder}`} />
          <BioItem
            label="Batting Style"
            value={batStyle === "BAT" ? "—" : batStyle}
          />
          <BioItem
            label="Bowling Style"
            value={player.canBowl && bowlStyle !== "BOWL" ? bowlStyle : player.canBowl ? "Bowler" : "—"}
          />
          <BioItem label="Matches / POTM" value={`${profile.matchesPlayed} · ${profile.potmAwards} POTM`} />
        </section>

        {/* Rankings / Ratings Card */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="flex items-center gap-2.5 px-4 pb-2.5 pt-3.5">
            <h2 className="shrink-0 text-[11.5px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Rankings
            </h2>
            <div className="h-px flex-1 border-t border-dashed border-[#CBD5E1] dark:border-[#30363D]" />
          </div>

          <div className="mx-4 mb-3 flex rounded-none border border-[#E2E8F0] bg-[#F1F5F9] p-0.5 text-[11.5px] font-medium dark:border-[#30363D] dark:bg-[#0D1117]">
            {(
              [
                { id: "batting", label: "Batting" },
                { id: "bowling", label: "Bowling" },
                { id: "allrounder", label: "All-Rounder" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRankTab(tab.id)}
                className={`flex-1 rounded-none px-1.5 py-1 transition ${
                  rankTab === tab.id
                    ? "bg-white font-semibold text-[#111827] dark:bg-[#21262D] dark:text-white"
                    : "text-[#475569] hover:text-[#111827] dark:text-[#94A3B8]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="border-t border-[#E2E8F0] text-[11px] font-medium text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
                <th className="py-2 pl-4 pr-2 font-medium">Format</th>
                <th className="px-2 py-2 text-center font-medium">Rating</th>
                <th className="py-2 pl-2 pr-4 text-right font-medium">POTM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              <tr>
                <td className="py-2.5 pl-4 pr-2 font-semibold text-[#111827] dark:text-[#F8FAFC]">
                  T20I
                </td>
                <td className="px-2 py-2.5 text-center font-bold tabular-nums text-[#111827] dark:text-white">
                  {rankTab === "batting"
                    ? Math.round(player.batRating * 100)
                    : rankTab === "bowling"
                      ? player.canBowl
                        ? Math.round(player.bowlRating * 100)
                        : "--"
                      : player.canBowl
                        ? Math.round(((player.batRating + player.bowlRating) / 2) * 100)
                        : "--"}
                </td>
                <td className="py-2.5 pl-2 pr-4 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                  {profile.potmAwards}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Teams / Teammates Card */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <CardHeader title="Teams" />
          <div className="px-4 pb-3.5 text-[12px] leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
            <p className="font-medium text-[#111827] dark:text-[#F8FAFC]">{team.name}</p>
            {teammates.length > 0 && (
              <p className="mt-2 text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                {teammates.map((tm, idx) => (
                  <span key={tm.id}>
                    <button
                      type="button"
                      onClick={() => onOpenPlayer(tm.id)}
                      className="hover:text-[#111827] hover:underline dark:hover:text-white"
                    >
                      {tm.name}
                    </button>
                    {idx < teammates.length - 1 ? ", " : ""}
                  </span>
                ))}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* RIGHT 2-COLUMN GRID: Form Top Row | Career Summaries Bottom Row */}
      <div className="grid gap-3 md:grid-cols-2">
        {/* Batting Form */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <CardHeader title="Batting Form" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-t border-[#E2E8F0] text-[11px] font-medium text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
                  <th className="py-2 pl-4 pr-2 font-medium">Score</th>
                  <th className="px-2 py-2 font-medium">OPPN.</th>
                  <th className="px-2 py-2 font-medium">Format</th>
                  <th className="py-2 pl-2 pr-4 text-right font-medium">Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {batRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#64748B]">
                      No matches recorded yet.
                    </td>
                  </tr>
                ) : (
                  batRows.map((m) => (
                    <tr
                      key={`bat-${m.matchKey}`}
                      onClick={() => openMatchRow(m)}
                      className="cursor-pointer transition hover:bg-[#F8FAFC] dark:hover:bg-[#21262D]/50"
                    >
                      <td className="py-2.5 pl-4 pr-2 font-bold tabular-nums text-[#111827] dark:text-white">
                        {m.bat ? `${m.bat.runs}${m.bat.out ? "" : "*"}(${m.bat.balls})` : "DNB"}
                      </td>
                      <td className="px-2 py-2.5 text-[#334155] dark:text-[#CBD5E1]">
                        {m.opponent}
                      </td>
                      <td className="px-2 py-2.5 text-[#334155] dark:text-[#CBD5E1]">T20I</td>
                      <td className="py-2.5 pl-2 pr-4 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        #{m.loopCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {recentMatches.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllBat((v) => !v)}
              className="flex w-full items-center justify-center gap-1 border-t border-[#E2E8F0] py-2.5 text-[12px] font-semibold text-[#111827] transition hover:bg-[#F8FAFC] dark:border-[#30363D] dark:text-[#F8FAFC] dark:hover:bg-[#21262D]"
            >
              <span>{showAllBat ? "Show fewer" : "View all Matches"}</span>
              <ChevronRight className={`h-3.5 w-3.5 transition ${showAllBat ? "rotate-90" : ""}`} />
            </button>
          )}
        </section>

        {/* Bowling Form */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <CardHeader title="Bowling Form" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-t border-[#E2E8F0] text-[11px] font-medium text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
                  <th className="py-2 pl-4 pr-2 font-medium">Wickets</th>
                  <th className="px-2 py-2 font-medium">OPPN.</th>
                  <th className="px-2 py-2 font-medium">Format</th>
                  <th className="py-2 pl-2 pr-4 text-right font-medium">Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {bowlRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#64748B]">
                      No matches recorded yet.
                    </td>
                  </tr>
                ) : (
                  bowlRows.map((m) => (
                    <tr
                      key={`bowl-${m.matchKey}`}
                      onClick={() => openMatchRow(m)}
                      className="cursor-pointer transition hover:bg-[#F8FAFC] dark:hover:bg-[#21262D]/50"
                    >
                      <td className="py-2.5 pl-4 pr-2 font-bold tabular-nums text-[#111827] dark:text-white">
                        {m.bowl ? `${m.bowl.wickets}-${m.bowl.runs}` : "DNB"}
                      </td>
                      <td className="px-2 py-2.5 text-[#334155] dark:text-[#CBD5E1]">
                        {m.opponent}
                      </td>
                      <td className="px-2 py-2.5 text-[#334155] dark:text-[#CBD5E1]">T20I</td>
                      <td className="py-2.5 pl-2 pr-4 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        #{m.loopCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {recentMatches.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllBowl((v) => !v)}
              className="flex w-full items-center justify-center gap-1 border-t border-[#E2E8F0] py-2.5 text-[12px] font-semibold text-[#111827] transition hover:bg-[#F8FAFC] dark:border-[#30363D] dark:text-[#F8FAFC] dark:hover:bg-[#21262D]"
            >
              <span>{showAllBowl ? "Show fewer" : "View all Matches"}</span>
              <ChevronRight className={`h-3.5 w-3.5 transition ${showAllBowl ? "rotate-90" : ""}`} />
            </button>
          )}
        </section>

        {/* Batting Career Summary */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <CardHeader title="Batting Career Summary" />
          <table className="w-full text-left">
            <thead>
              <tr className="border-t border-[#E2E8F0] text-[11.5px] font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                <th className="py-2 pl-4 pr-2" />
                <th className="py-2 pl-2 pr-4 text-right">T20</th>
              </tr>
            </thead>
            <tbody>
              <SummaryRow label="Matches" value={profile.matchesPlayed} />
              <SummaryRow label="Innings" value={batting.innings} />
              <SummaryRow label="Runs" value={batting.runs} bold />
              <SummaryRow label="Balls" value={batting.balls} />
              <SummaryRow label="Highest" value={batting.highestScore} />
              <SummaryRow
                label="Average"
                value={batting.average !== null ? batting.average.toFixed(2) : "—"}
              />
              <SummaryRow label="SR" value={batting.strikeRate.toFixed(2)} />
              <SummaryRow label="Not Out" value={batting.notOuts} />
              <SummaryRow label="Fours" value={batting.fours} />
              <SummaryRow label="Sixes" value={batting.sixes} />
              <SummaryRow label="50s" value={batting.fifties} />
              <SummaryRow label="100s" value={batting.hundreds} />
            </tbody>
          </table>
        </section>

        {/* Bowling Career Summary */}
        <section className="overflow-hidden rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
          <CardHeader title="Bowling Career Summary" />
          <table className="w-full text-left">
            <thead>
              <tr className="border-t border-[#E2E8F0] text-[11.5px] font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                <th className="py-2 pl-4 pr-2" />
                <th className="py-2 pl-2 pr-4 text-right">T20</th>
              </tr>
            </thead>
            <tbody>
              <SummaryRow label="Matches" value={profile.matchesPlayed} />
              <SummaryRow label="Innings" value={bowling.innings} />
              <SummaryRow label="Balls" value={bowling.legalBalls} />
              <SummaryRow label="Overs" value={bowling.overs} />
              <SummaryRow label="Runs" value={bowling.runsConceded} />
              <SummaryRow label="Wickets" value={bowling.wickets} bold />
              <SummaryRow label="Best" value={bowling.bestFigures} />
              <SummaryRow
                label="Avg"
                value={bowling.average !== null ? bowling.average.toFixed(2) : "—"}
              />
              <SummaryRow label="Eco" value={bowling.economy.toFixed(2)} />
              <SummaryRow label="Dots" value={bowling.dots} />
              <SummaryRow label="3W" value={bowling.threeWickets} />
              <SummaryRow label="5W" value={bowling.fiveWickets} />
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
