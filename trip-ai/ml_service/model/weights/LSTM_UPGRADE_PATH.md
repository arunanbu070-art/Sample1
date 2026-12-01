# Path to Upgrade to LSTM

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
