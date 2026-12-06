import { lazy, Suspense, useState } from "react";
import {
  LEVEL_CLASSES,
  LEVELS,
  SENSORS,
  formatTime,
  formatTimestamp,
  formatValue,
  useTelemetry,
} from "./telemetry";

const TemperatureChart = lazy(() => import("./TemperatureChart.jsx"));

const EMPTY_FILTERS = { sensor: "", level: "", from: "", to: "" };
const COLUMNS = [
  ["timestamp", "Horário"],
  ["sensor_id", "Sensor"],
  ["value", "Leitura"],
  ["alert_level", "Nível de alerta"],
];

function compareValues(left, right) {
  if (typeof left !== typeof right) return typeof left < typeof right ? -1 : 1;
  if (typeof left === "number") return left - right;
  return String(left).localeCompare(String(right), "pt-BR", { numeric: true });
}

function AlertBadge({ level }) {
  return <span className={`badge ${LEVEL_CLASSES[level]}`}>{level}</span>;
}

function SensorCard({ sensor, reading }) {
  const level = reading ? LEVEL_CLASSES[reading.alert_level] : "unknown";
  const textValue = reading ? formatValue(reading.value) : "—";
  const isText = typeof reading?.value !== "number";

  return (
    <article className={`sensor-card ${level}`}>
      <span className="sensor-id">{sensor.id}</span>
      <h3>{sensor.name}</h3>
      <div className={`sensor-value${isText ? " text-value" : ""}`}>
        {textValue} {reading && sensor.unit && <small>{sensor.unit}</small>}
      </div>
      {sensor.max && (
        <div className="gauge">
          <meter
            aria-label={sensor.name}
            min={0}
            max={sensor.max}
            value={reading?.value ?? 0}
          />
          <span className="threshold" style={{ left: `${sensor.threshold / sensor.max * 100}%` }} />
        </div>
      )}
      <div className="sensor-status">
        {reading ? <AlertBadge level={reading.alert_level} /> : <span>Sem leitura</span>}
      </div>
    </article>
  );
}

