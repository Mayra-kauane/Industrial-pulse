import type { CSSProperties } from "react";
import { formatValue } from "../format";
import { LEVEL_CLASSES, RESERVOIR_THRESHOLD, SENSORS } from "../sensors";
import type { Reading, SensorId } from "../types";
import { AlertBadge } from "./AlertBadge";

export function SensorCard({ id, reading }: { id: SensorId; reading?: Reading }) {
  const { name, unit, gauge } = SENSORS[id];
  const level = reading ? LEVEL_CLASSES[reading.alert_level] : "unknown";
  const numericValue = typeof reading?.value === "number" ? reading.value : 0;
  const gaugeStyle = gauge ? {
    "--sweep": `${180 * numericValue / gauge.max}deg`,
    "--threshold": `${180 * gauge.threshold / gauge.max}deg`,
  } as CSSProperties : undefined;

  return (
    <article className={`sensor-card ${level}${gauge ? " gauge-card" : ""}`}>
      <h3><span className="sensor-id">{id}</span> {name}</h3>
      <div className={gauge ? "gauge" : undefined}>
        {gauge && <div className="gauge-arc" aria-hidden="true" style={gaugeStyle} />}
        <div className="sensor-value">
          {reading ? formatValue(reading.value) : "—"} {reading && unit && <small>{unit}</small>}
        </div>
      </div>
      {gauge && <p className="sensor-note">Limite superior · {gauge.threshold} {unit}</p>}
      {id === "S10" && (
        <>
          <meter aria-label={name} min={0} max={100} value={numericValue} />
          <p className="sensor-note">Limite inferior · {RESERVOIR_THRESHOLD}%</p>
        </>
      )}
      <div className="sensor-status">
        {reading ? <AlertBadge level={reading.alert_level} /> : <span>Sem leitura</span>}
      </div>
    </article>
  );
}
