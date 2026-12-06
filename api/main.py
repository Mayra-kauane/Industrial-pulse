import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import AwareDatetime, BaseModel
from pymongo import MongoClient
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from starlette.concurrency import run_in_threadpool
from starlette.responses import StreamingResponse


Sensor = Literal["S01", "S02", "S03", "S04", "S05", "S06", "S07", "S08", "S09", "S10"]
AlertLevel = Literal["NORMAL", "ATENÇÃO", "CRÍTICO"]
ViolationLevel = Literal["ATENÇÃO", "CRÍTICO"]
AggregateSensor = Literal["S01", "S02", "S07", "S08", "S09", "S10"]
NEWEST_FIRST = [("timestamp", -1), ("_id", -1)]


class Reading(BaseModel):
    sensor_id: Sensor
    value: float | int | list[float] | str | bool
    unit: str | None
    timestamp: datetime
    alert_level: AlertLevel


class Health(BaseModel):
    api: Literal["ok"] = "ok"
    mongodb: Literal["ok"] = "ok"


class MinuteReading(BaseModel):
    timestamp: datetime
    average: float
    minimum: float
    maximum: float
    count: int


@asynccontextmanager
async def lifespan(app: FastAPI):
    with MongoClient(
        os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017"),
        timeoutMS=1000,
        tz_aware=True,
    ) as client:
        database = client[os.getenv("MONGODB_DATABASE", "industrial_pulse")]
        app.state.readings = database["readings"]
        yield


app = FastAPI(
    title="Industrial Pulse API",
    lifespan=lifespan,
    responses={503: {"description": "MongoDB indisponível"}},
)


def get_collection(request: Request) -> Collection:
    return request.app.state.readings


Readings = Annotated[Collection, Depends(get_collection)]
Start = Annotated[AwareDatetime | None, Query(alias="from")]
End = Annotated[AwareDatetime | None, Query(alias="to")]
Limit = Annotated[int, Query(ge=1, le=1000)]


def reading_filter(sensor, start, end):
    if start is not None and end is not None and start > end:
        raise HTTPException(status_code=422, detail="'from' deve ser anterior ou igual a 'to'.")

    filters = {}
    if sensor is not None:
        filters["sensor_id"] = sensor
    period = {}
    if start is not None:
        period["$gte"] = start
    if end is not None:
        period["$lte"] = end
    if period:
        filters["timestamp"] = period
    return filters


@app.exception_handler(PyMongoError)
async def database_error(request: Request, error: PyMongoError):
    return JSONResponse(
        status_code=503,
        content={"api": "ok", "mongodb": "unavailable", "detail": "MongoDB indisponível."},
    )


@app.get("/api/readings", response_model=list[Reading])
def list_readings(
    collection: Readings,
    sensor: Sensor | None = None,
    start: Start = None,
    end: End = None,
    limit: Limit = 100,
    level: AlertLevel | None = None,
):
    filters = reading_filter(sensor, start, end)
    if level is not None:
        filters["alert_level"] = level
    return list(collection.find(filters, {"_id": 0}).sort(NEWEST_FIRST).limit(limit))


@app.get("/api/readings/latest", response_model=list[Reading])
def latest_readings(collection: Readings):
    pipeline = [
        {"$sort": dict(NEWEST_FIRST)},
        {"$group": {"_id": "$sensor_id", "reading": {"$first": "$$ROOT"}}},
        {"$sort": {"_id": 1}},
        {"$replaceWith": "$reading"},
        {"$project": {"_id": 0}},
    ]
    return list(collection.aggregate(pipeline))


async def reading_events(collection):
    last_id = None
    needs_snapshot = True
    unavailable = False
    yield "retry: 3000\n\n"

    while True:
        try:
            newest = await run_in_threadpool(
                collection.find_one, {}, {"timestamp": 1}, sort=NEWEST_FIRST
            )
            revision = newest["_id"] if newest else None
            if needs_snapshot or revision != last_id:
                rows = await run_in_threadpool(
                    lambda: list(collection.find({"timestamp": newest["timestamp"]}, {"_id": 0}))
                ) if newest else []
                payload = [Reading.model_validate(row).model_dump(mode="json") for row in rows]
                yield f"event: readings\ndata: {json.dumps(payload)}\n\n"
                last_id = revision
                needs_snapshot = False
            else:
                yield ": heartbeat\n\n"
            unavailable = False
        except PyMongoError:
            yield (
                ": heartbeat\n\n" if unavailable
                else 'event: unavailable\ndata: {"mongodb":"unavailable"}\n\n'
            )
            unavailable = True
            needs_snapshot = True
        await asyncio.sleep(2)


@app.get(
    "/api/readings/stream",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {}}}},
)
def stream_readings(collection: Readings):
    return StreamingResponse(
        reading_events(collection),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/readings/aggregate", response_model=list[MinuteReading])
def aggregate_readings(
    collection: Readings,
    sensor: AggregateSensor,
    start: Start = None,
    end: End = None,
    limit: Limit = 60,
):
    filters = reading_filter(sensor, start, end)
    filters["$expr"] = {"$isNumber": "$value"}
    pipeline = [
        {"$match": filters},
        {
            "$group": {
                "_id": {"$dateTrunc": {"date": "$timestamp", "unit": "minute", "timezone": "UTC"}},
                "average": {"$avg": "$value"},
                "minimum": {"$min": "$value"},
                "maximum": {"$max": "$value"},
                "count": {"$sum": 1},
            }
        },
        {"$sort": {"_id": -1}},
        {"$limit": limit},
        {"$project": {"_id": 0, "timestamp": "$_id", "average": 1, "minimum": 1, "maximum": 1, "count": 1}},
    ]
    return list(collection.aggregate(pipeline))


@app.get("/api/alerts", response_model=list[Reading])
def list_alerts(
    collection: Readings,
    level: ViolationLevel | None = None,
    sensor: Sensor | None = None,
    start: Start = None,
    end: End = None,
    limit: Limit = 100,
):
    filters = reading_filter(sensor, start, end)
    filters["alert_level"] = level if level is not None else {"$in": ["ATENÇÃO", "CRÍTICO"]}
    return list(collection.find(filters, {"_id": 0}).sort(NEWEST_FIRST).limit(limit))


@app.get("/api/health")
def health(collection: Readings) -> Health:
    collection.database.client.admin.command("ping")
    return Health()
