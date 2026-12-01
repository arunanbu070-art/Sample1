import os
import subprocess
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.ml_model import PredictionInputError, TrafficPredictionModel

router = APIRouter()
model = TrafficPredictionModel()
ROOT = Path(__file__).resolve().parent.parent
_training = {"running": False, "last_result": None}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@router.get("/health")
def health_check():
    return {"status": "healthy" if model.model_loaded else "degraded", "model_loaded": model.model_loaded,
            "error": model.error, "trained_at": getattr(model, "trained_at", None)}


@router.get("/predict")
def predict(road: str = Query(..., description="Road / intersection name from the dataset"),
            date: str = Query(..., description="YYYY-MM-DD"),
            weather: str = Query("Clear"), roadwork: str = Query("No"), area: str | None = Query(None)):
    try:
        out = model.predict(road, date, weather, roadwork, area)
        out["timestamp"] = _now()
        return out
    except PredictionInputError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


class BatchItem(BaseModel):
    road: str
    date: str
    weather: str = "Clear"
    roadwork: str = "No"


class BatchRequest(BaseModel):
    items: list[BatchItem] = Field(..., max_length=200)


@router.post("/predict/batch")
def predict_batch(req: BatchRequest):
    results = []
    for it in req.items:
        try:
            results.append(model.predict(it.road, it.date, it.weather, it.roadwork))
        except PredictionInputError as e:
            results.append({"road": it.road, "date": it.date, "error": str(e)})
        except RuntimeError as e:
            raise HTTPException(status_code=503, detail=str(e))
    return {"results": results, "timestamp": _now()}


class WhatIfRequest(BaseModel):
    road: str
    date: str
    traffic_volume: float
    weather: str = "Clear"
    roadwork: str = "No"


@router.post("/predict/what-if")
def what_if(req: WhatIfRequest):
    try:
        return model.what_if(req.road, req.date, req.traffic_volume, req.weather, req.roadwork)
    except PredictionInputError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get("/model/report")
def model_report():
    if not model.model_loaded:
        raise HTTPException(status_code=503, detail=model.error)
    return model.report


@router.get("/model/info")
def model_info():
    if not model.model_loaded:
        raise HTTPException(status_code=503, detail=model.error)
    return {"trained_at": model.trained_at, "data_start_date": model.data_start,
            "data_end_date": model.data_end, "weathers": model.weathers,
            "models": {k: v["name"] for k, v in model.models.items()},
            "training": {"running": _training["running"], "last_result": _training["last_result"]}}


def _run_training():
    _training["running"] = True
    try:
        p = subprocess.run([sys.executable, "train_model.py"], cwd=ROOT, capture_output=True, text=True, timeout=1800)
        ok = p.returncode == 0
        _training["last_result"] = {"ok": ok, "finished_at": _now(),
                                    "log_tail": (p.stdout + p.stderr)[-2000:]}
        if ok:
            model.reload()
    finally:
        _training["running"] = False


@router.post("/model/train", status_code=202)
def train():
    if os.getenv("ALLOW_TRAINING_ENDPOINT", "true").lower() != "true":
        raise HTTPException(status_code=403, detail="Retraining via the API is disabled (ALLOW_TRAINING_ENDPOINT).")
    if _training["running"]:
        raise HTTPException(status_code=409, detail="Training is already running.")
    threading.Thread(target=_run_training, daemon=True).start()
    return {"status": "started", "started_at": _now()}
