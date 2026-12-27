export function ScorecardTable({ match }) {
  if (!match) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
        Loading scorecard…
      </div>
    );
  }

  const inningsList = [1, 2].filter(
    (num) => match.innings?.[num]?.batters?.length > 0 || num === match.currentInnings
  );

  return (
    <div className="space-y-4">
      {match.summaries?.length > 0 ? (
        <section aria-label="Innings summaries" className="space-y-2.5">
          {match.summaries.map((sum) => (
            <div
              key={`${sum.cycle}-${sum.innings}`}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-emerald-300">
                  Innings {sum.innings} Summary · {sum.battingTeam}
                </h3>
                <span className="text-[10px] uppercase tracking-wider text-emerald-400/80">
                  {sum.source}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-200">{sum.headline}</p>
              <ul className="mt-2 space-y-1 text-xs text-slate-300 list-disc list-inside">
                {sum.highlights?.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      {inningsList.map((num) => {
        const inn = match.innings[num];
        return (
          <section
            key={num}
            aria-label={`Innings ${num} Scorecard`}
            className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden"
          >
            <div className="flex items-center justify-between bg-slate-900 px-3.5 py-2.5 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-white">
                {inn.team} · Innings {num}
              </h3>
              <span className="text-sm font-bold text-emerald-300 tabular-nums">
                {inn.runs}/{inn.wickets} ({inn.overs} ov)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="px-3.5 py-2">Batter</th>
                    <th className="px-2 py-2 text-right">R</th>
                    <th className="px-2 py-2 text-right">B</th>
                    <th className="px-2 py-2 text-right">4s</th>
                    <th className="px-2 py-2 text-right">6s</th>
                    <th className="px-3.5 py-2 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {inn.batters.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3.5 py-3 text-slate-500">
                        Innings not started yet.
                      </td>
                    </tr>
                  ) : (
                    inn.batters.map((b) => (
                      <tr key={b.name} className="hover:bg-slate-800/30">
                        <td className="px-3.5 py-2">
                          <div className="font-medium text-slate-100">{b.name}</div>
                          <div className="text-[11px] text-slate-400">{b.dismissal}</div>
                        </td>
                        <td className="px-2 py-2 text-right font-semibold text-white">{b.runs}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{b.balls}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{b.fours}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{b.sixes}</td>
                        <td className="px-3.5 py-2 text-right text-slate-300">{b.strikeRate}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-3.5 py-2 bg-slate-950/40 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap justify-between gap-2">
              <span>
                Extras: <strong className="text-slate-200">{inn.extras?.total ?? 0}</strong> (wd{' '}
                {inn.extras?.wides ?? 0}, nb {inn.extras?.noballs ?? 0}, b {inn.extras?.byes ?? 0},
                lb {inn.extras?.legbyes ?? 0})
              </span>
              <span>CRR: {inn.runRate?.toFixed(2)}</span>
            </div>

            {inn.bowlers.length > 0 ? (
              <div className="overflow-x-auto border-t border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3.5 py-2">Bowler</th>
                      <th className="px-2 py-2 text-right">O</th>
                      <th className="px-2 py-2 text-right">M</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">W</th>
                      <th className="px-3.5 py-2 text-right">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 tabular-nums">
                    {inn.bowlers.map((bw) => (
                      <tr key={bw.name}>
                        <td className="px-3.5 py-2 font-medium text-slate-200">{bw.name}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{bw.overs}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{bw.maidens}</td>
                        <td className="px-2 py-2 text-right text-slate-300">{bw.runs}</td>
                        <td className="px-2 py-2 text-right font-semibold text-amber-300">
                          {bw.wickets}
                        </td>
                        <td className="px-3.5 py-2 text-right text-slate-300">{bw.economy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
