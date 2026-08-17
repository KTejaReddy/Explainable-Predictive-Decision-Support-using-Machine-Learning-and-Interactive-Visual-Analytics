"""Pydantic request/response schemas for the API."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, EmailStr, Field


# --------------------------------------------------------------------------
# Auth / Users
# --------------------------------------------------------------------------
class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = ""
    role: str = "business_analyst"


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime | None = None
    last_login: datetime | None = None

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserUpdate(BaseModel):
    full_name: str | None = None
    email: EmailStr | None = None
    role: str | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


# --------------------------------------------------------------------------
# Datasets
# --------------------------------------------------------------------------
class DatasetOut(BaseModel):
    id: int
    name: str
    description: str
    original_filename: str
    file_format: str
    row_count: int
    col_count: int
    target_column: str | None
    task_type: str
    status: str
    created_by: int | None
    created_at: datetime | None

    model_config = {"from_attributes": True}


class DatasetDetail(DatasetOut):
    profile: dict = {}
    preview: list = []
    columns: list = []


class DatasetCreate(BaseModel):
    name: str
    description: str = ""
    target_column: str | None = None
    task_type: str = "classification"


class CleanRequest(BaseModel):
    drop_duplicates: bool = True
    fill_missing: str = "median"          # none|mean|median|mode|drop
    drop_high_missing_pct: float = 50.0
    clip_outliers: bool = True
    outlier_method: str = "iqr"           # iqr|zscore
    drop_columns: list[str] = []


class FeatureRequest(BaseModel):
    name: str = "feature-set"
    encoding: str = "onehot"              # none|onehot|label
    scaling: str = "standard"             # none|standard|minmax|robust
    select_top_k: int = 0                 # 0 = keep all
    selection_method: str = "variance"    # variance|mutual_info|correlation
    drop_columns: list[str] = []
    target_column: str | None = None


# --------------------------------------------------------------------------
# Training
# --------------------------------------------------------------------------
class TrainRequest(BaseModel):
    name: str
    dataset_id: int
    target_column: str
    task_type: str = "auto"               # auto|classification|regression
    algorithm: str = "auto"               # auto = AutoML picks best of candidates
    candidates: list[str] = []            # explicit candidate algorithms for AutoML
    params: dict[str, Any] = {}
    test_size: float = 0.2
    random_state: int = 42
    scaling: str = "standard"
    encoding: str = "onehot"
    hpo: bool = False                     # hyperparameter optimisation (Optuna)
    hpo_trials: int = 20
    description: str = ""
    drop_columns: list[str] = []


class TrainOut(BaseModel):
    job_id: str
    model_id: int | None = None
    status: str


# --------------------------------------------------------------------------
# Predictions
# --------------------------------------------------------------------------
class PredictRequest(BaseModel):
    model_id: int
    input_data: dict[str, Any] | list[dict[str, Any]]
    source_dataset_id: int | None = None
    source_row: int | None = None
    explain: bool = True


class PredictOut(BaseModel):
    prediction: Any
    predictions: list[Any] | None = None
    probabilities: dict[str, float] | list[dict[str, float]] | None = None
    confidence: float
    feature_contributions: list[dict] = []
    explanation: dict = {}
    model_id: int
    latency_ms: int


# --------------------------------------------------------------------------
# Explainability
# --------------------------------------------------------------------------
class LocalExplainRequest(BaseModel):
    model_id: int
    input_data: dict[str, Any]


class PDPRequest(BaseModel):
    model_id: int
    feature: str
    grid_points: int = 20
    ice: bool = True


# --------------------------------------------------------------------------
# Scenarios / decisions
# --------------------------------------------------------------------------
class ScenarioSimulateRequest(BaseModel):
    model_id: int
    base_input: dict[str, Any]
    changes: dict[str, Any] = {}
    name: str = "Untitled scenario"
    unit_value: float | None = None       # £ value of one unit of target (regression)
    positive_value: float = 1000.0        # benefit of positive outcome (classification)
    negative_cost: float = 500.0          # cost of negative outcome (classification)
    positive_class: str | None = None     # which label is the "good" outcome
    population_size: int = 1000           # records the decision applies to


class ScenarioOut(BaseModel):
    id: int
    name: str
    model_id: int
    base_input: dict
    changes: dict
    result: dict
    created_by: int | None
    created_at: datetime | None

    model_config = {"from_attributes": True}


class BusinessRuleIn(BaseModel):
    name: str
    condition: dict
    action: str = ""
    recommendation: str = ""
    priority: int = 50
    enabled: bool = True


# --------------------------------------------------------------------------
# Reports
# --------------------------------------------------------------------------
class ReportRequest(BaseModel):
    title: str = ""
    kind: str = "general"                 # model|prediction|scenario|general
    model_id: int | None = None
    scenario_id: int | None = None
    prediction_id: int | None = None
    payload: dict = {}


# --------------------------------------------------------------------------
# AI Integrations
# --------------------------------------------------------------------------
class AIProviderIn(BaseModel):
    name: str
    provider_type: str = "openai_compatible"
    base_url: str = ""
    api_key: str = ""
    model: str = ""
    extra: dict = {}
    enabled: bool = True
    is_default: bool = False


class AIProviderOut(BaseModel):
    id: int
    name: str
    provider_type: str
    base_url: str
    model: str
    extra: dict
    enabled: bool
    is_default: bool
    health_status: str
    health_detail: str
    has_key: bool
    last_checked: datetime | None
    created_at: datetime | None

    model_config = {"from_attributes": True}


class ChatMessage(BaseModel):
    role: str = "user"                    # user|assistant|system
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    provider_id: int | None = None
    context: dict = {}                    # model_id, prediction_id, scenario_id, dataset_id
    temperature: float = 0.4


class ChatOut(BaseModel):
    reply: str
    provider: str
    model: str
    used_fallback: bool
    latency_ms: int
    context_summary: dict = {}


class PromptTemplateIn(BaseModel):
    name: str
    purpose: str = "general"
    template: str
    variables: list[str] = []


# --------------------------------------------------------------------------
# Admin / misc
# --------------------------------------------------------------------------
class FeatureFlagIn(BaseModel):
    enabled: bool
    description: str = ""


class SettingsIn(BaseModel):
    value: dict


class NotificationOut(BaseModel):
    id: int
    title: str
    body: str
    kind: str
    read: bool
    link: str
    created_at: datetime | None

    model_config = {"from_attributes": True}


class AuditOut(BaseModel):
    id: int
    username: str
    action: str
    resource_type: str
    resource_id: str
    detail: dict
    ip: str
    created_at: datetime | None

    model_config = {"from_attributes": True}
