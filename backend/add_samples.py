import sys
from datetime import datetime, timedelta
import random
import os

sys.path.append('.')
from app.core.db import SessionLocal
from app.models import Prediction, Model, User, Scenario

db = SessionLocal()

model = db.query(Model).first()
user = db.query(User).filter(User.username == "scientist").first()

if not model or not user:
    print("No model or user found. Make sure the app has been seeded.")
    sys.exit(1)

now = datetime.utcnow()

predictions = []
for i in range(7):
    day = now - timedelta(days=i)
    num_preds = random.randint(15, 60)
    for _ in range(num_preds):
        hour_offset = random.randint(0, 23)
        minute_offset = random.randint(0, 59)
        pred_time = day.replace(hour=hour_offset, minute=minute_offset, second=0, microsecond=0)
        
        predictions.append(
            Prediction(
                model_id=model.id,
                dataset_id=model.dataset_id,
                input_data={"feature1": random.random()},
                output_data={"prediction": random.choice(["Yes", "No"]), "confidence": random.uniform(0.7, 0.99)},
                created_by=user.id,
                created_at=pred_time
            )
        )

scenarios = []
for i in range(3):
    scenarios.append(
        Scenario(
            name=f"What-if Scenario {i+1}",
            model_id=model.id,
            base_input={"feature1": 0.5},
            changes={"feature1": 0.8},
            result={"prediction_before": "No", "prediction_after": "Yes"},
            created_by=user.id,
            created_at=now - timedelta(days=random.randint(0, 5))
        )
    )

db.add_all(predictions)
db.add_all(scenarios)
db.commit()

print(f"Added {len(predictions)} predictions and {len(scenarios)} scenarios.")
