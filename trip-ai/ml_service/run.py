import os

import uvicorn

if __name__ == "__main__":
    uvicorn.run("app:app", host=os.getenv("ML_HOST", "0.0.0.0"), port=int(os.getenv("ML_PORT", "8000")))
