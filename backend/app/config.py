from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables or a .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="MARGA_")

    app_name: str = "MARGA Labs Routing API"
    # PostgreSQL in production, e.g. postgresql+psycopg2://user:pass@localhost:5432/marga
    database_url: str = "sqlite:///./marga.db"
    # Origins allowed to call the API (the React frontend from Group 1)
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:5173"]
    # Seed a sample road network on startup when the database is empty
    seed_sample_data: bool = True
    # Optional path to a trained scikit-learn model (joblib) from the AI team
    traffic_model_path: str | None = None


settings = Settings()
