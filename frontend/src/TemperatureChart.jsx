import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatTime, formatTimestamp, formatValue } from "./telemetry";

export default function TemperatureChart({ history, mode, onChange, hasError }) {
  const isAverage = mode === "minute";
  const points = (history ?? [])
    .map((row) => ({ time: Date.parse(row.timestamp), value: isAverage ? row.average : row.value }))
    .reverse();
  const tickStep = Math.max(1, Math.ceil(points.length / 6));
  const ticks = points.filter((_, index) => index % tickStep === 0).map((point) => point.time);

  return (
    <section className="panel chart-panel" aria-labelledby="chart-title">
      <div className="panel-header">
        <div>
          <h2 id="chart-title">Histórico de temperatura</h2>
          <p>{isAverage ? "Até 30 minutos com leituras do sensor S01" : "Até 30 leituras recentes do sensor S01"}</p>
        </div>
        <span className="chart-key">Alerta acima de 850 °C</span>
      </div>
      <div className="chart-modes" role="group" aria-label="Visualização do histórico de temperatura">
        <button type="button" aria-pressed={!isAverage} onClick={() => onChange("raw")}>Leituras individuais</button>
        <button type="button" aria-pressed={isAverage} onClick={() => onChange("minute")}>Média por minuto</button>
      </div>
      {points.length ? (
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={points} margin={{ top: 12, right: 16, bottom: 6, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#34485a" />
              <XAxis
                dataKey="time"
                type="number"
                domain={["dataMin", "dataMax"]}
                ticks={ticks}
                tickFormatter={formatTime}
                tick={{ fill: "#aabccc", fontSize: 12 }}
                minTickGap={35}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 1000]}
                ticks={[0, 250, 500, 850, 1000]}
                unit=" °C"
                tick={{ fill: "#aabccc", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={67}
              />
              <ReferenceLine y={850} stroke="#ffc65a" strokeDasharray="6 5" />
              <Tooltip
                contentStyle={{ background: "#213142", borderColor: "#526779", color: "#eef4fa" }}
                labelFormatter={formatTimestamp}
                formatter={(value) => [`${formatValue(value)} °C`, isAverage ? "Média do minuto" : "Temperatura"]}
              />
              <Line
                type="linear"
                dataKey="value"
                stroke="#58ccf5"
                strokeWidth={2.5}
                dot={{ r: 2.5, fill: "#58ccf5", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="empty chart-empty" role="status">
          {history === null && hasError
            ? "Histórico indisponível até a conexão voltar."
            : history === null
              ? "Carregando histórico…"
              : "Sem leituras de temperatura no período."}
        </p>
      )}
    </section>
  );
}
