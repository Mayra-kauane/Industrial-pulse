import asyncio
import json
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from pymongo.errors import ServerSelectionTimeoutError

from api.main import app, get_collection, reading_events
from simulator.simulator import Simulator


@pytest.fixture
def api_client():
    collection = MagicMock()
    app.dependency_overrides[get_collection] = lambda: collection
    try:
        with TestClient(app) as client:
            yield client, collection
    finally:
        app.dependency_overrides.pop(get_collection)


def test_readings_filters_sort_and_limit(api_client):
    client, collection = api_client
    timestamp = datetime(2026, 12, 5, 18, tzinfo=timezone.utc)
    cursor = collection.find.return_value.sort.return_value
    cursor.limit.return_value = [
        {
            "sensor_id": "S06",
            "value": False,
            "unit": None,
            "timestamp": timestamp,
            "alert_level": "CRÍTICO",
        }
    ]
    response = client.get(
        "/api/readings",
        params={
            "sensor": "S06",
            "from": timestamp.isoformat(),
            "to": timestamp.isoformat(),
            "limit": 1,
            "level": "CRÍTICO",
        },
    )

    assert response.status_code == 200
    result = response.json()[0]
    assert result["value"] is False
    assert datetime.fromisoformat(result["timestamp"]) == timestamp
    collection.find.assert_called_once_with(
        {
            "sensor_id": "S06",
            "timestamp": {"$gte": timestamp, "$lte": timestamp},
            "alert_level": "CRÍTICO",
        },
        {"_id": 0},
    )
    collection.find.return_value.sort.assert_called_once_with([("timestamp", -1), ("_id", -1)])
    cursor.limit.assert_called_once_with(1)


def test_latest_readings(api_client):
    client, collection = api_client
    collection.aggregate.return_value = [
        {
            "sensor_id": "S09",
            "value": 1500,
            "unit": "RPM",
            "timestamp": datetime(2026, 12, 5, tzinfo=timezone.utc),
            "alert_level": "NORMAL",
        }
    ]
    response = client.get("/api/readings/latest")

    assert response.status_code == 200
    assert type(response.json()[0]["value"]) is int
    pipeline = collection.aggregate.call_args.args[0]
    assert pipeline[0]["$sort"] == {"timestamp": -1, "_id": -1}
    assert pipeline[1]["$group"] == {
        "_id": "$sensor_id",
        "reading": {"$first": "$$ROOT"},
    }


def test_latest_and_filters_support_all_ten_sensors(api_client):
    client, collection = api_client
    readings = Simulator(reservoir=10.0).step()
    collection.aggregate.return_value = readings
    response = client.get("/api/readings/latest")
    assert response.status_code == 200
    assert len(response.json()) == 10

    saved = {row["sensor_id"]: row for row in response.json()}
    for sensor, unit in (("S05", "un"), ("S07", "kW"), ("S08", "%"), ("S10", "%")):
        assert saved[sensor]["unit"] == unit
        collection.find.return_value.sort.return_value.limit.return_value = [
            next(row for row in readings if row["sensor_id"] == sensor)
        ]
        response = client.get("/api/readings", params={"sensor": sensor})
        assert response.status_code == 200
        assert response.json() == [saved[sensor]]
        collection.find.assert_called_with({"sensor_id": sensor}, {"_id": 0})

    assert saved["S10"]["alert_level"] == "ATENÇÃO"


def test_stream_emits_batches_once_and_recovers_after_database_error():
    collection = MagicMock()
    batch = Simulator().step()
    newest = {"_id": 1, "timestamp": batch[0]["timestamp"]}
    collection.find_one.side_effect = [
        newest, newest, ServerSelectionTimeoutError(), ServerSelectionTimeoutError(), newest,
    ]
    collection.find.return_value = batch

    async def record_events():
        with patch("api.main.asyncio.sleep"):
            stream = reading_events(collection)
            try:
                return [await anext(stream) for _ in range(6)]
            finally:
                await stream.aclose()

    retry, update, idle, unavailable, repeated_failure, recovery = asyncio.run(record_events())
    assert retry == "retry: 3000\n\n"
    assert update.startswith("event: readings\n")
    assert len(json.loads(update.splitlines()[1].removeprefix("data: "))) == 10
    assert idle == repeated_failure == ": heartbeat\n\n"
    assert unavailable.startswith("event: unavailable\n")
    assert recovery == update
    assert collection.find.call_count == 2


def test_stream_route_uses_event_stream_and_disables_proxy_buffering(api_client):
    client, collection = api_client

    async def finite_stream(readings):
        assert readings is collection
        yield "event: readings\ndata: []\n\n"

    with patch("api.main.reading_events", finite_stream):
        response = client.get("/api/readings/stream")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["x-accel-buffering"] == "no"
    assert response.text == "event: readings\ndata: []\n\n"


