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
        ("S10", 15.0, "NORMAL"),
        ("S10", 14.99, "ATENÇÃO"),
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
        assert set(readings) == {
            "S01", "S02", "S03", "S04", "S05", "S06", "S07", "S08", "S09", "S10",
        }
        temperature = readings["S01"]["value"]
        pressure = readings["S02"]["value"]
        vibration = readings["S03"]["value"]
        rotation = readings["S09"]["value"]
        assert isinstance(temperature, float) and 20 <= temperature <= 1000
        assert isinstance(pressure, float) and 0 <= pressure <= 250
        assert len(vibration) == 3 and all(isinstance(value, float) for value in vibration)
        assert isinstance(readings["S06"]["value"], bool)
        assert type(rotation) is int and 0 <= rotation <= 3600
        assert type(readings["S05"]["value"]) is int
        for sensor, unit, minimum, maximum in (
            ("S07", "kW", 10, 150),
            ("S08", "%", 30, 90),
            ("S10", "%", 0, 100),
        ):
            value = readings[sensor]["value"]
            assert type(value) is float and minimum <= value <= maximum
            assert readings[sensor]["unit"] == unit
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
    assert fast_values["S07"] > slow_values["S07"]
    assert all(high > low for low, high in zip(slow_values["S03"], fast_values["S03"]))


@pytest.mark.parametrize(
    ("status", "pieces", "reservoir"),
    [
        ("OPERANDO", 9, 59.72),
        ("AGUARDANDO", 7, 61.5),
        ("FALHA", 7, 60.0),
        ("MANUTENÇÃO", 7, 60.0),
    ],
)
def test_production_and_reservoir_follow_machine_state(status, pieces, reservoir):
    simulator = Simulator(status=status, rotation=1200, pieces=7, reservoir=60.0)
    with (
        patch("simulator.simulator.random.random", return_value=1),
        patch("simulator.simulator.random.randint", return_value=0),
        patch("simulator.simulator.random.uniform", return_value=0),
    ):
        readings = {row["sensor_id"]: row for row in simulator.step()}
    assert readings["S05"]["value"] == pieces
    assert readings["S05"]["unit"] == "un"
    assert readings["S10"]["value"] == reservoir
    if status != "OPERANDO":
        assert readings["S07"]["value"] < 35.0
    assert Simulator().pieces == 0
