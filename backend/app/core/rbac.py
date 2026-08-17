"""Role-based access control definitions.

Roles:
- admin            : complete platform control (users, providers, flags, audit)
- data_scientist   : datasets, quality, features, training, registry, explainability
- business_analyst : predictions, scenarios, dashboards, reports, assistant
- executive        : read-only decision dashboard, KPIs, recommendations, reports

The permission matrix drives both backend route guards and the frontend sidebar.
"""
from __future__ import annotations

from typing import Iterable

ROLES = ["admin", "data_scientist", "business_analyst", "executive"]

ROLE_LABELS = {
    "admin": "Administrator",
    "data_scientist": "Data Scientist",
    "business_analyst": "Business Analyst",
    "executive": "Executive",
}

# permission -> roles allowed
PERMISSIONS: dict[str, list[str]] = {
    # Datasets & data
    "datasets.view": ["admin", "data_scientist", "business_analyst"],
    "datasets.create": ["admin", "data_scientist"],
    "datasets.delete": ["admin", "data_scientist"],
    "quality.run": ["admin", "data_scientist"],
    "features.run": ["admin", "data_scientist"],
    # Models
    "models.view": ["admin", "data_scientist", "business_analyst"],
    "models.train": ["admin", "data_scientist"],
    "models.deploy": ["admin", "data_scientist"],
    "models.delete": ["admin", "data_scientist"],
    "predict.run": ["admin", "data_scientist", "business_analyst"],
    "explain.view": ["admin", "data_scientist", "business_analyst"],
    # Decisions
    "scenarios.run": ["admin", "data_scientist", "business_analyst"],
    "reports.run": ["admin", "data_scientist", "business_analyst", "executive"],
    "analytics.view": ["admin", "data_scientist", "business_analyst", "executive"],
    # AI
    "ai.chat": ["admin", "data_scientist", "business_analyst", "executive"],
    "ai.manage": ["admin"],
    # Admin
    "admin.users": ["admin"],
    "admin.audit": ["admin"],
    "admin.flags": ["admin"],
    "admin.settings": ["admin"],
}

# Sidebar navigation definition (used by frontend + backend-driven dashboards)
NAV: list[dict] = [
    {"label": "Executive Dashboard", "path": "/", "permission": "analytics.view", "icon": "layout-dashboard"},
    {"label": "Datasets", "path": "/datasets", "permission": "datasets.view", "icon": "database"},
    {"label": "Feature Engineering", "path": "/features", "permission": "features.run", "icon": "wand"},
    {"label": "Model Training", "path": "/training", "permission": "models.train", "icon": "cpu"},
    {"label": "Model Registry", "path": "/registry", "permission": "models.view", "icon": "boxes"},
    {"label": "Prediction Center", "path": "/predict", "permission": "predict.run", "icon": "sparkles"},
    {"label": "Explainable AI", "path": "/explain", "permission": "explain.view", "icon": "eye"},
    {"label": "Scenario Simulator", "path": "/scenarios", "permission": "scenarios.run", "icon": "sliders"},
    {"label": "Visual Analytics", "path": "/analytics", "permission": "analytics.view", "icon": "chart-scatter"},
    {"label": "Reports", "path": "/reports", "permission": "reports.run", "icon": "file-text"},
    {"label": "AI Assistant", "path": "/assistant", "permission": "ai.chat", "icon": "bot"},
    {"label": "AI Integrations", "path": "/integrations", "permission": "ai.manage", "icon": "plug"},
    {"label": "Admin Panel", "path": "/admin", "permission": "admin.users", "icon": "shield"},
    {"label": "Settings", "path": "/settings", "permission": "datasets.view", "icon": "settings"},
]


def role_has(role: str, permission: str) -> bool:
    return role in PERMISSIONS.get(permission, [])


def permissions_for_role(role: str) -> list[str]:
    return [p for p, roles in PERMISSIONS.items() if role in roles]


def nav_for_role(role: str) -> list[dict]:
    return [item for item in NAV if role_has(role, item["permission"])]


def can_any(user_role: str, permissions: Iterable[str]) -> bool:
    return any(role_has(user_role, p) for p in permissions)
