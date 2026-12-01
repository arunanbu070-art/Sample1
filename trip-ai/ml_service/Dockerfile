FROM python:3.12-slim
WORKDIR /srv/trip-ai
COPY ml_service/requirements.txt ml_service/requirements.txt
RUN pip install --no-cache-dir -r ml_service/requirements.txt
COPY dataset dataset
COPY ml_service ml_service
WORKDIR /srv/trip-ai/ml_service
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
