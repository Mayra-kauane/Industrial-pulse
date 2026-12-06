export const SENSOR_IDS = ["S01", "S02", "S03", "S04", "S05", "S06", "S07", "S08", "S09", "S10"] as const;
export type SensorId = (typeof SENSOR_IDS)[number];

export const ALERT_LEVELS = ["NORMAL", "ATENÇÃO", "CRÍTICO"] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];
export type ReadingValue = number | boolean | string | number[];

export interface Reading {
  sensor_id: SensorId;
  value: ReadingValue;
  unit: string | null;
  timestamp: string;
  alert_level: AlertLevel;
}

export type HistoryMode = "raw" | "minute";

export interface TemperaturePoint {
  time: number;
  value: number;
}
