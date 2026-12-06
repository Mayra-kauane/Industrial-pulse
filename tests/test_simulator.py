from datetime import timedelta
from unittest.mock import patch

import pytest

from simulator.simulator import Simulator, alert_level


@pytest.mark.parametrize(
    ("sensor_id", "value", "expected"),
    [
        ("S01", 850.0, "NORMAL"),
        ("S01", 850.01, "ATENÇÃO"),
        ("S02", 200.0, "NORMAL"),
        ("S02", 200.01, "CRÍTICO"),
        ("S03", [0.12, 0.45, 0.08], "NORMAL"),
        ("S04", "FALHA", "ATENÇÃO"),
        ("S06", True, "NORMAL"),
        ("S06", False, "CRÍTICO"),
        ("S09", 3200, "NORMAL"),
        ("S09", 3201, "ATENÇÃO"),
    ],
)
def test_alert_level(sensor_id, value, expected):
    assert alert_level(sensor_id, value) == expected


@pytest.mark.parametrize(
    ("scenario", "sensor_id", "expected_value", "expected_level"),
    [
        ("overheat", "S01", 900.0, "ATENÇÃO"),
        ("safety-breach", "S06", False, "CRÍTICO"),
    ],
)
def test_forced_scenario(scenario, sensor_id, expected_value, expected_level):
    readings = {row["sensor_id"]: row for row in Simulator().step(scenario)}
    assert readings[sensor_id]["value"] == expected_value
    assert readings[sensor_id]["alert_level"] == expected_level


def test_readings_keep_ranges_types_and_utc():
    simulator = Simulator()
    for _ in range(250):
        readings = {row["sensor_id"]: row for row in simulator.step()}
        assert set(readings) == {"S01", "S02", "S03", "S04", "S06", "S09"}
        temperature = readings["S01"]["value"]
        pressure = readings["S02"]["value"]
        vibration = readings["S03"]["value"]
        rotation = readings["S09"]["value"]
        assert isinstance(temperature, float) and 20 <= temperature <= 1000
        assert isinstance(pressure, float) and 0 <= pressure <= 250
        assert len(vibration) == 3 and all(isinstance(value, float) for value in vibration)
        assert isinstance(readings["S06"]["value"], bool)
        assert type(rotation) is int and 0 <= rotation <= 3600
        timestamps = {row["timestamp"] for row in readings.values()}
        assert len(timestamps) == 1
        assert timestamps.pop().utcoffset() == timedelta(0)


def test_failure_recovery_follows_valid_transitions():
    simulator = Simulator()
    with (
        patch("simulator.simulator.random.random", return_value=0),
        patch("simulator.simulator.random.choice", side_effect=lambda choices: choices[-1]),
    ):
        for status in ("FALHA", "MANUTENÇÃO", "AGUARDANDO", "OPERANDO"):
            values = {row["sensor_id"]: row["value"] for row in simulator.step()}
            assert values["S04"] == status
            if status in ("FALHA", "MANUTENÇÃO"):
                assert values["S09"] == 0


def test_higher_rotation_increases_temperature_and_vibration():
    slow = Simulator(rotation=100)
    fast = Simulator(rotation=3000)
    with (
        patch("simulator.simulator.random.random", return_value=1),
        patch("simulator.simulator.random.randint", return_value=0),
        patch("simulator.simulator.random.uniform", return_value=0),
    ):
        slow_values = {row["sensor_id"]: row["value"] for row in slow.step()}
        fast_values = {row["sensor_id"]: row["value"] for row in fast.step()}
    assert fast_values["S01"] > slow_values["S01"]
    assert all(high > low for low, high in zip(slow_values["S03"], fast_values["S03"]))
