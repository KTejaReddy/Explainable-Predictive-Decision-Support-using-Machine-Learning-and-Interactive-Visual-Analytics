"""Idempotent seed data.

Creates role accounts, realistic synthetic datasets (customer churn & credit
risk), feature flags and — on first run — trains a default model so every
dashboard is populated immediately.
"""
from __future__ import annotations

import logging
import time

import numpy as np
import pandas as pd

from .core.config import settings
from .core.db import SessionLocal
from .core.security import hash_password
from .models import AppSetting, Dataset, FeatureFlag, Model, User
from .services.data_service import build_preview, profile_dataframe, save_dataframe
from .services.ml_service import persist_model, train_model

logger = logging.getLogger("seed")

DEMO_PASSWORD = "Decision@123"

USERS = [
    ("admin", "admin@decisionintel.ai", "Platform Administrator", "admin"),
    ("scientist", "scientist@decisionintel.ai", "Dr. Ada Data", "data_scientist"),
    ("analyst", "analyst@decisionintel.ai", "Sam Analytics", "business_analyst"),
    ("executive", "executive@decisionintel.ai", "Ava Executive", "executive"),
]

FLAGS = {
    "trainer_mode": "Enable the guided Trainer Mode tutorials",
    "decision_lab": "Enable the Decision Lab experimentation workbench",
    "ai_assistant": "Enable the AI Assistant",
    "scenario_simulator": "Enable Scenario Simulation",
    "reports": "Enable report generation",
}


