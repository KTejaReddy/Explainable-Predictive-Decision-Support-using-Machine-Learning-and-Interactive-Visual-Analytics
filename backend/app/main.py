"""Decision Intelligence Platform — FastAPI application entry point."""
from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .core.config import settings
from .core.db import engine, init_db
from .routers import admin, ai, analytics, auth, datasets, explain, features, models, notifications, reports, scenarios

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("app")

# --------------------------------------------------------------------------
# Rate limiter (in-memory sliding window — swap for Redis in multi-node prod)
# --------------------------------------------------------------------------
_requests: dict[str, list[float]] = {}


async def rate_limit_middleware(request: Request, call_next):
    if request.url.path.startswith("/api"):
        ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or request.client.host
        now = time.time()
        window = settings.RATE_LIMIT_PER_MINUTE
        recent = [t for t in _requests.get(ip, []) if now - t < 60]
        if len(recent) >= max(window, 1):
            return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded. Slow down."})
        recent.append(now)
        _requests[ip] = recent[-200:]
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unhandled error in %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    from .seed import seed_all

    seed_all()
    logger.info("🚀 %s v%s ready", settings.APP_NAME, settings.APP_VERSION)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Explainable Predictive Decision Support using Machine Learning and Interactive Visual Analytics",
    lifespan=lifespan,
)

app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.middleware("http")(rate_limit_middleware)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": "Validation error", "errors": exc.errors()})


# --------------------------------------------------------------------------
# Routers
# --------------------------------------------------------------------------
app.include_router(auth.router)
app.include_router(datasets.router)
app.include_router(features.router)
app.include_router(models.router)
app.include_router(explain.router)
app.include_router(scenarios.router)
app.include_router(reports.router)
app.include_router(ai.router)
app.include_router(admin.router)
app.include_router(notifications.router)
app.include_router(analytics.router)


@app.get("/api/health")
def health():
    from sqlalchemy import text

    db_ok = True
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "database": "ok" if db_ok else "error",
        "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


@app.get("/")
def root():
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "docs": "/docs",
        "health": "/api/health",
    }
