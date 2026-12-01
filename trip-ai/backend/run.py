import os

from dotenv import load_dotenv

load_dotenv()

from app import create_app  # noqa: E402

config_name = os.getenv("FLASK_ENV", "dev")
app = create_app(config_name)

if __name__ == "__main__":
    app.run(host=os.getenv("BACKEND_HOST", "0.0.0.0"), port=int(os.getenv("BACKEND_PORT", "5001")),
            debug=(config_name == "dev"))
