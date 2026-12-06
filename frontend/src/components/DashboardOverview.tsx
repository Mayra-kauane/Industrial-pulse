import { formatTime, formatValue } from "../format";
import { LEVEL_CLASSES, SENSORS } from "../sensors";
import { SENSOR_IDS } from "../types";
import type { Reading, SensorId } from "../types";
import { AlertBadge } from "./AlertBadge";

type ConnectionStatus = "online" | "offline" | "connecting";
const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  online: "Conectado",
  offline: "Conexão interrompida",
  connecting: "Conectando…",
};

export function DashboardHeader({ status }: { status: ConnectionStatus }) {
  return (
    <header className="topbar">
      <div className="shell topbar-content">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div><strong>Industrial Pulse</strong><p>Central de telemetria industrial</p></div>
        </div>
        <span className={`connection ${status}`} role="status">
          <span className="status-dot" />{CONNECTION_LABELS[status]}
        </span>
      </div>
    </header>
  );
}

interface OverviewProps {
  readings: ReadonlyMap<SensorId, Reading>;
  updatedAt?: number;
  error: string;
}

export function DashboardOverview({ readings, updatedAt, error }: OverviewProps) {
  const machine = readings.get("S04");
  const alerts = SENSOR_IDS.flatMap((id) => {
    const reading = readings.get(id);
    return reading && reading.alert_level !== "NORMAL" ? [reading] : [];
  });
  const tone = alerts.some((reading) => reading.alert_level === "CRÍTICO") ? "critical" : "warning";

  return (
    <>
      <section className="overview" aria-labelledby="overview-title">
        <div className="dashboard-heading">
          <h1 id="overview-title">Visão operacional</h1>
          <p>{updatedAt === undefined ? "Conectando à telemetria…" : `Última atualização: ${formatTime(updatedAt)}`}</p>
        </div>
        <dl className="summary">
          <div><dt>Estado da máquina</dt><dd className={machine && LEVEL_CLASSES[machine.alert_level]}>{machine ? formatValue(machine.value) : "—"}</dd></div>
          <div><dt>Sensores com leitura</dt><dd>{readings.size} <small>/ {SENSOR_IDS.length}</small></dd></div>
          <div><dt>Alertas ativos</dt><dd className={alerts.length ? tone : undefined}>{updatedAt === undefined ? "—" : alerts.length}</dd></div>
        </dl>
      </section>
      {error && (
        <p className="connection-alert" role="alert">
          <strong>{error}</strong> {updatedAt !== undefined && "Os dados exibidos são da última atualização. "}
          O painel tentará reconectar automaticamente.
        </p>
      )}
      {alerts.length > 0 && (
        <section className={`alert-strip ${tone}`} aria-labelledby="active-alerts">
          <h2 id="active-alerts">{error ? "Alertas da última leitura" : "Sensores em alerta"}</h2>
          <ul>
            {alerts.map((reading) => {
              const sensor = SENSORS[reading.sensor_id];
              return (
                <li key={reading.sensor_id}>
                  <AlertBadge level={reading.alert_level} />
                  <span>{sensor.name} · {formatValue(reading.value)} {sensor.unit}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
