import type { HistoryMode, Reading, TemperaturePoint } from "../types";

export const DATABASE_UNAVAILABLE = "MongoDB indisponível.";
export const TELEMETRY_STREAM = "/api/readings/stream";
export const TABLE_LIMIT = 100;
export const HISTORY_LIMIT = 30;
export const DEFAULT_READINGS_QUERY = `limit=${TABLE_LIMIT}`;

interface MinuteReading {
  timestamp: string;
  average: number;
  minimum: number;
  maximum: number;
  count: number;
}

async function fetchJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: "no-store" });
  if (response.status === 503) throw new Error(DATABASE_UNAVAILABLE);
  if (!response.ok) throw new Error("API indisponível.");
  return response.json();
}

export function fetchLatest(signal: AbortSignal) {
  return fetchJson<Reading[]>("/api/readings/latest", signal);
}

export function fetchReadings(query: string, signal: AbortSignal) {
  return fetchJson<Reading[]>(`/api/readings?${query}`, signal);
}

export async function fetchTemperatureHistory(mode: HistoryMode, signal: AbortSignal): Promise<TemperaturePoint[]> {
  const params = new URLSearchParams({ sensor: "S01", limit: String(HISTORY_LIMIT) });
  if (mode === "minute") {
    params.set("from", new Date(Date.now() - (HISTORY_LIMIT + 1) * 60_000).toISOString());
    const rows = await fetchJson<MinuteReading[]>(`/api/readings/aggregate?${params}`, signal);
    return rows.map((row) => ({ time: Date.parse(row.timestamp), value: row.average })).reverse();
  }

  const rows = await fetchReadings(params.toString(), signal);
  return rows
    .filter((row): row is Reading & { value: number } => typeof row.value === "number")
    .map((row) => ({ time: Date.parse(row.timestamp), value: row.value }))
    .reverse();
}
