import pandas as pd
import numpy as np
import logging
import argparse
import joblib
import json
from pathlib import Path

from sklearn.model_selection import train_test_split, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error

# Set up logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Set random seed for reproducibility
RANDOM_SEED = 42
np.random.seed(RANDOM_SEED)

class TrafficModelTrainer:
    """
    Handles the training, evaluation, and artifact generation of the Traffic Prediction Model.
    """
    def __init__(self, data_path: str, model_dir: str):
        self.data_path = Path(data_path)
        self.model_dir = Path(model_dir)
        self.model_dir.mkdir(parents=True, exist_ok=True)
        self.pipeline = None
        self.report = {}
        
    def load_data(self):
        """Loads and prepares the target and feature sets."""
        logger.info(f"Loading dataset from {self.data_path}")
        if self.data_path.suffix == '.parquet':
            df = pd.read_parquet(self.data_path)
        else:
            df = pd.read_csv(self.data_path)
            
        logger.info(f"Initial Dataset shape: {df.shape}")
        
        # For the baseline model, we use the specific features requested
        features = ['sensor_id', 'hour', 'day_of_week']
        target = 'speed'
        
        # Drop rows with NaN values in required columns
        df = df.dropna(subset=features + [target])
        
        self.X = df[features]
        self.y = df[target]
        logger.info(f"Feature matrix shape after dropping NaNs: {self.X.shape}")
        
    def build_pipeline(self):
        """Builds a scikit-learn Pipeline with preprocessing and the baseline regressor."""
        logger.info("Building scikit-learn Pipeline...")
        
        # sensor_id is categorical (even if encoded to integers earlier, mathematically it has no ordinal meaning)
        categorical_features = ['sensor_id']
        
        # hour and day_of_week are cyclical temporal features. Treating them as numeric for linear baseline.
        numeric_features = ['hour', 'day_of_week']
        
        # ColumnTransformer allows us to apply different preprocessing to different columns
        preprocessor = ColumnTransformer(
            transformers=[
                ('num', StandardScaler(), numeric_features),
                ('cat', OneHotEncoder(handle_unknown='ignore'), categorical_features)
            ])
            
        # The pipeline automatically chains preprocessing output directly into the regressor
        self.pipeline = Pipeline(steps=[
            ('preprocessor', preprocessor),
            ('regressor', LinearRegression())
        ])
        
    def train_and_evaluate(self):
        """Splits data, performs cross-validation, trains final model, and computes metrics."""
        logger.info("Splitting data into train/test sets...")
        X_train, X_test, y_train, y_test = train_test_split(
            self.X, self.y, test_size=0.2, random_state=RANDOM_SEED
        )
        
        logger.info("Performing 3-fold Cross Validation on training set... (This might take a minute)")
        cv_results = cross_validate(
            self.pipeline, X_train, y_train, cv=3, 
            scoring=('neg_mean_absolute_error', 'neg_root_mean_squared_error'),
            n_jobs=-1
        )
        
        cv_mae = -cv_results['test_neg_mean_absolute_error'].mean()
        cv_rmse = -cv_results['test_neg_root_mean_squared_error'].mean()
        logger.info(f"Cross-Validation MAE: {cv_mae:.4f}")
        logger.info(f"Cross-Validation RMSE: {cv_rmse:.4f}")
        
        logger.info("Training final model on the full training set...")
        self.pipeline.fit(X_train, y_train)
        
        logger.info("Evaluating final model on test set...")
        y_pred = self.pipeline.predict(X_test)
        
        test_mae = mean_absolute_error(y_test, y_pred)
        test_rmse = np.sqrt(mean_squared_error(y_test, y_pred))
        
        logger.info(f"Test MAE: {test_mae:.4f}")
        logger.info(f"Test RMSE: {test_rmse:.4f}")
        
        self.report = {
            "model_type": "LinearRegression (Baseline)",
            "features": list(self.X.columns),
            "cross_validation": {
                "folds": 3,
                "mean_mae": float(cv_mae),
                "mean_rmse": float(cv_rmse)
            },
            "test_evaluation": {
                "mae": float(test_mae),
                "rmse": float(test_rmse)
            }
        }
        
    def save_artifacts(self):
        """Saves the fitted pipeline, evaluation report, and LSTM upgrade documentation."""
        logger.info(f"Saving model artifacts to {self.model_dir}...")
        
        # Saving the entire pipeline preserves the fitted Scaler and OneHotEncoder along with the model
        model_path = self.model_dir / 'traffic_baseline_model.pkl'
        joblib.dump(self.pipeline, model_path)
        logger.info(f"Model saved to {model_path}")
        
        report_path = self.model_dir / 'evaluation_report.json'
        with open(report_path, 'w') as f:
            json.dump(self.report, f, indent=4)
        logger.info(f"Evaluation report saved to {report_path}")
        
        self._write_lstm_upgrade_path()
        
    def _write_lstm_upgrade_path(self):
        """Documents the steps required to transition to an LSTM architecture."""
        upgrade_path = self.model_dir / 'LSTM_UPGRADE_PATH.md'
        content = """# Path to Upgrade to LSTM

The current baseline uses a `LinearRegression` model operating on independent, single time-step rows. To upgrade to a recurrent **LSTM** architecture capable of understanding temporal traffic flows, follow these steps:

### 1. Sequential Data Preprocessing
LSTMs require a 3D input tensor of shape `(samples, time_steps, features)`. 
- Modify `data_pipeline.py` to use a sliding window approach (e.g., taking the past 12 steps (1 hour) of `[speed, hour, day_of_week]` to predict the `speed` at the next step).

### 2. Framework Migration
- Transition from `scikit-learn` to a deep learning framework like **PyTorch** or **TensorFlow/Keras**.
- Use `torch.utils.data.DataLoader` for efficient batching and shuffling.

### 3. Architecture Definition (PyTorch Example)
```python
import torch.nn as nn

class TrafficLSTM(nn.Module):
    def __init__(self, input_size, hidden_size, num_layers):
        super().__init__()
        # batch_first=True expects shape (batch, seq, feature)
        self.lstm = nn.LSTM(input_size, hidden_size, num_layers, batch_first=True)
        self.fc = nn.Linear(hidden_size, 1)
        
    def forward(self, x):
        # x is (batch, time_steps, features)
        out, _ = self.lstm(x)
        # Predict the next step using the LSTM's last hidden state
        return self.fc(out[:, -1, :]) 
```

### 4. Training Loop & Artifacts
- Implement an explicit training loop with an optimizer (e.g., Adam) and a loss function (e.g., MSELoss).
- Save the PyTorch `.pt` or `.pth` state dictionary alongside the scikit-learn standard scalers.
"""
        with open(upgrade_path, 'w') as f:
            f.write(content)
        logger.info(f"LSTM upgrade documentation saved to {upgrade_path}")

def main():
    parser = argparse.ArgumentParser(description="Train Baseline Traffic Prediction Model")
    parser.add_argument('--data', type=str, default='dataset/cleaned_metr_la.parquet', help='Path to processed parquet data')
    parser.add_argument('--model_dir', type=str, default='ml_service/model/weights', help='Directory to save model artifacts')
    args = parser.parse_args()
    
    trainer = TrafficModelTrainer(args.data, args.model_dir)
    trainer.load_data()
    trainer.build_pipeline()
    trainer.train_and_evaluate()
    trainer.save_artifacts()

if __name__ == "__main__":
    main()