def _make_churn(n: int = 1500, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    tenure = rng.integers(0, 72, n)
    monthly = np.round(rng.uniform(20, 120, n), 2)
    age = rng.integers(18, 75, n)
    support_calls = rng.integers(0, 10, n)
    usage_gb = np.round(rng.uniform(0, 200, n), 1)
    contract = rng.choice(["Month-to-month", "One year", "Two year"], n, p=[0.55, 0.25, 0.20])
    internet = rng.choice(["Fiber optic", "DSL", "No"], n, p=[0.45, 0.35, 0.20])
    payment = rng.choice(["Electronic check", "Mailed check", "Bank transfer", "Credit card"], n)
    dependents = rng.choice(["Yes", "No"], n, p=[0.3, 0.7])
    gender = rng.choice(["Male", "Female"], n)
    total_charges = np.round(monthly * (tenure + 1) * rng.uniform(0.9, 1.1, n), 2)

    # latent score -> churn probability
    score = (
        -0.06 * tenure + 0.02 * monthly + 0.12 * support_calls - 0.004 * age
        + 0.9 * (contract == "Month-to-month") - 0.6 * (contract == "Two year")
        + 0.4 * (internet == "Fiber optic") + 0.25 * (payment == "Electronic check")
        + 0.001 * usage_gb + 0.15 * (dependents == "No")
    ) + rng.normal(0, 0.9, n)
    churn = (1 / (1 + np.exp(-score)) > 0.32).astype(int)
    return pd.DataFrame({
        "customer_id": [f"CUS{i:05d}" for i in range(n)],
        "age": age, "tenure": tenure, "monthly_charges": monthly, "total_charges": total_charges,
        "contract": contract, "internet_service": internet, "payment_method": payment,
        "dependents": dependents, "gender": gender, "support_calls": support_calls,
        "usage_gb": usage_gb, "churn": np.where(churn == 1, "Yes", "No"),
    })


def _make_credit(n: int = 1200, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    age = rng.integers(18, 70, n)
    income = np.round(rng.uniform(20, 180, n), 1)
    credit_score = rng.integers(300, 850, n)
    loan_amount = np.round(rng.uniform(1000, 50000, n), 0)
    loan_term = rng.choice([12, 24, 36, 48, 60], n, p=[0.1, 0.2, 0.3, 0.25, 0.15])
    debt_ratio = np.round(rng.uniform(0.05, 0.85, n), 3)
    employment_years = np.round(rng.uniform(0, 35, n), 1)
    defaults_hist = rng.integers(0, 4, n)
    num_accounts = rng.integers(1, 12, n)
    education = rng.choice(["High School", "Bachelor", "Master", "PhD"], n)
    purpose = rng.choice(["Personal", "Auto", "Home", "Business", "Education"], n)

    # latent creditworthiness score, centred ~0 so Good/Bad are balanced
    score = (
        (credit_score - 560) / 90
        + (income - 90) / 60
        - loan_amount / 30000
        + employment_years / 20
        - defaults_hist * 0.8
        - (debt_ratio - 0.4) * 3
        + 0.4 * (education == "PhD")
        + 0.2 * (education == "Master")
    ) + rng.normal(0, 0.6, n)
    prob = 1 / (1 + np.exp(-score))
    risk = np.where(prob > 0.5, "Bad", "Good")
    interest = np.round(5 + 8 * prob + rng.normal(0, 0.5, n), 2)
    return pd.DataFrame({
        "applicant_id": [f"AP{i:06d}" for i in range(n)],
        "age": age, "annual_income": income, "credit_score": credit_score,
        "loan_amount": loan_amount, "loan_term": loan_term, "debt_ratio": debt_ratio,
        "employment_years": employment_years, "default_history": defaults_hist,
        "num_open_accounts": num_accounts, "education": education, "loan_purpose": purpose,
        "risk_label": risk, "offered_interest_rate": interest,
    })


def seed_all() -> None:
    db = SessionLocal()
    try:
        _seed_users(db)
        _seed_flags(db)
        _seed_settings(db)
        _seed_datasets_and_model(db)
    finally:
        db.close()


def _seed_users(db) -> None:
    for username, email, full_name, role in USERS:
        if db.query(User).filter(User.username == username).first():
            continue
        db.add(User(username=username, email=email, full_name=full_name,
                   hashed_password=hash_password(DEMO_PASSWORD), role=role))
    db.commit()


def _seed_flags(db) -> None:
    for key, desc in FLAGS.items():
        if not db.get(FeatureFlag, key):
            db.add(FeatureFlag(key=key, enabled=True, description=desc))
    db.commit()


def _seed_settings(db) -> None:
    defaults = {
        "organization_name": {"value": "Acme Corp"},
        "currency": {"value": "USD"},
        "impact_default_population": {"value": 1000},
    }
    for key, val in defaults.items():
        if not db.get(AppSetting, key):
            db.add(AppSetting(key=key, value=val, description=key.replace("_", " ").title()))
    db.commit()


def _seed_datasets_and_model(db) -> None:
    created = []
    for name, df, desc, target in [
        ("Customer Churn", _make_churn(), "Telecom customer churn dataset for retention decisions", "churn"),
        ("Credit Risk", _make_credit(), "Loan applicant credit risk dataset for lending decisions", "risk_label"),
    ]:
        ds = db.query(Dataset).filter(Dataset.name == name).first()
        if ds:
            created.append((ds, target))
            continue
        ds = Dataset(name=name, description=desc, original_filename=f"{name.lower().replace(' ', '_')}.csv",
                     file_format="csv", row_count=len(df), col_count=len(df.columns),
                     target_column=target, task_type="classification", status="profiled",
                     created_by=db.query(User).filter(User.username == "scientist").first().id)
        db.add(ds)
        db.commit()
        db.refresh(ds)
        dataset_dir = settings.UPLOAD_DIR / str(ds.id)
        file_path, cache_path = save_dataframe(df, dataset_dir, "csv")
        ds.file_path = file_path
        ds.cache_path = cache_path
        ds.profile = profile_dataframe(df)
        ds.preview = build_preview(df)
        db.commit()
        created.append((ds, target))

    # Train a default churn model on first run
    if not db.query(Model).filter(Model.name.like("churn%")).first() and created:
        ds, target = created[0]
        logger.info("Training default seed model on '%s'...", ds.name)
        try:
            df = pd.read_csv(ds.file_path)
            t0 = time.time()
            result = train_model(
                df, target, "classification", "random_forest",
                {"n_estimators": 200, "max_depth": 8}, 0.2, 42, "onehot", "standard",
                drop_columns=["customer_id"], hpo=False,
            )
            m = Model(
                name="churn-random-forest", version=1, dataset_id=ds.id, task_type="classification",
                algorithm="random_forest", params=result["params"], metrics=result["metrics"],
                feature_columns=result["feature_columns"], engineered_columns=result["engineered_columns"],
                train_rows=result["train_rows"], test_rows=result["test_rows"], split=result["split"],
                status="ready", description="Seeded default churn prediction model",
                created_by=db.query(User).filter(User.username == "scientist").first().id,
            )
            db.add(m)
            db.commit()
            db.refresh(m)
            artifact = dict(result)
            artifact.update(model_id=m.id, residual_std=result.get("residual_std", 0.0),
                            target_std=result.get("target_std", 1.0), label_map=result.get("label_map", {}),
                            classes=result.get("classes", []), excluded=result.get("excluded", []))
            m.file_path = persist_model(artifact, m.id)
            m.is_deployed = True
            m.metrics["train_seconds"] = round(time.time() - t0, 2)
            db.commit()
            logger.info("Default model ready (F1=%.4f)", (m.metrics or {}).get("f1", 0))
        except Exception as exc:
            logger.error("Seed model training failed: %s", exc)
