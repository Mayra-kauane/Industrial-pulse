FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY simulator.py storage.py ./simulator/

CMD ["python", "-m", "simulator.simulator", "--persist"]
