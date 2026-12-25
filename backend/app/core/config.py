"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


def _resolve_backend_path(env_key: str, default_rel: Path) -> Path:
    """Resolve configured paths relative to backend/ so fresh clones work from any working directory."""
    raw = os.getenv(env_key, "").strip()
    if not raw:
        return default_rel
    p = Path(raw)
    return p if p.is_absolute() else (BASE_DIR / p).resolve()


def _resolve_database_url() -> str:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        return f"sqlite:///{(BASE_DIR / 'data' / 'qualitygraph.db').as_posix()}"
    if raw.startswith("sqlite:///./"):
        rel = raw.removeprefix("sqlite:///./")
        return f"sqlite:///{(BASE_DIR / rel).resolve().as_posix()}"
    return raw


def _default_detector_path() -> Path:
    """A freshly trained model if there is one, otherwise the copy that ships with the website."""
    trained = BASE_DIR / "data" / "neu_det_yolov8n.onnx"
    shipped = BASE_DIR.parent / "frontend" / "public" / "detector" / "steel-defects.onnx"
    return trained if trained.exists() or not shipped.exists() else shipped


class Settings:
    """Centralized settings with safe defaults for local dev and Cloud Run."""

    APP_NAME: str = os.getenv("APP_NAME", "QUALITYGRAPH AI")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    LAPTOP_SAFE_MODE: bool = os.getenv("LAPTOP_SAFE_MODE", "true").strip().lower() in {"1", "true", "yes", "on"}
    TRAINING_ENABLED: bool = os.getenv("TRAINING_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
    MAX_CPU_THREADS: int = max(1, int(os.getenv("MAX_CPU_THREADS", "2")))
    DATA_DIR: Path = _resolve_backend_path("DATA_DIR", BASE_DIR / "data")
    UPLOAD_DIR: Path = _resolve_backend_path("UPLOAD_DIR", BASE_DIR / "data" / "uploads")
    DEMO_IMG_DIR: Path = _resolve_backend_path("DEMO_IMG_DIR", BASE_DIR / "data" / "demo_images")
    MODEL_PATH: Path = _resolve_backend_path("MODEL_PATH", BASE_DIR / "data" / "surface_defect_rf.joblib")
    NEU_DET_DIR: Path = _resolve_backend_path("NEU_DET_DIR", BASE_DIR / "data" / "neu_det")
    NEU_DET_ONNX_PATH: Path = _resolve_backend_path("NEU_DET_ONNX_PATH", _default_detector_path())
    NEU_DET_ONNX_URL: str = os.getenv("NEU_DET_ONNX_URL", "").strip()
    NEU_DET_ONNX_SHA256: str = os.getenv(
        "NEU_DET_ONNX_SHA256",
        "207f6ce6c291720e4a66d46e83cba707f8f90d9c6ba32c2a7cfb4d0fab197605",
    ).strip().lower()
    NEU_DET_META_PATH: Path = _resolve_backend_path("NEU_DET_META_PATH", BASE_DIR / "data" / "neu_det_model_meta.json")
    DATABASE_URL: str = _resolve_database_url()
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    DEMO_RESET_TOKEN: str = os.getenv("DEMO_RESET_TOKEN", "").strip()
    CORS_ORIGINS: list[str] = [
        o.strip().rstrip("/")
        for o in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000,https://qualitygraph-ai.vercel.app",
        ).split(",")
        if o.strip() and o.strip() != "*"
    ]
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB
    MAX_TABULAR_UPLOAD_BYTES: int = 15 * 1024 * 1024  # 15 MB
    MAX_IMAGE_PIXELS: int = 25_000_000


settings = Settings()
for _thread_var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
    os.environ.setdefault(_thread_var, str(settings.MAX_CPU_THREADS))
settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
settings.DEMO_IMG_DIR.mkdir(parents=True, exist_ok=True)