def test_alerts_exclude_normal_by_default(api_client):
    client, collection = api_client
    response = client.get("/api/alerts")

    assert response.status_code == 200
    collection.find.assert_called_once_with(
        {"alert_level": {"$in": ["ATENÇÃO", "CRÍTICO"]}},
        {"_id": 0},
    )


def test_alerts_accept_sensor_level_and_inclusive_period_together(api_client):
    client, collection = api_client
    start = datetime(2026, 12, 5, 18, tzinfo=timezone.utc)
    end = datetime(2026, 12, 5, 19, tzinfo=timezone.utc)

    response = client.get(
        "/api/alerts",
        params={
            "sensor": "S02",
            "level": "CRÍTICO",
            "from": start.isoformat(),
            "to": end.isoformat(),
        },
    )

    assert response.status_code == 200
    assert response.json() == []
    collection.find.assert_called_once_with(
        {
            "sensor_id": "S02",
            "timestamp": {"$gte": start, "$lte": end},
            "alert_level": "CRÍTICO",
        },
        {"_id": 0},
    )


def test_minute_aggregation_pipeline_and_response(api_client):
    client, collection = api_client
    minute = datetime(2026, 12, 5, 18, tzinfo=timezone.utc)
    collection.aggregate.return_value = [
        {"timestamp": minute, "average": 710.0, "minimum": 700.0, "maximum": 720.0, "count": 3}
    ]
    response = client.get(
        "/api/readings/aggregate",
        params={"sensor": "S01", "from": minute.isoformat(), "to": minute.isoformat(), "limit": 2},
    )

    assert response.status_code == 200
    result = response.json()[0]
    assert datetime.fromisoformat(result.pop("timestamp")) == minute
    assert result == {"average": 710.0, "minimum": 700.0, "maximum": 720.0, "count": 3}
    pipeline = collection.aggregate.call_args.args[0]
    assert pipeline[0] == {"$match": {
        "sensor_id": "S01",
        "timestamp": {"$gte": minute, "$lte": minute},
        "$expr": {"$isNumber": "$value"},
    }}
    group = pipeline[1]["$group"]
    assert group["_id"] == {"$dateTrunc": {"date": "$timestamp", "unit": "minute", "timezone": "UTC"}}
    assert group["average"] == {"$avg": "$value"}
    assert pipeline[2:4] == [{"$sort": {"_id": -1}}, {"$limit": 2}]


def test_minute_aggregation_returns_empty_list(api_client):
    client, collection = api_client
    collection.aggregate.return_value = []
    response = client.get("/api/readings/aggregate", params={"sensor": "S10"})
    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("/api/readings", {"sensor": "S99"}),
        ("/api/readings", {"limit": 0}),
        ("/api/readings", {"limit": 1001}),
        ("/api/readings", {"from": "not-a-date"}),
        ("/api/readings", {"from": "2026-12-06T00:00:00"}),
        ("/api/readings", {"from": "2026-12-06T00:00:00Z", "to": "2026-12-05T00:00:00Z"}),
        ("/api/alerts", {"level": "NORMAL"}),
        ("/api/readings/aggregate", {}),
        ("/api/readings/aggregate", {"sensor": "S03"}),
        ("/api/readings/aggregate", {"sensor": "S04"}),
        ("/api/readings/aggregate", {"sensor": "S05"}),
        ("/api/readings/aggregate", {"sensor": "S06"}),
        ("/api/readings/aggregate", {"sensor": "S01", "from": "2026-12-06T00:00:00Z", "to": "2026-12-05T00:00:00Z"}),
    ],
)
def test_invalid_parameters(api_client, path, params):
    client, collection = api_client
    assert client.get(path, params=params).status_code == 422
    collection.find.assert_not_called()
    collection.aggregate.assert_not_called()


def test_minute_aggregation_reports_database_outage(api_client):
    client, collection = api_client
    collection.aggregate.side_effect = ServerSelectionTimeoutError()
    response = client.get("/api/readings/aggregate", params={"sensor": "S01"})
    assert response.status_code == 503


def test_health_reports_recovery(api_client):
    client, collection = api_client
    command = collection.database.client.admin.command
    command.side_effect = [ServerSelectionTimeoutError(), {"ok": 1}]

    outage = client.get("/api/health")
    assert outage.status_code == 503
    assert outage.json()["mongodb"] == "unavailable"
    recovery = client.get("/api/health")
    assert recovery.status_code == 200
    assert recovery.json() == {"api": "ok", "mongodb": "ok"}


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/api/readings", "find"),
        ("/api/readings/latest", "aggregate"),
        ("/api/alerts", "find"),
    ],
)
def test_reading_endpoints_report_database_outage(api_client, path, method):
    client, collection = api_client
    getattr(collection, method).side_effect = ServerSelectionTimeoutError("private details")

    response = client.get(path)
    assert response.status_code == 503
    assert response.json()["detail"] == "MongoDB indisponível."
