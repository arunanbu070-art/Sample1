import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes import router


def create_app() -> FastAPI:
    app = FastAPI(
        title="TRIP.AI ML Service",
        description="Bengaluru traffic forecasting and congestion models for TRIP.AI",
        version="2.0.0",
    )
    origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])
    app.include_router(router)
    return app


# Module-level app instance for `uvicorn app:app`
app = create_app()
