"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    """Centralized settings with safe defaults for local dev and Cloud Run."""

    APP_NAME: str = os.getenv("APP_NAME", "QUALITYGRAPH AI")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
    UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "data" / "uploads")))
    DEMO_IMG_DIR: Path = Path(os.getenv("DEMO_IMG_DIR", str(BASE_DIR / "data" / "demo_images")))
    MODEL_PATH: Path = Path(os.getenv("MODEL_PATH", str(BASE_DIR / "data" / "surface_defect_rf.joblib")))
    NEU_DET_DIR: Path = Path(os.getenv("NEU_DET_DIR", str(BASE_DIR / "data" / "neu_det")))
    NEU_DET_ONNX_PATH: Path = Path(os.getenv("NEU_DET_ONNX_PATH", str(BASE_DIR / "data" / "neu_det_yolov8n.onnx")))
    NEU_DET_META_PATH: Path = Path(os.getenv("NEU_DET_META_PATH", str(BASE_DIR / "data" / "neu_det_model_meta.json")))
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'data' / 'qualitygraph.db').as_posix()}")
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    CORS_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()
    ]
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB
    MAX_TABULAR_UPLOAD_BYTES: int = 15 * 1024 * 1024  # 15 MB
    MAX_IMAGE_PIXELS: int = 25_000_000


settings = Settings()
settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.DEMO_IMG_DIR.mkdir(parents=True, exist_ok=True)
