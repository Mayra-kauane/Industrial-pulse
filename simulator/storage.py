import logging
import os

from pymongo import MongoClient
from pymongo.errors import PyMongoError


logger = logging.getLogger(__name__)


class MongoStorage:
    def __init__(self):
        self.client = MongoClient(
            os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017"),
            timeoutMS=1000,
            tz_aware=True,
        )
        self.readings = self.client[os.getenv("MONGODB_DATABASE", "industrial_pulse")][
            "readings"
        ]
        self.write_failed = False

    def save(self, readings):
        try:
            # O PyMongo adiciona um _id a cada documento. Preserve as leituras originais.
            self.readings.insert_many([reading.copy() for reading in readings], ordered=False)
        except PyMongoError as error:
            logger.warning("Falha ao gravar leituras no MongoDB (%s).", type(error).__name__)
            self.write_failed = True
            return False

        if self.write_failed:
            logger.info("Gravação no MongoDB restabelecida.")
            self.write_failed = False
        return True

    def close(self):
        self.client.close()
