import { useEffect, useState } from "react";

export const SENSORS = [
  { id: "S01", name: "Temperatura", unit: "°C", max: 1000, threshold: 850 },
  { id: "S02", name: "Pressão", unit: "bar", max: 250, threshold: 200 },
  { id: "S03", name: "Vibração", unit: "RMS" },
  { id: "S04", name: "Status da máquina" },
  { id: "S05", name: "Peças produzidas", unit: "un" },
  { id: "S06", name: "Barreira de segurança" },
  { id: "S07", name: "Potência elétrica", unit: "kW" },
  { id: "S08", name: "Umidade", unit: "%" },
  { id: "S09", name: "Rotação", unit: "RPM" },
  { id: "S10", name: "Nível do reservatório", unit: "%" },
];

export const LEVELS = ["NORMAL", "ATENÇÃO", "CRÍTICO"];
export const LEVEL_CLASSES = {
  NORMAL: "normal",
  ATENÇÃO: "warning",
  CRÍTICO: "critical",
};

export const formatTime = new Intl.DateTimeFormat("pt-BR", {
  timeStyle: "medium",
}).format;

export const formatTimestamp = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
}).format;

const formatNumber = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 3,
}).format;

export function formatValue(value) {
  if (Array.isArray(value)) return value.map(formatNumber).join(" · ");
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return value ? "Ativada" : "Desligada";
  return value;
}

async function fetchReadings(path, signal) {
  const response = await fetch(path, { signal, cache: "no-store" });
  if (response.status === 503) throw new Error("MongoDB indisponível.");
  if (!response.ok) throw new Error("API indisponível.");
  return response.json();
}

export function useTelemetry(query, historyMode) {
  const [data, setData] = useState(null);
  const [requestError, setRequestError] = useState("");
  const [streamError, setStreamError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let stream;
    let polling;
    let reconnect;
    const signalRefresh = () => setRevision((current) => current + 1);

    function startPolling() {
      if (polling) return;
      polling = setInterval(signalRefresh, 3000);
    }

    function stopPolling() {
      clearInterval(polling);
      polling = undefined;
    }

    function connect() {
      stream = new EventSource("/api/readings/stream");
      stream.addEventListener("open", stopPolling);
      stream.addEventListener("readings", () => {
        setStreamError("");
        signalRefresh();
      });
      stream.addEventListener("unavailable", () => setStreamError("MongoDB indisponível."));
      stream.addEventListener("error", () => {
        setStreamError("");
        startPolling();
        if (stream.readyState === EventSource.CLOSED) {
          stream.close();
          reconnect = setTimeout(connect, 3000);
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
        const historyPath = historyMode === "minute"
          ? `/api/readings/aggregate?${new URLSearchParams({
              sensor: "S01",
              limit: "30",
              from: new Date(Date.now() - 31 * 60_000).toISOString(),
            })}`
          : "/api/readings?sensor=S01&limit=30";
        const [latest, history, rows] = await Promise.all([
          fetchReadings("/api/readings/latest", signal),
          fetchReadings(historyPath, signal),
          fetchReadings(`/api/readings?${query}`, signal),
        ]);
        if (controller.signal.aborted) return;
        setData({ latest, history, historyMode, rows, query, updatedAt: Date.now() });
        setRequestError("");
      } catch (failure) {
        if (controller.signal.aborted) return;
        const databaseDown = failure.message === "MongoDB indisponível.";
        setRequestError(databaseDown ? failure.message : "Não foi possível consultar a API.");
      } finally {
        controller.abort();
      }
    }

    refresh();
    return () => controller.abort();
  }, [query, historyMode, revision]);

  return { data, error: streamError || requestError };
}
