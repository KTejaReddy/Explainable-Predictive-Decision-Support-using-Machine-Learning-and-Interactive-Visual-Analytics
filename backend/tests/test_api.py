"""End-to-end API test suite for the Decision Intelligence platform."""
from __future__ import annotations


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_login_bad_password(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
    assert r.status_code == 401


def test_login_ok(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "Test@1234"})
    assert r.status_code == 200
    assert r.json()["access_token"]
    assert r.json()["user"]["role"] == "admin"


def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401


def test_me_permissions(client, auth):
    r = client.get("/api/auth/me", headers=auth)
    assert r.status_code == 200
    assert "admin.users" in r.json()["permissions"]
    assert "datasets.view" in r.json()["permissions"]


def test_datasets_list(client, auth, datasets):
    r = client.get("/api/datasets", headers=auth)
    assert r.status_code == 200
    names = [d["name"] for d in r.json()]
    assert "Test Churn" in names


def test_dataset_profile(client, auth, datasets):
    r = client.get(f"/api/datasets/{datasets['churn']}/profile", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert body["quality_score"] > 0
    assert len(body["columns"]) >= 5


def test_dataset_correlations(client, auth, datasets):
    r = client.get(f"/api/datasets/{datasets['churn']}/correlations", headers=auth)
    assert r.status_code == 200
    assert len(r.json()["columns"]) >= 3


def test_feature_job(client, auth, datasets):
    r = client.post(f"/api/datasets/{datasets['churn']}/features", headers=auth, json={
        "name": "feat", "encoding": "onehot", "scaling": "standard",
        "selection_method": "variance", "select_top_k": 10, "target_column": "churn",
    })
    assert r.status_code == 200, r.text
    assert r.json()["result"]["n_engineered"] > 0


def test_upload_csv(client, auth):
    csv = b"a,b,c\n1,2,x\n3,4,y\n5,6,z\n"
    r = client.post("/api/datasets/upload", headers=auth,
                    files={"file": ("mini.csv", csv, "text/csv")}, data={"name": "Mini"})
    assert r.status_code == 200, r.text
    assert r.json()["row_count"] == 3


def test_train_model(client, auth, datasets):
    r = client.post("/api/models/train", headers=auth, json={
        "name": "api-trained", "dataset_id": datasets["churn"], "target_column": "churn",
        "task_type": "classification", "algorithm": "logistic_regression",
        "test_size": 0.2, "random_state": 42,
    })
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "ready"


def test_automl(client, auth, datasets):
    r = client.post("/api/models/train", headers=auth, json={
        "name": "api-automl", "dataset_id": datasets["credit"], "target_column": "risk_label",
        "task_type": "auto", "algorithm": "auto",
        "candidates": ["logistic_regression", "random_forest"], "test_size": 0.2,
    })
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "ready"


def test_predict_with_explanation(client, auth, model_id):
    row = {"age": 45, "tenure": 12, "monthly_charges": 89.9, "total_charges": 1100,
           "contract": "Month-to-month", "internet_service": "Fiber optic",
           "payment_method": "Electronic check", "dependents": "No", "gender": "Male",
           "support_calls": 4, "usage_gb": 120}
    r = client.post("/api/models/predict", headers=auth, json={
        "model_id": model_id, "input_data": row, "explain": True,
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["predictions"]
    p = body["predictions"][0]
    assert p["prediction"] in ("Yes", "No")
    assert 0 <= p["confidence"] <= 1
    assert p["explanation"]["merged"], "SHAP/LIME merged contributions missing"
    assert p["risk"]["score"] >= 0
    assert p["recommendations"], "recommendations missing"


def test_global_explanation(client, auth, model_id):
    r = client.get(f"/api/models/{model_id}/explain/global", headers=auth)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["features"], "no global importance"
    assert len(body["features"]) > 5


def test_local_explanation(client, auth, model_id):
    r = client.post(f"/api/models/{model_id}/explain/local", headers=auth, json={
        "model_id": model_id,
        "input_data": {"age": 45, "tenure": 12, "monthly_charges": 89.9, "total_charges": 1100,
                       "contract": "Month-to-month", "internet_service": "Fiber optic",
                       "payment_method": "Electronic check", "dependents": "No",
                       "gender": "Male", "support_calls": 4, "usage_gb": 120},
    })
    assert r.status_code == 200, r.text
    assert r.json()["merged"]


def test_pdp(client, auth, model_id):
    r = client.post(f"/api/models/{model_id}/explain/pdp", headers=auth, json={
        "model_id": model_id, "feature": "tenure", "grid_points": 10, "ice": True,
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["pdp"]) == 10
    assert body["ice"]


def test_scenario_simulate_impact(client, auth, model_id):
    base = {"age": 45, "tenure": 12, "monthly_charges": 89.9, "total_charges": 1100,
            "contract": "Month-to-month", "internet_service": "Fiber optic",
            "payment_method": "Electronic check", "dependents": "No", "gender": "Male",
            "support_calls": 4, "usage_gb": 120}
    r = client.post("/api/scenarios/simulate", headers=auth, json={
        "model_id": model_id, "base_input": base,
        "changes": {"tenure": 40, "contract": "Two year", "support_calls": 1},
        "name": "Retention", "positive_class": "No", "positive_value": 500,
        "negative_cost": 300, "population_size": 1000,
    })
    assert r.status_code == 200, r.text
    result = r.json()["result"]
    assert "impact" in result
    assert result["impact"]["total_financial_impact"] != 0
    assert "before" in result and "after" in result


def test_scenarios_list(client, auth, model_id):
    r = client.get("/api/scenarios", headers=auth)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_reports_generate(client, auth, model_id):
    r = client.post("/api/reports/generate", headers=auth, json={"kind": "model", "model_id": model_id})
    assert r.status_code == 200, r.text
    assert "# Model Report" in r.json()["markdown"]


def test_ai_chat_fallback(client, auth):
    r = client.post("/api/ai/chat", headers=auth, json={
        "messages": [{"role": "user", "content": "Explain the risk level."}],
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["reply"]
    assert body["used_fallback"] is True


def test_ai_provider_crud_masked(client, auth):
    r = client.post("/api/ai/providers", headers=auth, json={
        "name": "Test OpenAI", "provider_type": "openai", "api_key": "sk-test-1234567890abcdef",
        "model": "gpt-4o-mini",
    })
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    listed = client.get("/api/ai/providers", headers=auth).json()
    prov = next(p for p in listed if p["id"] == pid)
    assert prov["has_key"] is True
    assert "sk-test" not in str(listed), "API key must never be returned"
    assert client.delete(f"/api/ai/providers/{pid}", headers=auth).status_code == 200


def test_audit_log_written(client, auth):
    r = client.get("/api/admin/audit", headers=auth)
    assert r.status_code == 200
    actions = [a["action"] for a in r.json()]
    assert "auth.login" in actions


def test_admin_stats(client, auth):
    r = client.get("/api/admin/stats", headers=auth)
    assert r.status_code == 200
    assert r.json()["models"] >= 1


def test_rbac_executive_cannot_train(client):
    login = client.post("/api/auth/login", json={"username": "exec", "password": "Test@1234"})
    h = {"Authorization": f"Bearer {login.json()['access_token']}"}
    r = client.post("/api/models/train", headers=h, json={
        "name": "x", "dataset_id": 1, "target_column": "churn", "algorithm": "random_forest"})
    assert r.status_code == 403


def test_rbac_executive_can_view_dashboard(client):
    login = client.post("/api/auth/login", json={"username": "exec", "password": "Test@1234"})
    assert login.status_code == 200, login.text
    h = {"Authorization": f"Bearer {login.json()['access_token']}"}
    r = client.get("/api/analytics/overview", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["role"] == "executive"


def test_rbac_non_admin_cannot_manage_ai(client):
    login = client.post("/api/auth/login", json={"username": "analyst", "password": "Test@1234"})
    h = {"Authorization": f"Bearer {login.json()['access_token']}"}
    r = client.post("/api/ai/providers", headers=h, json={"name": "x", "provider_type": "openai"})
    assert r.status_code == 403


def test_notifications_flow(client, auth):
    r = client.get("/api/notifications", headers=auth)
    assert r.status_code == 200
    n = client.post("/api/notifications/read-all", headers=auth)
    assert n.status_code == 200
