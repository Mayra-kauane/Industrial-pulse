import logging
from datetime import datetime, timezone
from unittest.mock import patch

from pymongo.errors import ServerSelectionTimeoutError

from simulator.storage import MongoStorage


def test_save_recovers_on_the_next_batch(caplog):
    first_batch = [{"sensor_id": "S01", "value": 300.0}]
    next_batch = [{"sensor_id": "S01", "value": 301.0}]

    with patch("simulator.storage.MongoClient"), caplog.at_level(
        logging.INFO, logger="simulator.storage"
    ):
        storage = MongoStorage()
        insert = storage.readings.insert_many
        insert.side_effect = [ServerSelectionTimeoutError(), None]

        assert storage.save(first_batch) is False
        assert storage.save(next_batch) is True

    assert [call.args[0] for call in insert.call_args_list] == [first_batch, next_batch]
    assert "Falha ao gravar" in caplog.text
    assert "restabelecida" in caplog.text


def test_save_preserves_original_reading_and_bson_timestamp():
    timestamp = datetime(2026, 12, 6, tzinfo=timezone.utc)
    reading = {"sensor_id": "S06", "value": False, "timestamp": timestamp}

    def assign_id(documents, *, ordered):
        assert documents[0]["timestamp"] == timestamp
        assert documents[0]["value"] is False
        documents[0]["_id"] = "id-generated-by-driver"

    with patch("simulator.storage.MongoClient") as client:
        storage = MongoStorage()
        storage.readings.insert_many.side_effect = assign_id
        assert storage.save([reading]) is True
        storage.close()

    assert "_id" not in reading
    client.return_value.close.assert_called_once_with()
