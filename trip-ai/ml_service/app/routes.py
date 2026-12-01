from fastapi import APIRouter, HTTPException, Query
from app.ml_model import TrafficPredictionModel
from datetime import datetime

router = APIRouter()
model = TrafficPredictionModel()

@router.get("/predict")
def predict_traffic(
    sensor_id: int = Query(..., description="The ID of the sensor/road segment"),
    hour: int = Query(..., ge=0, le=23, description="Hour of the day"),
    day_of_week: int = Query(..., ge=0, le=6, description="Day of the week (0=Monday)")
):
    try:
        prediction = model.predict(sensor_id, hour, day_of_week)
        prediction["timestamp"] = datetime.utcnow().isoformat()
        return prediction
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/health")
def health_check():
    return {"status": "healthy", "model_loaded": model.model_loaded}
