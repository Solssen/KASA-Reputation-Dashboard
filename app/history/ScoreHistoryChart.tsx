type HistoryPoint = {
  at: Date;
  score010: number;
};

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function clampScore(value: number) {
  return Math.max(0, Math.min(10, value));
}

export default function ScoreHistoryChart({
  title,
  points,
}: {
  title: string;
  points: HistoryPoint[];
}) {
  const ordered = [...points].sort((a, b) => a.at.getTime() - b.at.getTime());
  const latest = ordered[ordered.length - 1] ?? null;

  if (ordered.length === 0) {
    return (
      <article className="card history-chart-card">
        <h3>{title}</h3>
        <p className="small history-empty">No score history yet.</p>
      </article>
    );
  }

  const width = 760;
  const height = 220;
  const margin = { top: 16, right: 14, bottom: 32, left: 36 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;

  const minTs = ordered[0].at.getTime();
  const maxTs = ordered[ordered.length - 1].at.getTime();
  const spanTs = Math.max(1, maxTs - minTs);

  const x = (at: Date) =>
    margin.left + (spanTs === 0 ? innerWidth / 2 : ((at.getTime() - minTs) / spanTs) * innerWidth);
  const y = (score010: number) => margin.top + (1 - clampScore(score010) / 10) * innerHeight;

  const pathD = ordered
    .map((point, index) => `${index === 0 ? "M" : "L"} ${x(point.at).toFixed(2)} ${y(point.score010).toFixed(2)}`)
    .join(" ");

  const yTicks = [0, 5, 10];

  return (
    <article className="card history-chart-card">
      <div className="history-chart-head">
        <h3>{title}</h3>
        <div className="small">
          Latest: {latest ? `${latest.score010.toFixed(2)} / 10 (${formatDate(latest.at)})` : "-"}
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="history-chart-svg" role="img" aria-label={`${title} history`}>
        <line
          x1={margin.left}
          y1={margin.top}
          x2={margin.left}
          y2={margin.top + innerHeight}
          stroke="var(--border)"
          strokeWidth="1"
        />
        <line
          x1={margin.left}
          y1={margin.top + innerHeight}
          x2={margin.left + innerWidth}
          y2={margin.top + innerHeight}
          stroke="var(--border)"
          strokeWidth="1"
        />

        {yTicks.map((tick) => {
          const tickY = y(tick);
          return (
            <g key={tick}>
              <line x1={margin.left} y1={tickY} x2={margin.left + innerWidth} y2={tickY} stroke="var(--border)" strokeWidth="0.6" />
              <text x={margin.left - 8} y={tickY + 3} textAnchor="end" className="history-axis-text">
                {tick}
              </text>
            </g>
          );
        })}

        <path d={pathD} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />

        {ordered.map((point) => (
          <circle
            key={`${point.at.toISOString()}-${point.score010.toFixed(4)}`}
            cx={x(point.at)}
            cy={y(point.score010)}
            r="2.5"
            fill="var(--accent)"
          />
        ))}

        <text x={margin.left} y={height - 8} textAnchor="start" className="history-axis-text">
          {formatDate(ordered[0].at)}
        </text>
        <text x={margin.left + innerWidth} y={height - 8} textAnchor="end" className="history-axis-text">
          {formatDate(ordered[ordered.length - 1].at)}
        </text>
      </svg>
      <p className="small">X-axis: resolve/snapshot date | Y-axis: score (0-10) | Points: {ordered.length}</p>
    </article>
  );
}

