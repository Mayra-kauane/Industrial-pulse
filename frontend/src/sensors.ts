import type { AlertLevel, SensorId } from "./types";

interface SensorConfig {
  name: string;
  unit?: string;
  gauge?: { max: number; threshold: number };
}

export const TEMPERATURE_GAUGE = { max: 1000, threshold: 850 };

export const SENSORS: Record<SensorId, SensorConfig> = {
  S01: { name: "Temperatura", unit: "°C", gauge: TEMPERATURE_GAUGE },
  S02: { name: "Pressão", unit: "bar", gauge: { max: 250, threshold: 200 } },
  S03: { name: "Vibração", unit: "RMS" },
  S04: { name: "Status da máquina" },
  S05: { name: "Peças produzidas", unit: "un" },
  S06: { name: "Barreira de segurança" },
  S07: { name: "Potência elétrica", unit: "kW" },
  S08: { name: "Umidade", unit: "%" },
  S09: { name: "Rotação", unit: "RPM" },
  S10: { name: "Nível do reservatório", unit: "%" },
};

export const RESERVOIR_THRESHOLD = 15;

export const LEVEL_CLASSES: Record<AlertLevel, string> = {
  NORMAL: "normal",
  ATENÇÃO: "warning",
  CRÍTICO: "critical",
};
