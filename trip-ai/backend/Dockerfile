FROM python:3.12-slim
WORKDIR /srv/trip-ai
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt gunicorn
COPY dataset dataset
COPY backend backend
WORKDIR /srv/trip-ai/backend
CMD ["gunicorn", "-b", "0.0.0.0:5001", "-w", "2", "run:app"]
