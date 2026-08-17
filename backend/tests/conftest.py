"""Pytest fixtures — isolated temp database + seeded app."""
from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient

# Isolate state before importing app
_tmp = tempfile.mkdtemp(prefix="di_tests_")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["ENVIRONMENT"] = "testing"
os.environ["JWT_SECRET"] = "test-secret-not-for-production-0123456789abcdef"

from app.core.db import SessionLocal, engine, init_db  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models import User  # noqa: E402
from app.seed import _make_churn, _make_credit  # noqa: E402
from app.services.data_service import build_preview, profile_dataframe, save_dataframe  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.models import Dataset  # noqa: E402
from app.services.ml_service import persist_model, train_model  # noqa: E402
from app.models import Model  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _setup_db():
    init_db()
    db = SessionLocal()
    # users
    for username, email, full, role in [
        ("admin", "admin@test.ai", "Test Admin", "admin"),
        ("scientist", "sci@test.ai", "Test Scientist", "data_scientist"),
        ("analyst", "ana@test.ai", "Test Analyst", "business_analyst"),
        ("exec", "exec@test.ai", "Test Exec", "executive"),
    ]:
        db.add(User(username=username, email=email, full_name=full,
                   hashed_password=hash_password("Test@1234"), role=role))
    db.commit()
    db.close()
    yield
    engine.dispose()


def _seed_dataset(db, df, name, target):
    ds = Dataset(name=name, original_filename=f"{name}.csv", file_format="csv",
                 row_count=len(df), col_count=len(df.columns), target_column=target,
                 task_type="classification", status="profiled")
    db.add(ds)
    db.commit()
    db.refresh(ds)
    import pandas as pd
    d = settings.UPLOAD_DIR / str(ds.id)
    file_path, cache_path = save_dataframe(df, d, "csv")
    ds.file_path = file_path
    ds.cache_path = cache_path
    ds.profile = profile_dataframe(df)
    ds.preview = build_preview(df)
    db.commit()
    db.refresh(ds)
    return ds


@pytest.fixture(scope="session")
def datasets():
    db = SessionLocal()
    churn = _seed_dataset(db, _make_churn(300, seed=1), "Test Churn", "churn")
    credit = _seed_dataset(db, _make_credit(250, seed=2), "Test Credit", "risk_label")
    db.close()
    return {"churn": churn.id, "credit": credit.id}


@pytest.fixture(scope="session")
def model_id(datasets):
    db = SessionLocal()
    df = _make_churn(300, seed=1)
    result = train_model(df, "churn", "classification", "random_forest",
                         {"n_estimators": 100, "max_depth": 6}, 0.2, 42, "onehot", "standard",
                         drop_columns=["customer_id"], hpo=False)
    m = Model(name="test-churn-model", dataset_id=datasets["churn"], task_type="classification",
              algorithm="random_forest", params=result["params"], metrics=result["metrics"],
              feature_columns=result["feature_columns"], engineered_columns=result["engineered_columns"],
              train_rows=result["train_rows"], test_rows=result["test_rows"], split=result["split"],
              status="ready")
    db.add(m)
    db.commit()
    db.refresh(m)
    artifact = dict(result)
    artifact.update(model_id=m.id, residual_std=result.get("residual_std", 0.0),
                    target_std=result.get("target_std", 1.0), label_map=result.get("label_map", {}),
                    classes=result.get("classes", []), excluded=result.get("excluded", []))
    m.file_path = persist_model(artifact, m.id)
    db.commit()
    db.close()
    return m.id


@pytest.fixture()
def client():
    from app.main import app

    return TestClient(app)


@pytest.fixture()
def auth(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "Test@1234"})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
