import argparse
import json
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
    args = parser.parse_args()

    simulator = Simulator()
    try:
        while True:
            for reading in simulator.step(args.scenario):
                reading["timestamp"] = reading["timestamp"].isoformat()
                print(json.dumps(reading), flush=True)
            if args.once:
                return
            time.sleep(2)
    except KeyboardInterrupt:
        return


if __name__ == "__main__":
    main()
