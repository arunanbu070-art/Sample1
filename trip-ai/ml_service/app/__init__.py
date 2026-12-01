from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes import router

def create_app() -> FastAPI:
    app = FastAPI(
        title="METR-LA ML Service",
        description="Standalone ML Service for Traffic Prediction",
        version="1.0.0"
    )
    
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    app.include_router(router)
    return app

# Module-level app instance for `uvicorn app:app` usage
app = create_app()
