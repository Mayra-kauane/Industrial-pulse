import { lazy, Suspense, useState } from "react";
import { DEFAULT_READINGS_QUERY } from "./api/telemetry";
import { DashboardHeader, DashboardOverview } from "./components/DashboardOverview";
import { ReadingsTable } from "./components/ReadingsTable";
import { SensorGrid } from "./components/SensorGrid";
import { useTelemetry } from "./hooks/useTelemetry";
import type { HistoryMode, Reading, SensorId } from "./types";

const TemperatureChart = lazy(() => import("./components/TemperatureChart"));

export default function App() {
  const [query, setQuery] = useState(DEFAULT_READINGS_QUERY);
  const [historyMode, setHistoryMode] = useState<HistoryMode>("raw");
  const { data, error } = useTelemetry(query, historyMode);
  const readings = new Map<SensorId, Reading>(data?.latest.map((row) => [row.sensor_id, row]));

  return (
    <>
      <DashboardHeader status={error ? "offline" : data ? "online" : "connecting"} />
      <main className="shell dashboard">
        <DashboardOverview readings={readings} updatedAt={data?.updatedAt} error={error} />
        {!data && !error && <p className="loading" role="status">Carregando dados dos sensores…</p>}
        <SensorGrid readings={readings} />
        <Suspense fallback={<section className="panel empty chart-empty">Carregando gráfico…</section>}>
          <TemperatureChart
            history={data?.historyMode === historyMode ? data.history : null}
            mode={historyMode}
            onChange={setHistoryMode}
            hasError={Boolean(error)}
          />
        </Suspense>
        <ReadingsTable
          rows={data?.query === query ? data.rows : null}
          onApply={setQuery}
          hasError={Boolean(error)}
        />
      </main>
    </>
  );
}
