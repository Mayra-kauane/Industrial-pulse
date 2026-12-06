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

export default function TemperatureChart({ history }) {
  const points = history
    .map((row) => ({ time: Date.parse(row.timestamp), value: row.value }))
    .reverse();
  const tickStep = Math.max(1, Math.ceil(points.length / 6));
  const ticks = points.filter((_, index) => index % tickStep === 0).map((point) => point.time);

  return (
    <section className="panel chart-panel" aria-labelledby="chart-title">
      <div className="panel-header">
        <div>
          <h2 id="chart-title">Histórico de temperatura</h2>
          <p>Até 30 leituras recentes do sensor S01</p>
        </div>
        <span className="chart-key">Alerta acima de 850 °C</span>
      </div>
      {points.length ? (
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={points} margin={{ top: 12, right: 16, bottom: 6, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e6edf2" />
              <XAxis
                dataKey="time"
                type="number"
                domain={["dataMin", "dataMax"]}
                ticks={ticks}
                tickFormatter={formatTime}
                tick={{ fill: "#53677a", fontSize: 12 }}
                minTickGap={35}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 1000]}
                ticks={[0, 250, 500, 750, 1000]}
                unit=" °C"
                tick={{ fill: "#53677a", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={67}
              />
              <ReferenceLine y={850} stroke="#a35b0c" strokeDasharray="6 5" />
              <Tooltip labelFormatter={formatTimestamp} formatter={(value) => [`${formatValue(value)} °C`, "Temperatura"]} />
              <Line
                type="linear"
                dataKey="value"
                stroke="#007c71"
                strokeWidth={2.5}
                dot={{ r: 2.5, fill: "#007c71", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="empty chart-empty">Aguardando leituras de temperatura.</p>
      )}
    </section>
  );
}
