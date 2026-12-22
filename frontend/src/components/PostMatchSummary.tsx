import { Award, History, Trophy } from "lucide-react";
import type { PostMatchReport } from "../types";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

interface PostMatchSummaryProps {
  report: PostMatchReport | null;
  loading: boolean;
  error?: string | null;
  isLiveMatch?: boolean;
}

export function PostMatchSummary({
  report,
  loading,
  error,
  isLiveMatch = false,
}: PostMatchSummaryProps) {
  if (loading && !report) {
    return (
      <div className="space-y-2.5" aria-busy="true">
        <div className="editorial-card h-36 animate-pulse" />
        <div className="editorial-card h-32 animate-pulse" />
        <div className="editorial-card h-56 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <section className="editorial-card p-6 text-center">
        <p className="text-sm font-semibold text-[#B91C1C] dark:text-[#EF4444]">{error}</p>
      </section>
    );
  }

  if (!report) {
    return (
      <section className="editorial-card p-8 text-center">
        <Trophy
          className="mx-auto h-7 w-7 text-[#64748B] dark:text-[#94A3B8]"
          aria-hidden="true"
        />
        <p className="mt-2.5 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
          {isLiveMatch ? "Match in progress" : "Post-match report unavailable"}
        </p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-[#64748B] dark:text-[#94A3B8]">
          {isLiveMatch
            ? "Player of the Match, awards, match records, and final summary are calculated automatically as soon as the final ball is bowled."
            : "No completed match report has been stored for this match yet."}
        </p>
      </section>
    );
  }

  const { result, playerOfTheMatch: potm, awards, records, historicalRecords, summary } = report;

  return (
    <div className="space-y-2.5">
      {/* 1. MATCH RESULT (Highest visual priority) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Match Result
            </h2>
          </div>
          <span className="text-[11px] font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {report.oversLimit}-over T20 · Loop #{report.loopCount}
          </span>
        </div>

        <div className="px-4 py-4">
          <p className="text-xl font-black leading-tight tracking-tight text-[#111827] dark:text-[#F8FAFC] sm:text-2xl">
            {result.summary}
          </p>

          <div className="mt-3.5 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-3.5 dark:border-[#30363D] sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-[#E2E8F0] dark:sm:divide-[#30363D]">
            {[result.teamA, result.teamB].map((side, idx) => {
              const isWinner = result.winner === side.team;
              return (
                <div
                  key={side.team}
                  className={`flex items-center justify-between gap-3 ${
                    idx === 0 ? "sm:pr-4" : "sm:pl-4"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <TeamFlag team={side.team} size={30} />
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                        <span>{side.team}</span>
                        {isWinner && (
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[#15803D] dark:text-[#10B981]">
                            Winner
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        Inn {side.innings} · RR {side.runRate.toFixed(2)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-xl font-black leading-none text-[#111827] dark:text-[#F8FAFC]">
                      {side.runs}/{side.wickets}
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      ({side.overs} ov)
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <dl className="mt-3.5 grid grid-cols-2 gap-y-2 border-t border-[#E2E8F0] pt-3 text-xs dark:border-[#30363D] sm:grid-cols-4">
            {[
              { label: "Boundaries", value: `${result.totals.fours} × 4s` },
              { label: "Sixes", value: `${result.totals.sixes} × 6s` },
              { label: "Wickets", value: String(result.totals.wickets) },
              { label: "Extras", value: String(result.totals.extras) },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                  {item.label}
                </dt>
                <dd className="mt-0.5 font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 2. PLAYER OF THE MATCH */}
      {potm && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
              <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
                Player of the Match
              </h3>
            </div>
            <span className="text-[11px] font-bold tabular-nums text-[#475569] dark:text-[#94A3B8]">
              Impact {potm.impactScore.toFixed(1)}
            </span>
          </div>

          <div className="flex flex-col gap-3.5 px-4 py-4 sm:flex-row sm:items-start">
            <PlayerAvatar team={potm.team} name={potm.name} size={68} shape="square" />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
                  {potm.name}
                </h4>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#475569] dark:text-[#94A3B8]">
                  <TeamFlag team={potm.team} size={14} />
                  {potm.team}
                </span>
              </div>

              <p className="mt-1 text-xs leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
                {potm.reason}
              </p>

              <div className="mt-3 grid gap-2 border-t border-[#E2E8F0] pt-2.5 text-xs dark:border-[#30363D] sm:grid-cols-2">
                {potm.batting && (potm.batting.runs > 0 || potm.batting.ballsFaced > 0) && (
                  <div className="tabular-nums">
                    <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                      Batting
                    </span>
                    <p className="mt-0.5 font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {potm.batting.runs}
                      {potm.batting.out ? "" : "*"} ({potm.batting.ballsFaced}){" "}
                      <span className="font-normal text-[#475569] dark:text-[#94A3B8]">
                        · SR {potm.batting.strikeRate.toFixed(1)} · {potm.batting.fours}×4,{" "}
                        {potm.batting.sixes}×6
                      </span>
                    </p>
                  </div>
                )}

                {potm.bowling && potm.bowling.legalBalls > 0 && (
                  <div className="tabular-nums">
                    <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                      Bowling
                    </span>
                    <p className="mt-0.5 font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {potm.bowling.wickets}/{potm.bowling.runsConceded}{" "}
                      <span className="font-normal text-[#475569] dark:text-[#94A3B8]">
                        ({potm.bowling.overs} ov · Econ {potm.bowling.economy.toFixed(2)}
                        {potm.bowling.maidens > 0 ? ` · ${potm.bowling.maidens}M` : ""})
                      </span>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. POST-MATCH SUMMARY (AI or Deterministic Factual) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
          <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
            Match Summary
          </h3>
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
            {summary.source === "ai" ? "AI-generated" : "Factual recap"}
          </span>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-[13px] leading-relaxed text-[#111827] dark:text-[#E2E8F0]">
            {summary.text}
          </p>
          {summary.highlights.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-[#E2E8F0] pt-3 text-xs leading-snug text-[#475569] dark:border-[#30363D] dark:text-[#CBD5E1]">
              {summary.highlights.map((item, idx) => (
                <li key={idx} className="flex gap-2">
                  <span
                    className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#DC2626] dark:bg-[#EF4444]"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 4. MATCH AWARDS */}
      {awards.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Match Awards
            </h3>
          </div>
          <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {awards.map((award) => (
              <li
                key={award.id}
                className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#111827] dark:text-[#F8FAFC]">
                    {award.title}
                    {award.tied && (
                      <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                        Tied
                      </span>
                    )}
                  </p>
                  {award.subtitle && (
                    <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                      {award.subtitle}
                    </p>
                  )}
                </div>

                <div className="text-left sm:text-right">
                  {award.winners.map((w) => (
                    <div key={`${w.team}-${w.name}`} className="text-xs">
                      <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">{w.name}</span>{" "}
                      <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        ({w.team})
                      </span>{" "}
                      <span className="font-extrabold tabular-nums text-[#DC2626] dark:text-[#EF4444]">
                        {w.valueLabel}
                      </span>
                      <p className="text-[10.5px] tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {w.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 5. MATCH RECORDS & HIGHLIGHTS (Single-match scope) */}
      {records.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Match Highlights & Key Figures
            </h3>
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
              This Match
            </span>
          </div>
          <dl className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <dt className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                  {rec.label}
                </dt>
                <dd className="text-left sm:text-right">
                  <span className="text-xs font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                    {rec.value}
                  </span>
                  <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">{rec.detail}</p>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* 6. HISTORICAL COMPARISON (Strictly verified against stored matches) */}
      {historicalRecords.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
            <div className="flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-[#475569] dark:text-[#94A3B8]" aria-hidden="true" />
              <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
                Historical Comparison
              </h3>
            </div>
            <span className="text-[10.5px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {report.historicalBaselineCount} prior completed
            </span>
          </div>
          <dl className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {historicalRecords.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <dt className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
                  {rec.label}
                  {rec.isNewRecord && (
                    <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-[#15803D] dark:text-[#10B981]">
                      New High
                    </span>
                  )}
                </dt>
                <dd className="text-left sm:text-right">
                  <span className="text-xs font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                    {rec.value}
                  </span>
                  <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">{rec.detail}</p>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
