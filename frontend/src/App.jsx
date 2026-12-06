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
const SENSOR_GROUPS = [
  { title: "Condições operacionais", sensors: ["S01", "S02", "S03", "S09"] },
  { title: "Segurança e recursos", sensors: ["S06", "S10"] },
  { title: "Produção, potência e ambiente", sensors: ["S05", "S07", "S08", "S04"] },
];
const SENSOR_BY_ID = new Map(SENSORS.map((sensor) => [sensor.id, sensor]));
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
  const isGauge = Boolean(sensor.max);
  const isReservoir = sensor.id === "S10";
  const sweep = reading && isGauge ? 180 * reading.value / sensor.max : 0;
  const threshold = isGauge ? 180 * sensor.threshold / sensor.max : 0;

  return (
    <article className={`sensor-card ${level}${isGauge ? " gauge-card" : ""}`}>
      <h3><span className="sensor-id">{sensor.id}</span> {sensor.name}</h3>
      <div className={isGauge ? "gauge" : undefined}>
        {isGauge && (
          <div
            className="gauge-arc"
            aria-hidden="true"
            style={{ "--sweep": `${sweep}deg`, "--threshold": `${threshold}deg` }}
          />
        )}
        <div className="sensor-value">
          {textValue} {reading && sensor.unit && <small>{sensor.unit}</small>}
        </div>
      </div>
      {isGauge && (
        <p className="sensor-note">Limite superior · {sensor.threshold} {sensor.unit}</p>
      )}
      {isReservoir && (
        <>
          <meter aria-label="Nível do reservatório" min={0} max={100} value={reading?.value ?? 0} />
          <p className="sensor-note">Limite inferior · 15%</p>
        </>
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
          <span className="select-field">
            <select name="sensor" value={draft.sensor} onChange={setField}>
              <option value="">Todos os sensores</option>
              {SENSORS.map(({ id, name }) => <option key={id} value={id}>{id} · {name}</option>)}
            </select>
          </span>
        </label>
        <label>Nível de alerta
          <span className="select-field">
            <select name="level" value={draft.level} onChange={setField}>
              <option value="">Todos os níveis</option>
              {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </span>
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
                <td><strong>{row.sensor_id}</strong> {SENSOR_BY_ID.get(row.sensor_id)?.name}</td>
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
  const [historyMode, setHistoryMode] = useState("raw");
  const { data, error } = useTelemetry(query, historyMode);
  const readings = new Map(data?.latest.map((row) => [row.sensor_id, row]));
  const status = error ? "offline" : data ? "online" : "connecting";
  const machine = readings.get("S04");
  const alerts = SENSORS.flatMap((sensor) => {
    const reading = readings.get(sensor.id);
    return reading && reading.alert_level !== "NORMAL" ? [{ sensor, reading }] : [];
  });
  const alertTone = alerts.some(({ reading }) => reading.alert_level === "CRÍTICO") ? "critical" : "warning";

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <div><strong>Industrial Pulse</strong><p>Central de telemetria industrial</p></div>
          </div>
          <span className={`connection ${status}`} role="status">
            <span className="status-dot" />
            {error ? "Conexão interrompida" : data ? "Conectado" : "Conectando…"}
          </span>
        </div>
      </header>
      <main className="shell dashboard">
        <section className="overview" aria-labelledby="overview-title">
          <div className="dashboard-heading">
            <h1 id="overview-title">Visão operacional</h1>
            <p>{data ? `Última atualização: ${formatTime(data.updatedAt)}` : "Atualização automática a cada 3 s"}</p>
          </div>
          <dl className="summary">
            <div><dt>Estado da máquina</dt><dd className={LEVEL_CLASSES[machine?.alert_level]}>{machine?.value ?? "—"}</dd></div>
            <div><dt>Sensores com leitura</dt><dd>{readings.size} <small>/ {SENSORS.length}</small></dd></div>
            <div><dt>Alertas ativos</dt><dd className={alerts.length ? alertTone : undefined}>{data ? alerts.length : "—"}</dd></div>
          </dl>
        </section>
        {error && (
          <p className="connection-alert" role="alert">
            <strong>{error}</strong> {data && "Os dados exibidos são da última atualização. "}
            O painel tentará reconectar automaticamente.
          </p>
        )}
        {alerts.length > 0 && (
          <section className={`alert-strip ${alertTone}`} aria-labelledby="active-alerts">
            <h2 id="active-alerts">{error ? "Alertas da última leitura" : "Sensores em alerta"}</h2>
            <ul>
              {alerts.map(({ sensor, reading }) => (
                <li key={sensor.id}>
                  <AlertBadge level={reading.alert_level} />
                  <span>{sensor.name} · {formatValue(reading.value)} {sensor.unit}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!data && !error && <p className="loading" role="status">Carregando dados dos sensores…</p>}
        <div className="sensor-layout">
          {SENSOR_GROUPS.map(({ title, sensors }, index) => (
            <section key={title} className="sensor-group" aria-labelledby={`sensor-group-${index}`}>
              <h2 id={`sensor-group-${index}`} className="section-title">{title}</h2>
              <div className="sensor-grid">
                {sensors.map((id) => <SensorCard key={id} sensor={SENSOR_BY_ID.get(id)} reading={readings.get(id)} />)}
              </div>
            </section>
          ))}
        </div>
        <Suspense fallback={<section className="panel empty chart-empty">Carregando gráfico…</section>}>
          <TemperatureChart
            history={data?.historyMode === historyMode ? data.history : null}
            mode={historyMode}
            onChange={setHistoryMode}
            hasError={Boolean(error)}
          />
        </Suspense>
        <ReadingsTable data={data} query={query} onApply={setQuery} isLoading={!data && !error} hasError={Boolean(error)} />
      </main>
    </>
  );
}
