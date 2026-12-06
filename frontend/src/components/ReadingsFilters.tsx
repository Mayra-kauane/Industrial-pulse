import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { DEFAULT_READINGS_QUERY } from "../api/telemetry";
import { SENSORS } from "../sensors";
import { ALERT_LEVELS, SENSOR_IDS } from "../types";

const EMPTY_FILTERS = { sensor: "", level: "", from: "", to: "" };

export function ReadingsFilters({ onApply }: { onApply: (query: string) => void }) {
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [filterError, setFilterError] = useState("");

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.from && draft.to && new Date(draft.from) > new Date(draft.to)) {
      setFilterError("A data inicial deve ser anterior ou igual à data final.");
      return;
    }
    const query = new URLSearchParams(DEFAULT_READINGS_QUERY);
    for (const [name, value] of Object.entries(draft)) {
      if (!value) continue;
      const date = name === "from" || name === "to";
      query.set(name, date ? new Date(value).toISOString() : value);
    }
    setFilterError("");
    onApply(query.toString());
  }

  function setField(event: ChangeEvent<HTMLSelectElement | HTMLInputElement>) {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
    setFilterError("");
  }

  function clear() {
    setDraft(EMPTY_FILTERS);
    setFilterError("");
    onApply(DEFAULT_READINGS_QUERY);
  }

  return (
    <form className="filters" onSubmit={apply}>
      <label>Sensor
        <span className="select-field">
          <select name="sensor" value={draft.sensor} onChange={setField}>
            <option value="">Todos os sensores</option>
            {SENSOR_IDS.map((id) => <option key={id} value={id}>{id} · {SENSORS[id].name}</option>)}
          </select>
        </span>
      </label>
      <label>Nível de alerta
        <span className="select-field">
          <select name="level" value={draft.level} onChange={setField}>
            <option value="">Todos os níveis</option>
            {ALERT_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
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
  );
}
