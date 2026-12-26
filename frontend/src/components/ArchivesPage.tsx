import { useMemo, useState } from "react";
import { Eye, Search, Trophy } from "lucide-react";
import { formatViewCount } from "../utils/formatViews";
import type { MatchSummary } from "../types";
import { TeamFlag } from "./TeamAssets";

interface ArchivesPageProps {
  allMatches: MatchSummary[];
  loading: boolean;
  onOpenMatch: (matchId: string, tab: "report" | "live" | "graphs") => void;
}

export function ArchivesPage({ allMatches, loading, onOpenMatch }: ArchivesPageProps) {
  const [teamFilter, setTeamFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  const completed = useMemo(
    () => allMatches.filter((m) => m.status === "completed"),
    [allMatches],
  );

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    for (const m of completed) {
      set.add(m.teamA);
      set.add(m.teamB);
    }
    return Array.from(set).sort();
  }, [completed]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return completed.filter((m) => {
      if (teamFilter !== "ALL" && m.teamA !== teamFilter && m.teamB !== teamFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.teamA.toLowerCase().includes(q) ||
        m.teamB.toLowerCase().includes(q) ||
        (m.result ?? "").toLowerCase().includes(q) ||
        (m.venue ?? "").toLowerCase().includes(q)
      );
    });
  }, [completed, teamFilter, search]);

  return (
    <div className="space-y-0 divide-y divide-[#D5DAE0] dark:divide-[#30363D] sm:space-y-1.5 sm:divide-y-0">
      {/* Header & Filters */}
      <section className="editorial-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 dark:border-[#30363D]">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h1 className="text-[16px] font-black tracking-tight text-[#111827] dark:text-[#F8FAFC]">
              Match Archives
            </h1>
            <span className="text-xs font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              · {filtered.length} of {completed.length} completed
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team, match #, venue…"
              aria-label="Search archived matches"
              className="w-full rounded-none border border-[#CBD5E1] bg-white py-1.5 pl-8 pr-3 text-xs text-[#111827] placeholder-[#94A3B8] focus:border-[#DC2626] focus:outline-none dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:focus:border-[#EF4444]"
            />
          </div>
        </div>

        {availableTeams.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto px-4 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {["ALL", ...availableTeams].map((code) => {
              const active = teamFilter === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTeamFilter(code)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-none border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? "border-[#DC2626] bg-[#DC2626] text-white dark:border-[#EF4444] dark:bg-[#EF4444]"
                      : "border-[#D5DAE0] bg-white text-[#475569] hover:border-[#DC2626] hover:text-[#111827] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#CBD5E1] dark:hover:border-[#EF4444] dark:hover:text-white"
                  }`}
                >
                  {code !== "ALL" && <TeamFlag team={code} size={14} />}
                  <span>{code === "ALL" ? "All Teams" : code}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Matches Grid */}
      {loading && completed.length === 0 ? (
        <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading archives">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="editorial-card overflow-hidden p-4">
              <div className="space-y-3">
                <div className="flex justify-between">
                  <div className="skeleton-shimmer h-3 w-20" />
                  <div className="skeleton-shimmer h-3 w-12" />
                </div>
                <div className="skeleton-shimmer h-5 w-3/4" />
                <div className="skeleton-shimmer h-5 w-2/3" />
                <div className="skeleton-shimmer h-3.5 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <section className="editorial-card p-10 text-center">
          <Trophy className="mx-auto h-7 w-7 text-[#94A3B8]" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
            No completed matches found
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {completed.length === 0
              ? "Matches are archived automatically as soon as they finish."
              : "Try clearing the search or team filter."}
          </p>
        </section>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((m) => {
            const s1 = m.inningsScores?.find((s) => s.innings === 1);
            const s2 = m.inningsScores?.find((s) => s.innings === 2);
            const matchNum = m.id.replace("demo-match-", "Match #");
            return (
              <article
                key={m.id}
                className="editorial-card flex flex-col justify-between overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => onOpenMatch(m.id, "report")}
                  className="flex-1 p-4 text-left transition hover:bg-[#EBEDF0]/70 dark:hover:bg-[#21262D]/60"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#64748B] dark:text-[#94A3B8]">
                      {matchNum} · T{m.oversLimit ?? 20}
                    </span>
                    <span className="bg-[#15803D] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white dark:bg-[#10B981] dark:text-[#0D1117]">
                      Result
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <TeamFlag team={m.teamA} size={24} />
                        <span className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                          {m.teamA}
                        </span>
                      </div>
                      <span className="text-sm font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {s1 ? `${s1.runs}/${s1.wickets}` : "—"}{" "}
                        {s1 && (
                          <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                            ({s1.overs})
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <TeamFlag team={m.teamB} size={24} />
                        <span className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                          {m.teamB}
                        </span>
                      </div>
                      <span className="text-sm font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {s2 ? `${s2.runs}/${s2.wickets}` : "—"}{" "}
                        {s2 && (
                          <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                            ({s2.overs})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-xs font-bold text-[#15803D] dark:text-[#10B981]">
                    {m.result ?? "Completed"}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    <span className="truncate">{m.venue ?? m.title}</span>
                    {m.completedAt && (
                      <span className="shrink-0 tabular-nums">
                        {new Date(m.completedAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#ECEFF3] px-4 py-2 text-[10.5px] font-bold uppercase tracking-wider text-[#475569] dark:border-[#30363D] dark:bg-[#0D1117]/60 dark:text-[#94A3B8]">
                  <span
                    className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]"
                    title={`${(m.viewCount ?? 0).toLocaleString()} views`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatViewCount(m.viewCount)}
                  </span>
                  <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenMatch(m.id, "report")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Report & Awards
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMatch(m.id, "live")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Scorecard
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMatch(m.id, "graphs")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Graphs
                  </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
