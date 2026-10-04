from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import network, routes, traffic
from app.config import settings
from app.database import SessionLocal, init_db
from app.services.seed import seed_sample_network


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if settings.seed_sample_data:
        with SessionLocal() as db:
            seed_sample_network(db)
    yield


app = FastAPI(
    title=settings.app_name,
    description="Backend & route optimisation for the AI-Powered Smart Traffic Management "
    "and Adaptive Route Guidance System.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(network.router)
app.include_router(routes.router)
app.include_router(traffic.router)


@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}
