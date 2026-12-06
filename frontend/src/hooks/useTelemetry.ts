import { useEffect, useState } from "react";
import {
  DATABASE_UNAVAILABLE,
  TELEMETRY_STREAM,
  fetchLatest,
  fetchReadings,
  fetchTemperatureHistory,
} from "../api/telemetry";
import type { HistoryMode, Reading, TemperaturePoint } from "../types";

interface TelemetrySnapshot {
  latest: Reading[];
  history: TemperaturePoint[];
  historyMode: HistoryMode;
  rows: Reading[];
  query: string;
  updatedAt: number;
}

export function useTelemetry(query: string, historyMode: HistoryMode) {
  const [data, setData] = useState<TelemetrySnapshot | null>(null);
  const [requestError, setRequestError] = useState("");
  const [streamError, setStreamError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let stream: EventSource | undefined;
    let polling: number | undefined;
    let reconnect: number | undefined;
    const signalRefresh = () => setRevision((current) => current + 1);

    function startPolling() {
      if (polling) return;
      polling = window.setInterval(signalRefresh, 3000);
    }

    function stopPolling() {
      clearInterval(polling);
      polling = undefined;
    }

    function connect() {
      const connection = new EventSource(TELEMETRY_STREAM);
      stream = connection;
      connection.addEventListener("open", stopPolling);
      connection.addEventListener("readings", () => {
        setStreamError("");
        signalRefresh();
      });
      connection.addEventListener("unavailable", () => setStreamError(DATABASE_UNAVAILABLE));
      connection.addEventListener("error", () => {
        setStreamError("");
        startPolling();
        if (connection.readyState === EventSource.CLOSED) {
          connection.close();
          reconnect = window.setTimeout(connect, 3000);
        }
      });
    }

    startPolling();
    if (typeof EventSource !== "undefined") connect();
    return () => {
      stream?.close();
      stopPolling();
      clearTimeout(reconnect);
    };
  }, []);

  useEffect(() => {
    if (!revision) return;
    const controller = new AbortController();

    async function refresh() {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
      try {
        const [latest, history, rows] = await Promise.all([
          fetchLatest(signal),
          fetchTemperatureHistory(historyMode, signal),
          fetchReadings(query, signal),
        ]);
        if (controller.signal.aborted) return;
        setData({ latest, history, historyMode, rows, query, updatedAt: Date.now() });
        setRequestError("");
      } catch (failure) {
        if (controller.signal.aborted) return;
        const databaseDown = failure instanceof Error && failure.message === DATABASE_UNAVAILABLE;
        setRequestError(databaseDown ? DATABASE_UNAVAILABLE : "Não foi possível consultar a API.");
      } finally {
        controller.abort();
      }
    }

    refresh();
    return () => controller.abort();
  }, [query, historyMode, revision]);

  return { data, error: streamError || requestError };
}
