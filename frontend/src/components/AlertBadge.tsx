import { LEVEL_CLASSES } from "../sensors";
import type { AlertLevel } from "../types";

export function AlertBadge({ level }: { level: AlertLevel }) {
  return <span className={`badge ${LEVEL_CLASSES[level]}`}>{level}</span>;
}
