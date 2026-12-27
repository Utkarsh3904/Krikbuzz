import { useEffect, useState } from 'react';

function SummaryBlock({ summaries, label }) {
  return (
    <section aria-label={label} className="space-y-2">
      {summaries.map((sum) => (
        <div
          key={`${sum.cycle}-${sum.innings}`}
          className="rounded-lg border border-[#E5E7EB] bg-white p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0B6E4F]">
              Innings {sum.innings} Summary · {sum.battingTeam}
            </h3>
          </div>
          <p className="mt-1 text-sm font-medium text-[#1A1D21]">{sum.headline}</p>
          <ul className="mt-2 space-y-1 text-xs text-[#6B7280] list-disc list-inside">
            {sum.highlights?.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export function ScorecardTable({ match, previousSummaries = [], loading = false }) {
  const [selectedInnings, setSelectedInnings] = useState(1);
  const [showPreviousSummaries, setShowPreviousSummaries] = useState(false);

  useEffect(() => {
    if (match?.currentInnings) {
      setSelectedInnings(match.currentInnings);
    }
  }, [match?.currentInnings, match?.cycle]);

  if (loading && !match) {
    return (
      <div className="space-y-3" aria-label="Loading scorecard">
        <div className="h-44 rounded-lg border border-[#E5E7EB] bg-white animate-pulse" />
        <div className="h-36 rounded-lg border border-[#E5E7EB] bg-white animate-pulse" />
      </div>
    );
  }

  if (!match) {
    return (
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-6 text-center text-sm text-[#6B7280]">
        Scorecard is currently unavailable.
      </div>
    );
  }

  const currentSummaries = (match.summaries || []).filter((s) => s.cycle === match.cycle);
  const inn = match.innings?.[selectedInnings];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Select innings"
        className="grid grid-cols-2 rounded-lg border border-[#E5E7EB] bg-white p-1"
      >
        {[1, 2].map((num) => {
          const team = match.innings?.[num]?.team || `Innings ${num}`;
          const score = match.innings?.[num];
          const active = selectedInnings === num;
          return (
            <button
              key={num}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedInnings(num)}
              className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-semibold transition ${
                active ? 'bg-[#0B6E4F] text-white' : 'text-[#6B7280] hover:text-[#1A1D21]'
              }`}
            >
              <span>{team}</span>
              {score ? (
                <span className="ml-1.5 tabular-nums opacity-90">
                  {score.runs}/{score.wickets}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        role="tablist"
        aria-label="Select innings"
        className="grid grid-cols-2 rounded-lg border border-[#E5E7EB] bg-white p-1"
      >
        {[1, 2].map((num) => {
          const team = match.innings?.[num]?.team || `Innings ${num}`;
          const score = match.innings?.[num];
          const active = selectedInnings === num;
          return (
            <button
              key={num}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedInnings(num)}
              className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-[#0B6E4F] text-white'
                  : 'text-[#6B7280] hover:text-[#1A1D21]'
              }`}
            >
              <span>{team}</span>
              {score ? (
                <span className="ml-1.5 tabular-nums opacity-90">
                  {score.runs}/{score.wickets}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {currentSummaries.length > 0 ? (
        <SummaryBlock summaries={currentSummaries} label="Innings summaries" />
      ) : null}

      {inn ? (
        <section
          aria-label={`Innings ${selectedInnings} Scorecard`}
          className="rounded-lg border border-[#E5E7EB] bg-white overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB]">
            <h3 className="text-sm font-bold text-[#1A1D21]">
              {inn.team} · Innings {selectedInnings}
            </h3>
            <span className="font-score text-lg font-bold text-[#0B6E4F]">
              {inn.runs}/{inn.wickets} ({inn.overs} ov)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F6F7] text-[#6B7280] uppercase text-[11px] border-b border-[#E5E7EB]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Batter</th>
                  <th className="px-2 py-2.5 text-right font-semibold">R</th>
                  <th className="px-2 py-2.5 text-right font-semibold">B</th>
                  <th className="px-2 py-2.5 text-right font-semibold">4s</th>
                  <th className="px-2 py-2.5 text-right font-semibold">6s</th>
                  <th className="px-4 py-2.5 text-right font-semibold">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                {inn.batters.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-4 text-[#6B7280]">
                      Innings has not started yet.
                    </td>
                  </tr>
                ) : (
                  inn.batters.map((b) => (
                    <tr key={b.name}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#1A1D21]">{b.name}</div>
                        <div className="text-[11px] text-[#6B7280]">{b.dismissal}</div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-bold text-[#1A1D21]">{b.runs}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{b.balls}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{b.fours}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{b.sixes}</td>
                      <td className="px-4 py-2.5 text-right text-[#6B7280]">{b.strikeRate}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 bg-[#F5F6F7] border-t border-[#E5E7EB] text-xs text-[#6B7280] flex flex-wrap justify-between gap-2">
            <span>
              Extras <strong className="text-[#1A1D21]">{inn.extras?.total ?? 0}</strong> (wd{' '}
              {inn.extras?.wides ?? 0}, nb {inn.extras?.noballs ?? 0}, b {inn.extras?.byes ?? 0}, lb{' '}
              {inn.extras?.legbyes ?? 0})
            </span>
            <span className="tabular-nums">CRR {inn.runRate?.toFixed(2)}</span>
          </div>

          {inn.bowlers.length > 0 ? (
            <div className="overflow-x-auto border-t border-[#E5E7EB]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F6F7] text-[#6B7280] uppercase text-[11px] border-b border-[#E5E7EB]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Bowler</th>
                    <th className="px-2 py-2.5 text-right font-semibold">O</th>
                    <th className="px-2 py-2.5 text-right font-semibold">M</th>
                    <th className="px-2 py-2.5 text-right font-semibold">R</th>
                    <th className="px-2 py-2.5 text-right font-semibold">W</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] tabular-nums">
                  {inn.bowlers.map((bw) => (
                    <tr key={bw.name}>
                      <td className="px-4 py-2.5 font-semibold text-[#1A1D21]">{bw.name}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{bw.overs}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{bw.maidens}</td>
                      <td className="px-2 py-2.5 text-right text-[#6B7280]">{bw.runs}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-[#D92D20]">
                        {bw.wickets}
                      </td>
                      <td className="px-4 py-2.5 text-right text-[#6B7280]">{bw.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {previousSummaries.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={() => setShowPreviousSummaries((v) => !v)}
            aria-expanded={showPreviousSummaries}
            className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#6B7280] hover:text-[#1A1D21] flex items-center justify-between"
          >
            <span>Previous Match Summaries ({previousSummaries.length})</span>
            <span>{showPreviousSummaries ? 'Hide' : 'Show'}</span>
          </button>
          {showPreviousSummaries ? (
            <div className="mt-2 opacity-85">
              <SummaryBlock summaries={previousSummaries} label="Previous match summaries" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
