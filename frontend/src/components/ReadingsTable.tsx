import { useState } from "react";
import { TABLE_LIMIT } from "../api/telemetry";
import { formatTimestamp, formatValue } from "../format";
import { SENSORS } from "../sensors";
import { ALERT_LEVELS } from "../types";
import type { Reading, ReadingValue } from "../types";
import { AlertBadge } from "./AlertBadge";
import { ReadingsFilters } from "./ReadingsFilters";

const COLUMNS = [
  ["timestamp", "Horário"],
  ["sensor_id", "Sensor"],
  ["value", "Leitura"],
  ["alert_level", "Nível de alerta"],
] as const;

function compareValues(left: ReadingValue, right: ReadingValue) {
  if (typeof left !== typeof right) return typeof left < typeof right ? -1 : 1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left).localeCompare(String(right), "pt-BR", { numeric: true });
}

type SortKey = (typeof COLUMNS)[number][0];
type SortDirection = "ascending" | "descending";

interface TableProps {
  rows: Reading[] | null;
  onApply: (query: string) => void;
  hasError: boolean;
}

export function ReadingsTable({ rows, onApply, hasError }: TableProps) {
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({
    key: "timestamp",
    direction: "descending",
  });
  const sorted = [...(rows ?? [])].sort((left, right) => {
    let comparison;
    if (sort.key === "timestamp") {
      comparison = Date.parse(left.timestamp) - Date.parse(right.timestamp);
    } else if (sort.key === "alert_level") {
      comparison = ALERT_LEVELS.indexOf(left.alert_level) - ALERT_LEVELS.indexOf(right.alert_level);
    } else {
      comparison = compareValues(left[sort.key], right[sort.key]);
    }
    return sort.direction === "ascending" ? comparison : -comparison;
  });

  function sortBy(key: SortKey) {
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
          <p>Horários no fuso local. Até {TABLE_LIMIT} leituras por consulta.</p>
        </div>
        {rows && <span className="row-count">{rows.length} {rows.length === 1 ? "leitura" : "leituras"}</span>}
      </div>
      <ReadingsFilters onApply={onApply} />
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
                <td><strong>{row.sensor_id}</strong> {SENSORS[row.sensor_id].name}</td>
                <td>{formatValue(row.value)} {row.unit}</td>
                <td><AlertBadge level={row.alert_level} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!sorted.length && (
        <p className="empty" role="status">
          {!rows && !hasError
            ? "Carregando leituras…"
            : hasError && !rows
              ? "Os resultados estarão disponíveis quando a conexão voltar."
              : "Nenhuma leitura no intervalo selecionado."}
        </p>
      )}
    </section>
  );
}