function ReadingsTable({ data, query, onApply, isLoading, hasError }) {
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filterError, setFilterError] = useState("");
  const [sort, setSort] = useState({ key: "timestamp", direction: "descending" });
  const rows = data?.query === query ? data.rows : null;
  const sorted = [...(rows ?? [])].sort((left, right) => {
    let comparison;
    if (sort.key === "timestamp") {
      comparison = Date.parse(left.timestamp) - Date.parse(right.timestamp);
    } else if (sort.key === "alert_level") {
      comparison = LEVELS.indexOf(left.alert_level) - LEVELS.indexOf(right.alert_level);
    } else {
      comparison = compareValues(left[sort.key], right[sort.key]);
    }
    return sort.direction === "ascending" ? comparison : -comparison;
  });

  function apply(event) {
    event.preventDefault();
    if (draft.from && draft.to && new Date(draft.from) > new Date(draft.to)) {
      setFilterError("A data inicial deve ser anterior ou igual à data final.");
      return;
    }
    const query = new URLSearchParams({ limit: "100" });
    for (const [name, value] of Object.entries(draft)) {
      if (!value) continue;
      const date = name === "from" || name === "to";
      query.set(name, date ? new Date(value).toISOString() : value);
    }
    setFilterError("");
    onApply(query.toString());
  }

  function setField(event) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
    setFilterError("");
  }

  function clear() {
    setDraft(EMPTY_FILTERS);
    setFilterError("");
    onApply("limit=100");
  }

  function sortBy(key) {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === "ascending" ? "descending" : "ascending",
    }));
  }

  return (
    <section className="panel readings-panel" aria-labelledby="table-title">
      <div className="panel-header">
        <div>
          <h2 id="table-title">Histórico de leituras</h2>
          <p>Horários no fuso local. Até 100 leituras por consulta.</p>
        </div>
        {rows && <span className="row-count">{rows.length} {rows.length === 1 ? "leitura" : "leituras"}</span>}
      </div>
      <form className="filters" onSubmit={apply}>
        <label>Sensor
          <select name="sensor" value={draft.sensor} onChange={setField}>
            <option value="">Todos os sensores</option>
            {SENSORS.map(({ id, name }) => <option key={id} value={id}>{id} · {name}</option>)}
          </select>
        </label>
        <label>Nível de alerta
          <select name="level" value={draft.level} onChange={setField}>
            <option value="">Todos os níveis</option>
            {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
        <label>Data inicial
          <input type="datetime-local" name="from" value={draft.from} onChange={setField} />
        </label>
        <label>Data final
          <input type="datetime-local" name="to" value={draft.to} onChange={setField} />
        </label>
        <div className="filter-actions">
          <button className="primary" type="submit">Aplicar filtros</button>
          <button className="secondary" type="button" onClick={clear}>Limpar</button>
        </div>
        {filterError && <p className="filter-error" role="alert">{filterError}</p>}
      </form>
      <div className="table-scroll" tabIndex={0} aria-label="Tabela de leituras">
        <table>
          <thead>
            <tr>
              {COLUMNS.map(([key, title]) => (
                <th key={key} scope="col" aria-sort={sort.key === key ? sort.direction : "none"}>
                  <button onClick={() => sortBy(key)}>
                    {title} <span aria-hidden="true">{sort.key === key ? (sort.direction === "ascending" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, index) => (
              <tr key={`${row.sensor_id}-${row.timestamp}-${index}`}>
                <td><time dateTime={row.timestamp}>{formatTimestamp(new Date(row.timestamp))}</time></td>
                <td><strong>{row.sensor_id}</strong> {SENSORS.find((sensor) => sensor.id === row.sensor_id)?.name}</td>
                <td>{formatValue(row.value)} {row.unit}</td>
                <td><AlertBadge level={row.alert_level} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!sorted.length && (
        <p className="empty" role="status">
          {isLoading || (!rows && !hasError)
            ? "Carregando leituras…"
            : hasError && !rows
              ? "Os resultados estarão disponíveis quando a conexão voltar."
              : "Nenhuma leitura no intervalo selecionado."}
        </p>
      )}
    </section>
  );
}

export default function App() {
  const [query, setQuery] = useState("limit=100");
  const { data, error } = useTelemetry(query);
  const readings = new Map(data?.latest.map((row) => [row.sensor_id, row]));
  const status = error ? "offline" : data ? "online" : "connecting";

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-content">
          <div className="brand"><span className="brand-mark" aria-hidden="true" />Industrial Pulse</div>
          <span className={`connection ${status}`} role="status">
            <span className="status-dot" />
            {error ? "Conexão interrompida" : data ? "Conectado" : "Conectando…"}
          </span>
        </div>
      </header>
      <main className="shell dashboard">
        <div className="dashboard-heading">
          <h1>Monitoramento industrial</h1>
          <p>{data ? `Última atualização: ${formatTime(data.updatedAt)}` : "Atualização automática a cada 3 s"}</p>
        </div>
        {error && (
          <p className="connection-alert" role="alert">
            <strong>{error}</strong> {data && "Os dados exibidos são da última atualização. "}
            O painel tentará reconectar automaticamente.
          </p>
        )}
        <section aria-labelledby="sensors-title">
          <h2 id="sensors-title" className="section-title">Sensores</h2>
          {!data && !error && <p className="loading" role="status">Carregando dados dos sensores…</p>}
          <div className="sensor-grid">
            {SENSORS.map((sensor) => <SensorCard key={sensor.id} sensor={sensor} reading={readings.get(sensor.id)} />)}
          </div>
        </section>
        <Suspense fallback={<section className="panel empty chart-empty">Carregando gr?fico?</section>}>
          <TemperatureChart history={data?.history ?? []} />
        </Suspense>
        <ReadingsTable data={data} query={query} onApply={setQuery} isLoading={!data && !error} hasError={Boolean(error)} />
      </main>
    </>
  );
}
