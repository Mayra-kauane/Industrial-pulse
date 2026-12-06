import argparse
import json
import logging
import random
import time
from dataclasses import dataclass
from datetime import datetime, timezone


TRANSITIONS = {
    "OPERANDO": ("AGUARDANDO", "FALHA"),
    "AGUARDANDO": ("OPERANDO",),
    "FALHA": ("MANUTENÇÃO",),
    "MANUTENÇÃO": ("AGUARDANDO",),
}

UNITS = {
    "S01": "°C",
    "S02": "bar",
    "S03": "RMS",
    "S04": None,
    "S06": None,
    "S09": "RPM",
}


def alert_level(sensor_id, value):
    if (sensor_id == "S02" and value > 200) or (
        sensor_id == "S06" and value is False
    ):
        return "CRÍTICO"
    if (
        (sensor_id == "S01" and value > 850)
        or (sensor_id == "S04" and value == "FALHA")
        or (sensor_id == "S09" and value > 3200)
    ):
        return "ATENÇÃO"
    return "NORMAL"


def clamp(value, minimum, maximum):
    return max(minimum, min(value, maximum))


@dataclass
class Simulator:
    status: str = "OPERANDO"
    temperature: float = 300.0
    pressure: float = 100.0
    rotation: int = 1400

    def step(self, scenario=None):
        if random.random() < 0.04:
            self.status = random.choice(TRANSITIONS[self.status])

        if self.status in ("FALHA", "MANUTENÇÃO"):
            self.rotation = 0
        else:
            drift = 50 if self.status == "OPERANDO" else -100
            self.rotation = clamp(
                self.rotation + drift + random.randint(-80, 80), 0, 3600
            )

        # Aproxima a temperatura do valor esperado para a rotação atual.
        target_temperature = 60 + 0.24 * self.rotation
        temperature_step = 0.04 * (target_temperature - self.temperature)
        self.temperature = clamp(
            self.temperature + temperature_step + random.uniform(-3, 3), 20.0, 1000.0
        )
        self.pressure = clamp(self.pressure + random.uniform(-3, 3), 0.0, 250.0)
        vibration = [
            round(0.02 + scale * self.rotation / 3600 + random.uniform(0, 0.02), 3)
            for scale in (0.4, 0.7, 0.25)
        ]

        temperature = self.temperature
        if scenario == "overheat":
            temperature = max(temperature, 900.0)
        values = {
            "S01": round(temperature, 2),
            "S02": round(self.pressure, 2),
            "S03": vibration,
            "S04": self.status,
            "S06": not (scenario == "safety-breach" or self.status == "FALHA"),
            "S09": self.rotation,
        }
        timestamp = datetime.now(timezone.utc)
        return [
            {
                "sensor_id": sensor_id,
                "value": value,
                "unit": UNITS[sensor_id],
                "timestamp": timestamp,
                "alert_level": alert_level(sensor_id, value),
            }
            for sensor_id, value in values.items()
        ]


def main():
    parser = argparse.ArgumentParser(description="Simula a telemetria de seis sensores.")
    parser.add_argument("--scenario", choices=("overheat", "safety-breach"))
    parser.add_argument("--once", action="store_true", help="Gera um ciclo e encerra.")
    parser.add_argument("--persist", action="store_true", help="Grava as leituras no MongoDB.")
    args = parser.parse_args()

    storage = None
    if args.persist:
        from simulator.storage import MongoStorage

        logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
        storage = MongoStorage()

    simulator = Simulator()
    try:
        while True:
            cycle_start = time.monotonic()
            readings = simulator.step(args.scenario)
            saved = storage is None or storage.save(readings)
            for reading in readings:
                output = {**reading, "timestamp": reading["timestamp"].isoformat()}
                print(json.dumps(output), flush=True)
            if args.once:
                return 0 if saved else 1
            time.sleep(max(0, cycle_start + 2 - time.monotonic()))
    except KeyboardInterrupt:
        return 0
    finally:
        if storage is not None:
            storage.close()


if __name__ == "__main__":
    raise SystemExit(main())
