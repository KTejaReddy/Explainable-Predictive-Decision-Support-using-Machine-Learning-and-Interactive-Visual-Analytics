"""SQLAlchemy ORM models for the Decision Intelligence platform.

Feature-based domain model covering: identity & RBAC, datasets, data quality,
feature engineering, model registry, predictions, explainability, scenarios,
reports, notifications, audit trail, AI providers, prompt studio and flags.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from .core.db import Base


def utcnow() -> datetime:
    # naive UTC: SQLAlchemy DateTime (SQLite/Postgres) reads back naive values,
    # and mixing aware/naive datetimes raises TypeError on comparison.
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    username = Column(String(80), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    full_name = Column(String(160), default="")
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, default="business_analyst", index=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=utcnow)
    last_login = Column(DateTime, nullable=True)

    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="user", cascade="all, delete-orphan")

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


class Dataset(Base):
    __tablename__ = "datasets"

    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    original_filename = Column(String(255), default="")
    file_format = Column(String(16), default="csv")          # csv|xlsx|json
    file_path = Column(String(512), default="")              # raw stored file
    cache_path = Column(String(512), default="")             # pickled DataFrame
    row_count = Column(Integer, default=0)
    col_count = Column(Integer, default=0)
    target_column = Column(String(160), nullable=True)
    task_type = Column(String(24), default="classification")  # classification|regression
    status = Column(String(24), default="uploaded")           # uploaded|profiled|cleaned|engineered|ready
    profile = Column(JSON, default=dict)                      # column profiles + quality report
    preview = Column(JSON, default=list)                      # first N rows
    columns = Column(JSON, default=list)                      # column metadata
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    owner = relationship("User", foreign_keys=[created_by])


class QualityRun(Base):
    """A data-quality / cleaning operation history entry."""

    __tablename__ = "quality_runs"

    id = Column(Integer, primary_key=True)
    dataset_id = Column(Integer, ForeignKey("datasets.id"), index=True)
    actions = Column(JSON, default=dict)     # options used
    report = Column(JSON, default=dict)      # before/after metrics
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class FeatureJob(Base):
    """Feature-engineering pipeline applied to a dataset (versioned)."""

    __tablename__ = "feature_jobs"

    id = Column(Integer, primary_key=True)
    dataset_id = Column(Integer, ForeignKey("datasets.id"), index=True)
    name = Column(String(160), default="feature-engineering")
    spec = Column(JSON, default=dict)         # encoding/scaling/selection options
    result = Column(JSON, default=dict)       # resulting feature list + metrics
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class Model(Base):
    __tablename__ = "models"

    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    version = Column(Integer, default=1)
    dataset_id = Column(Integer, ForeignKey("datasets.id"), nullable=True)
    task_type = Column(String(24), default="classification")
    algorithm = Column(String(64), nullable=False)
    params = Column(JSON, default=dict)
    metrics = Column(JSON, default=dict)
    cv_scores = Column(JSON, default=list)
    roc_data = Column(JSON, default=list)          # [[fpr],[tpr],auc]
    confusion = Column(JSON, default=dict)
    feature_columns = Column(JSON, default=list)   # pre-transform feature names
    engineered_columns = Column(JSON, default=list)  # post-transform feature names
    file_path = Column(String(512), default="")    # joblib pipeline
    status = Column(String(24), default="training")  # training|ready|failed|deprecated
    is_deployed = Column(Boolean, default=False)
    description = Column(Text, default="")
    train_rows = Column(Integer, default=0)
    test_rows = Column(Integer, default=0)
    split = Column(JSON, default=dict)
    automl = Column(Boolean, default=False)
    hpo = Column(JSON, default=dict)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    owner = relationship("User", foreign_keys=[created_by])
    predictions = relationship("Prediction", back_populates="model", cascade="all, delete-orphan")


class Prediction(Base):
    __tablename__ = "predictions"

    id = Column(Integer, primary_key=True)
    model_id = Column(Integer, ForeignKey("models.id"), index=True)
    dataset_id = Column(Integer, nullable=True)
    source_row = Column(Integer, nullable=True)
    input_data = Column(JSON, default=dict)
    output_data = Column(JSON, default=dict)     # prediction, probabilities, confidence
    explanation = Column(JSON, default=dict)     # local SHAP/LIME contributions
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    model = relationship("Model", back_populates="predictions")


class Scenario(Base):
    __tablename__ = "scenarios"

    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    model_id = Column(Integer, ForeignKey("models.id"), index=True)
    base_input = Column(JSON, default=dict)      # original row
    changes = Column(JSON, default=dict)         # user edits {feature: value}
    result = Column(JSON, default=dict)          # prediction before/after + impact
    is_saved = Column(Boolean, default=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class BusinessRule(Base):
    __tablename__ = "business_rules"

    id = Column(Integer, primary_key=True)
    model_id = Column(Integer, ForeignKey("models.id"), index=True)
    name = Column(String(255), nullable=False)
    condition = Column(JSON, default=dict)       # {feature, op, value}
    action = Column(String(255), default="")
    recommendation = Column(Text, default="")
    priority = Column(Integer, default=50)
    enabled = Column(Boolean, default=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True)
    title = Column(String(255), nullable=False)
    kind = Column(String(32), default="general")  # model|prediction|scenario|general|system
    markdown = Column(Text, default="")
    payload = Column(JSON, default=dict)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True)
    title = Column(String(255), nullable=False)
    body = Column(Text, default="")
    kind = Column(String(32), default="info")   # info|success|warning|error
    read = Column(Boolean, default=False)
    link = Column(String(255), default="")
    created_at = Column(DateTime, default=utcnow)

    user = relationship("User", back_populates="notifications")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    username = Column(String(80), default="anonymous")
    action = Column(String(80), nullable=False)
    resource_type = Column(String(64), default="")
    resource_id = Column(String(64), default="")
    detail = Column(JSON, default=dict)
    ip = Column(String(64), default="")
    created_at = Column(DateTime, default=utcnow, index=True)

    user = relationship("User", back_populates="audit_logs")


class AIProvider(Base):
    __tablename__ = "ai_providers"

    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False, unique=True)
    provider_type = Column(String(32), default="openai_compatible")
    # openai_compatible | anthropic | gemini | ollama | azure
    base_url = Column(String(512), default="")
    api_key_encrypted = Column(Text, default="")
    model = Column(String(160), default="")
    extra = Column(JSON, default=dict)          # e.g. azure deployment, org id, headers
    enabled = Column(Boolean, default=True)
    is_default = Column(Boolean, default=False)
    health_status = Column(String(32), default="untested")  # untested|ok|error
    health_detail = Column(String(512), default="")
    last_checked = Column(DateTime, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class PromptTemplate(Base):
    __tablename__ = "prompt_templates"

    id = Column(Integer, primary_key=True)
    name = Column(String(160), nullable=False)
    purpose = Column(String(32), default="general")  # explain|recommend|compare|summarize|general
    template = Column(Text, nullable=False)
    variables = Column(JSON, default=list)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class InferenceLog(Base):
    __tablename__ = "inference_logs"

    id = Column(Integer, primary_key=True)
    provider_id = Column(Integer, ForeignKey("ai_providers.id"), nullable=True)
    provider_name = Column(String(120), default="")
    model = Column(String(160), default="")
    purpose = Column(String(64), default="chat")
    prompt_preview = Column(String(400), default="")
    response_preview = Column(String(400), default="")
    tokens_in = Column(Integer, default=0)
    tokens_out = Column(Integer, default=0)
    latency_ms = Column(Integer, default=0)
    status = Column(String(24), default="ok")    # ok|error|fallback
    error = Column(String(512), default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"

    key = Column(String(120), primary_key=True)
    enabled = Column(Boolean, default=True)
    description = Column(String(255), default="")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(120), primary_key=True)
    value = Column(JSON, default=dict)
    description = Column(String(255), default="")
