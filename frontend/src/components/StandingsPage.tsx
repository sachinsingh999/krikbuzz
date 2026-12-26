import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Trophy, X } from "lucide-react";
import { api } from "../api/client";
import type { SeasonSummary, TeamDetailsPayload, TeamStandingRow } from "../types";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

type SortKey = "rank" | "points" | "won" | "lost" | "played" | "nrr" | "winPct";

interface StandingsPageProps {
  liveStandings?: TeamStandingRow[] | null;
  liveSeasonId?: string | null;
  onOpenMatch: (matchId: string, tab?: "report" | "live") => void;
}

const FORM_STYLE: Record<"W" | "L" | "T" | "NR", string> = {
  W: "bg-[#15803D] text-white dark:bg-[#10B981] dark:text-[#0D1117]",
  L: "bg-[#DC2626] text-white dark:bg-[#EF4444] dark:text-white",
  T: "bg-[#64748B] text-white",
  NR: "bg-[#94A3B8] text-white dark:bg-[#475569]",
};

export function StandingsPage({ liveStandings, liveSeasonId, onOpenMatch }: StandingsPageProps) {
  const [season, setSeason] = useState<SeasonSummary | null>(null);
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>("");
  const [standings, setStandings] = useState<TeamStandingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("rank");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selectedTeam, setSelectedTeam] = useState<TeamDetailsPayload | null>(null);
  const [teamLoading, setTeamLoading] = useState(false);

  const load = useCallback(async (seasonId?: string) => {
    setLoading(true);
    try {
      const res = await api.getStandings(seasonId || undefined);
      setSeason(res.season);
      setSeasons(res.seasons);
      setStandings(res.standings);
      if (!seasonId) setSelectedSeasonId(res.season.id);
    } catch {
      // keep existing UI cleanly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Apply live WebSocket standings update automatically when viewing the active season.
  useEffect(() => {
    if (!liveStandings || liveStandings.length === 0) return;
    if (!season || (liveSeasonId && liveSeasonId !== season.id)) return;
    if (season.status === "active") {
      setStandings(liveStandings);
    }
  }, [liveStandings, liveSeasonId, season]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "rank" ? "asc" : "desc");
    }
  };

  const sortedRows = useMemo(() => {
    const copy = [...standings];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const diff = Number(av) - Number(bv);
      if (diff !== 0) return sortDir === "asc" ? diff : -diff;
      return a.rank - b.rank;
    });
    return copy;
  }, [standings, sortKey, sortDir]);

  const openTeam = async (code: string) => {
    setTeamLoading(true);
    try {
      const detail = await api.getTeamStandingDetails(code, season?.id);
      setSelectedTeam(detail);
    } finally {
      setTeamLoading(false);
    }
  };

  const SortHeader = ({ label, k, align = "right" }: { label: string; k: SortKey; align?: "left" | "right" }) => (
    <th className={`px-2.5 py-2.5 ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => handleSort(k)}
        className={`inline-flex items-center gap-0.5 text-[10.5px] font-bold uppercase tracking-wide transition hover:text-[#111827] dark:hover:text-white ${
          sortKey === k ? "text-[#DC2626] dark:text-[#EF4444]" : "text-[#64748B] dark:text-[#94A3B8]"
        }`}
      >
        <span>{label}</span>
        {sortKey === k &&
          (sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );

  return (
    <div className="space-y-0 divide-y divide-[#D5DAE0] dark:divide-[#30363D] sm:space-y-1.5 sm:divide-y-0">
      <section className="editorial-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <div>
              <h1 className="text-[16px] font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
                International T20 Points Table
              </h1>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Win 2 · Tie / NR 1 · Loss 0 · Cumulative NRR (all-out uses full overs) · Click any team for squad &amp; records
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {seasons.length > 0 && (
              <select
                aria-label="Select season"
                value={selectedSeasonId}
                onChange={(e) => {
                  setSelectedSeasonId(e.target.value);
                  void load(e.target.value);
                }}
                className="border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC]"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status === "active" ? "Active" : "Archived"})
                  </option>
                ))}
              </select>
            )}
            <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {standings.length} teams
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/70 dark:border-[#30363D] dark:bg-[#21262D]/50">
                <SortHeader label="#" k="rank" align="left" />
                <th className="px-2.5 py-2.5 text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  Team
                </th>
                <SortHeader label="M" k="played" />
                <SortHeader label="W" k="won" />
                <SortHeader label="L" k="lost" />
                <th className="px-2.5 py-2.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  T
                </th>
                <th className="px-2.5 py-2.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  NR
                </th>
                <SortHeader label="Pts" k="points" />
                <SortHeader label="NRR" k="nrr" />
                <SortHeader label="Win%" k="winPct" />
                <th className="px-2.5 py-2.5 text-center text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  Last 5
                </th>
                <th className="px-3 py-2.5 text-right text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  Streak
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              {loading && sortedRows.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} aria-hidden="true">
                    <td className="px-2.5 py-3">
                      <div className="skeleton-shimmer h-3.5 w-5" />
                    </td>
                    <td className="px-2.5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="skeleton-shimmer h-5 w-5 rounded-full" />
                        <div className="skeleton-shimmer h-3.5 w-28" />
                      </div>
                    </td>
                    <td colSpan={10} className="px-2.5 py-3">
                      <div className="skeleton-shimmer h-3.5 w-full" />
                    </td>
                  </tr>
                ))
              ) : (
                sortedRows.map((row) => {
                  const nrrFormatted = `${row.nrr >= 0 ? "+" : ""}${row.nrr.toFixed(3)}`;
                  return (
                    <tr
                      key={row.teamCode}
                      onClick={() => void openTeam(row.teamCode)}
                      className="cursor-pointer transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                    >
                      <td className="w-10 px-2.5 py-2.5 font-black tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {row.rank}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <TeamFlag team={row.teamCode} size={22} />
                          <div className="min-w-0">
                            <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                              {row.teamName}
                            </span>
                            <span className="ml-1.5 text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                              {row.teamCode}
                            </span>
                          </div>
                          <ChevronRight className="ml-auto hidden h-3.5 w-3.5 text-[#94A3B8] sm:block" />
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                        {row.played}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-[#15803D] dark:text-[#10B981]">
                        {row.won}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-[#DC2626] dark:text-[#EF4444]">
                        {row.lost}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-[#64748B]">
                        {row.tied}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-[#64748B]">
                        {row.noResult}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-[13px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {row.points}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-bold tabular-nums ${
                          row.nrr > 0
                            ? "text-[#15803D] dark:text-[#10B981]"
                            : row.nrr < 0
                              ? "text-[#DC2626] dark:text-[#EF4444]"
                              : "text-[#64748B]"
                        }`}
                      >
                        {nrrFormatted}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                        {row.played > 0 ? `${row.winPct.toFixed(1)}%` : "—"}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex items-center justify-center gap-1">
                          {row.lastFive.length === 0 ? (
                            <span className="text-[11px] text-[#94A3B8]">—</span>
                          ) : (
                            row.lastFive.map((tok, i) => (
                              <span
                                key={i}
                                className={`flex h-4 w-4 items-center justify-center text-[9.5px] font-black ${FORM_STYLE[tok]}`}
                              >
                                {tok === "NR" ? "N" : tok}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                        <span
                          className={
                            row.streak.type === "W"
                              ? "text-[#15803D] dark:text-[#10B981]"
                              : row.streak.type === "L"
                                ? "text-[#DC2626] dark:text-[#EF4444]"
                                : "text-[#64748B]"
                          }
                        >
                          {row.streak.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Team Details Modal */}
      {(teamLoading || selectedTeam) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B131E]/65 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedTeam(null);
          }}
        >
          <div className="editorial-card max-h-[88vh] w-full max-w-3xl overflow-y-auto">
            {teamLoading && !selectedTeam ? (
              <p className="p-10 text-center text-xs text-[#64748B]">Loading team profile…</p>
            ) : selectedTeam ? (
              <>
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 dark:border-[#30363D]">
                  <div className="flex items-center gap-3">
                    <TeamFlag team={selectedTeam.team.code} size={32} />
                    <div>
                      <h2 className="text-lg font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
                        {selectedTeam.team.name}
                      </h2>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {selectedTeam.team.membership === "full" ? "ICC Full Member" : "Associate Nation"} · Captain: {selectedTeam.team.captain}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTeam(null)}
                    aria-label="Close team details"
                    className="p-1 text-[#64748B] hover:text-[#111827] dark:hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="space-y-4 p-5">
                  {/* KPI Strip */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">Win %</p>
                      <p className="mt-1 text-lg font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {selectedTeam.standing && selectedTeam.standing.played > 0
                          ? `${selectedTeam.standing.winPct.toFixed(1)}%`
                          : "—"}
                      </p>
                    </div>
                    <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">Highest Total</p>
                      <p className="mt-1 text-lg font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {selectedTeam.highestTotal
                          ? `${selectedTeam.highestTotal.runs}/${selectedTeam.highestTotal.wickets}`
                          : "—"}
                      </p>
                      {selectedTeam.highestTotal && (
                        <p className="text-[10.5px] text-[#64748B]">vs {selectedTeam.highestTotal.vs}</p>
                      )}
                    </div>
                    <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">Top Run Scorer</p>
                      {selectedTeam.leadingRunScorer ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          <PlayerAvatar
                            team={selectedTeam.team.code}
                            name={selectedTeam.leadingRunScorer.name}
                            shape="circle"
                            className="h-6 w-6 sm:h-7 sm:w-7"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-[#111827] dark:text-[#F8FAFC]">
                              {selectedTeam.leadingRunScorer.name}
                            </p>
                            <p className="text-[10.5px] tabular-nums text-[#64748B]">
                              {selectedTeam.leadingRunScorer.runs} runs ({selectedTeam.leadingRunScorer.balls}b)
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 text-sm font-black text-[#111827] dark:text-[#F8FAFC]">—</p>
                      )}
                    </div>
                    <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">Top Wicket Taker</p>
                      {selectedTeam.leadingWicketTaker ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          <PlayerAvatar
                            team={selectedTeam.team.code}
                            name={selectedTeam.leadingWicketTaker.name}
                            shape="circle"
                            className="h-6 w-6 sm:h-7 sm:w-7"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-[#111827] dark:text-[#F8FAFC]">
                              {selectedTeam.leadingWicketTaker.name}
                            </p>
                            <p className="text-[10.5px] tabular-nums text-[#64748B]">
                              {selectedTeam.leadingWicketTaker.wickets} wkts ({selectedTeam.leadingWicketTaker.runs}r)
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 text-sm font-black text-[#111827] dark:text-[#F8FAFC]">—</p>
                      )}
                    </div>
                  </div>

                  {/* Squad */}
                  <div>
                    <h3 className="border-b border-[#E2E8F0] pb-1.5 text-xs font-extrabold uppercase tracking-wider text-[#DC2626] dark:border-[#30363D] dark:text-[#EF4444]">
                      Squad ({selectedTeam.team.players.length})
                    </h3>
                    <div className="mt-2 grid grid-cols-1 gap-x-4 divide-y divide-[#E2E8F0] text-xs sm:grid-cols-2 dark:divide-[#30363D]">
                      {selectedTeam.team.players.map((pl) => (
                        <div key={pl.id ?? pl.name} className="flex items-center justify-between gap-2 py-1.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <PlayerAvatar
                              playerId={pl.id}
                              team={selectedTeam.team.code}
                              name={pl.name}
                              imageUrl={pl.imageUrl}
                              shape="circle"
                              className="h-6 w-6 sm:h-7 sm:w-7"
                            />
                            <span className="truncate font-semibold text-[#111827] dark:text-[#F8FAFC]">
                              {pl.battingOrder}. {pl.name}
                              {pl.isCaptain ? " (C)" : ""}
                              {pl.isWicketkeeper ? " (WK)" : ""}
                            </span>
                          </div>
                          <span className="shrink-0 text-[10.5px] uppercase text-[#64748B]">{pl.role}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Match History */}
                  <div>
                    <h3 className="border-b border-[#E2E8F0] pb-1.5 text-xs font-extrabold uppercase tracking-wider text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                      Recent Match History ({selectedTeam.matchHistory.length})
                    </h3>
                    {selectedTeam.matchHistory.length === 0 ? (
                      <p className="py-4 text-xs text-[#64748B]">No completed matches recorded yet.</p>
                    ) : (
                      <ul className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#30363D]">
                        {selectedTeam.matchHistory.slice(0, 10).map((m) => (
                          <li key={m.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTeam(null);
                                onOpenMatch(m.id, "report");
                              }}
                              className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                            >
                              <div>
                                <p className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                                  {m.teamA} vs {m.teamB}
                                </p>
                                <p className="text-[11px] font-semibold text-[#15803D] dark:text-[#10B981]">
                                  {m.result ?? m.status}
                                </p>
                              </div>
                              <span className="tabular-nums text-[11px] text-[#64748B]">
                                {m.inn1} · {m.inn2}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
