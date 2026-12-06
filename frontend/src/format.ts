import type { ReadingValue } from "./types";

export const formatTime = new Intl.DateTimeFormat("pt-BR", { timeStyle: "medium" }).format;

export const formatTimestamp = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
}).format;

const formatNumber = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format;

export function formatValue(value: ReadingValue): string {
  if (Array.isArray(value)) return value.map(formatNumber).join(" · ");
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return value ? "Ativada" : "Desligada";
  return value;
}
