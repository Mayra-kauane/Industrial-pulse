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
    "S05": "un",
    "S06": None,
    "S07": "kW",
    "S08": "%",
    "S09": "RPM",
    "S10": "%",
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
        or (sensor_id == "S10" and value < 15)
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
    pieces: int = 0
    power: float = 35.0
    humidity: float = 60.0
    reservoir: float = 70.0

    def update_additional_sensors(self):
        target_power = 12.0
        if self.status == "OPERANDO":
            target_power = 20.0 + 130.0 * self.rotation / 3600
            if self.rotation > 0:
                self.pieces += (self.rotation + 1199) // 1200
            self.reservoir = clamp(self.reservoir - 0.8 * self.rotation / 3600, 0.0, 100.0)
        elif self.status == "AGUARDANDO":
            self.reservoir = min(100.0, self.reservoir + 1.5)

        self.power = clamp(
            self.power + 0.15 * (target_power - self.power) + random.uniform(-0.4, 0.4),
            10.0,
            150.0,
        )
        self.humidity = clamp(self.humidity + random.uniform(-0.35, 0.35), 30.0, 90.0)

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
        self.update_additional_sensors()
        values = {
            "S01": round(temperature, 2),
            "S02": round(self.pressure, 2),
            "S03": vibration,
            "S04": self.status,
            "S05": self.pieces,
            "S06": not (scenario == "safety-breach" or self.status == "FALHA"),
            "S07": round(self.power, 2),
            "S08": round(self.humidity, 2),
            "S09": self.rotation,
            "S10": round(self.reservoir, 2),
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
    parser = argparse.ArgumentParser(description="Simula a telemetria de dez sensores.")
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
