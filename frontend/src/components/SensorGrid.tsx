import type { Reading, SensorId } from "../types";
import { SensorCard } from "./SensorCard";

const SENSOR_GROUPS: { id: string; title: string; sensors: SensorId[] }[] = [
  { id: "operational", title: "Condições operacionais", sensors: ["S01", "S02", "S03", "S09"] },
  { id: "safety", title: "Segurança e recursos", sensors: ["S06", "S10"] },
  { id: "production", title: "Produção, potência e ambiente", sensors: ["S05", "S07", "S08", "S04"] },
];

export function SensorGrid({ readings }: { readings: ReadonlyMap<SensorId, Reading> }) {
  return (
    <div className="sensor-layout">
      {SENSOR_GROUPS.map(({ id, title, sensors }) => (
        <section key={id} className="sensor-group" aria-labelledby={`sensor-group-${id}`}>
          <h2 id={`sensor-group-${id}`} className="section-title">{title}</h2>
          <div className="sensor-grid">
            {sensors.map((sensor) => <SensorCard key={sensor} id={sensor} reading={readings.get(sensor)} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
