import pandas as pd
import numpy as np
import logging
import argparse
import matplotlib.pyplot as plt
from pathlib import Path
from sklearn.preprocessing import LabelEncoder
from typing import Optional

# Set up logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

class TrafficDataPipeline:
    """
    Robust data preprocessing pipeline for the METR-LA traffic dataset.
    Handles data loading, cleaning, feature engineering, and visualization.
    """
    def __init__(self, input_path: str, output_path: str, plot_path: str):
        """
        Initializes the pipeline with config-driven paths.
        
        Args:
            input_path: Path to the raw HDF5 dataset.
            output_path: Prefix path for the cleaned output files.
            plot_path: Directory path to save generated plots.
        """
        self.input_path = Path(input_path)
        self.output_path = Path(output_path)
        self.plot_path = Path(plot_path)
        self.df: Optional[pd.DataFrame] = None
        self.long_df: Optional[pd.DataFrame] = None
        
    def load_data(self) -> None:
        """Loads data from HDF5 format and fixes schema issues."""
        logger.info(f"Loading data from {self.input_path}")
        if not self.input_path.exists():
            raise FileNotFoundError(f"Input file not found at {self.input_path}")
            
        self.df = pd.read_hdf(self.input_path)
        
        # Validate schema: Index should be timestamps
        if not isinstance(self.df.index, pd.DatetimeIndex):
            logger.info("Converting index to DatetimeIndex")
            self.df.index = pd.to_datetime(self.df.index.values)
        else:
            # Recreate to strip problematic frequency attributes native to HDF5
            self.df.index = pd.to_datetime(self.df.index.values)
            
        logger.info(f"Data loaded successfully. Shape: {self.df.shape}")

    def clean_and_reshape(self) -> None:
        """
        Transforms the dataset from wide to long format, handles null 
        and inconsistent sensor data.
        """
        logger.info("Reshaping from wide to long format...")
        # Reset index to make timestamp a column
        df_reset = self.df.reset_index().rename(columns={'index': 'timestamp'})
        
        # Melt to long format (rows: timestamp + sensor_id)
        self.long_df = df_reset.melt(id_vars=['timestamp'], var_name='sensor_id', value_name='speed')
        logger.info(f"Shape after reshaping: {self.long_df.shape}")
        
        # METR-LA specific issue: 0.0 often indicates missing/invalid sensor readings
        zero_count = (self.long_df['speed'] == 0.0).sum()
        logger.info(f"Handling {zero_count} zero values (setting to NaN for imputation)")
        self.long_df['speed'] = self.long_df['speed'].replace(0.0, np.nan)
        
        logger.info("Imputing missing values using forward fill, then backward fill per sensor")
        self.long_df = self.long_df.sort_values(by=['sensor_id', 'timestamp'])
        
        # Group by sensor to avoid filling values from different sensors
        self.long_df['speed'] = self.long_df.groupby('sensor_id')['speed'].ffill().bfill()
        
    def feature_engineering(self) -> None:
        """Extracts temporal features, encodes sensors, and adds time-lagged features."""
        logger.info("Extracting time features (hour, day_of_week)...")
        self.long_df['hour'] = self.long_df['timestamp'].dt.hour
        self.long_df['day_of_week'] = self.long_df['timestamp'].dt.dayofweek
        
        logger.info("Normalizing/encoding sensor_id...")
        le = LabelEncoder()
        self.long_df['sensor_id_encoded'] = le.fit_transform(self.long_df['sensor_id'].astype(str))
        
        logger.info("Adding lag features (t-1, t-2 speeds)...")
        # Assumes chronological order has been maintained from clean_and_reshape
        self.long_df['speed_t_1'] = self.long_df.groupby('sensor_id')['speed'].shift(1)
        self.long_df['speed_t_2'] = self.long_df.groupby('sensor_id')['speed'].shift(2)
        
        # Drop rows where lag features are NaN (first 2 rows per sensor)
        self.long_df = self.long_df.dropna(subset=['speed_t_1', 'speed_t_2'])
        
    def visualize_data(self) -> None:
        """Generates basic data distribution plots."""
        logger.info(f"Generating distribution plots in {self.plot_path}")
        self.plot_path.mkdir(parents=True, exist_ok=True)
        
        # 1. Speed Distribution
        plt.figure(figsize=(10, 6))
        plt.hist(self.long_df['speed'].dropna(), bins=50, alpha=0.75, color='#3498db', edgecolor='black')
        plt.title('Distribution of Traffic Speeds', fontsize=14)
        plt.xlabel('Speed', fontsize=12)
        plt.ylabel('Frequency', fontsize=12)
        plt.grid(axis='y', alpha=0.3)
        plt.savefig(self.plot_path / 'speed_distribution.png')
        plt.close()
        
        # 2. Average Speed by Hour
        hourly_speed = self.long_df.groupby('hour')['speed'].mean()
        plt.figure(figsize=(10, 6))
        plt.plot(hourly_speed.index, hourly_speed.values, marker='o', linestyle='-', color='#e74c3c', linewidth=2)
        plt.title('Average Traffic Speed by Hour of Day', fontsize=14)
        plt.xlabel('Hour (0-23)', fontsize=12)
        plt.ylabel('Average Speed', fontsize=12)
        plt.xticks(range(0, 24))
        plt.grid(True, alpha=0.3)
        plt.savefig(self.plot_path / 'hourly_speed.png')
        plt.close()

    def save_output(self) -> None:
        """Saves the final preprocessed dataframe."""
        logger.info("Selecting final columns and saving datasets...")
        
        # Final schema required by config
        final_columns = ['sensor_id_encoded', 'hour', 'day_of_week', 'speed', 'speed_t_1', 'speed_t_2']
        final_df = self.long_df[final_columns].rename(columns={'sensor_id_encoded': 'sensor_id'})
        
        # Save optimized parquet for full dataset
        parquet_path = f"{self.output_path}.parquet"
        logger.info(f"Saving full cleaned dataset to {parquet_path}")
        final_df.to_parquet(parquet_path, index=False)
        
        # Save a CSV sample for human inspection
        csv_path = f"{self.output_path}_sample.csv"
        logger.info(f"Saving a random sample of 10,000 rows to {csv_path}")
        final_df.sample(n=10000, random_state=42).to_csv(csv_path, index=False)
        
        logger.info("Pipeline completed successfully.")

def run_pipeline(input_hdf5: str, output_prefix: str, plot_dir: str):
    pipeline = TrafficDataPipeline(input_hdf5, output_prefix, plot_dir)
    pipeline.load_data()
    pipeline.clean_and_reshape()
    pipeline.feature_engineering()
    pipeline.visualize_data()
    pipeline.save_output()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="METR-LA Data Preprocessing Pipeline")
    parser.add_argument('--input', type=str, default='dataset/METR-LA.h5', help='Path to input HDF5 file')
    parser.add_argument('--output', type=str, default='dataset/cleaned_metr_la', help='Prefix for output files')
    parser.add_argument('--plots', type=str, default='dataset/plots', help='Directory to save plots')
    
    args = parser.parse_args()
    
    # Check if input file exists before running
    if not Path(args.input).exists():
        logger.error(f"Input file {args.input} not found! Please provide valid path.")
    else:
        run_pipeline(args.input, args.output, args.plots)
