"""
Builds a routing graph from the METR-LA adjacency matrix pickle file.

The adjacency matrix contains weights between 0-1 where higher values
indicate stronger connectivity (closer/more related sensors). We convert
these to distances for routing: distance = 1/weight (so strongly connected
nodes are "closer").

The graph also stores the LabelEncoder mapping so that when the routing
engine queries the ML model, it passes the correct encoded sensor_id.
"""

import pickle
import json
import logging
import numpy as np
from pathlib import Path
from typing import Dict, List, Any, Tuple
import csv

logger = logging.getLogger(__name__)

# Base directory for the project (traffic-management/)
# Path: backend/app/services/graph_builder.py → .parent = services/ → app/ → backend/ → traffic-management/
BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent
ADJ_PICKLE_PATH = BASE_DIR / 'dataset' / 'adj_METR-LA.pkl'
GRAPH_JSON_PATH = Path(__file__).resolve().parent / 'metr_la_graph.json'
CSV_PATH = BASE_DIR / 'dataset' / 'graph_sensor_locations.csv'

def load_sensor_coordinates() -> Dict[str, Tuple[float, float]]:
    """Loads sensor coordinates from CSV."""
    coords = {}
    if CSV_PATH.exists():
        with open(CSV_PATH, 'r') as f:
            reader = csv.DictReader(f)
            for row in reader:
                coords[row['sensor_id']] = (float(row['latitude']), float(row['longitude']))
    else:
        logger.warning(f"Sensor locations file not found: {CSV_PATH}")
    return coords


def load_adjacency_data() -> Tuple[list, dict, np.ndarray]:
    """Loads the adjacency pickle and returns sensor_ids, mapping, and matrix."""
    logger.info(f"Loading adjacency data from {ADJ_PICKLE_PATH}")
    
    if not ADJ_PICKLE_PATH.exists():
        raise FileNotFoundError(f"Adjacency file not found: {ADJ_PICKLE_PATH}")
    
    with open(ADJ_PICKLE_PATH, 'rb') as f:
        data = pickle.load(f, encoding='latin1')
    
    sensor_ids = data[0]       # List of 207 sensor ID strings
    sensor_to_idx = data[1]    # Dict: sensor_id_str -> matrix_index
    adj_matrix = data[2]       # 207x207 numpy array of weights
    
    return sensor_ids, sensor_to_idx, adj_matrix


def build_sensor_encoding(sensor_ids: list) -> Dict[str, int]:
    """
    Reproduces the LabelEncoder mapping used during training.
    LabelEncoder sorts the labels alphabetically, so we sort the string IDs
    and assign indices 0..N-1 to match.
    """
    sorted_ids = sorted(sensor_ids, key=str)
    return {sid: idx for idx, sid in enumerate(sorted_ids)}


def build_graph(
    sensor_ids: list,
    sensor_to_idx: dict,
    adj_matrix: np.ndarray,
    sensor_encoding: Dict[str, int],
    weight_threshold: float = 0.1
) -> Dict[str, Any]:
    """
    Builds a routing graph from the adjacency matrix.
    
    Args:
        sensor_ids: List of raw sensor ID strings
        sensor_to_idx: Mapping from sensor_id to matrix index  
        adj_matrix: 207x207 adjacency weight matrix
        sensor_encoding: Mapping from sensor_id to ML model encoded ID
        weight_threshold: Minimum adjacency weight to create an edge
    
    Returns:
        Dictionary containing:
          - "graph": adjacency list {node_id: [{to, distance, sensor_id_encoded}, ...]}
          - "sensor_encoding": mapping of raw sensor IDs to encoded IDs
          - "sensor_ids": sorted list of all valid sensor IDs
    """
    idx_to_sensor = {v: k for k, v in sensor_to_idx.items()}
    
    graph: Dict[str, List[Dict[str, Any]]] = {}
    
    # Initialize all nodes (even if they have no edges)
    for sid in sensor_ids:
        graph[sid] = []
    
    edge_count = 0
    for i in range(adj_matrix.shape[0]):
        for j in range(adj_matrix.shape[1]):
            if i == j:
                continue  # Skip self-loops
                
            weight = float(adj_matrix[i, j])
            if weight < weight_threshold:
                continue  # Skip very weak connections
            
            src = idx_to_sensor[i]
            dst = idx_to_sensor[j]
            
            # Convert adjacency weight to distance:
            # Higher weight = stronger connection = shorter distance
            # Using 1/weight gives us a distance metric where close sensors
            # have small distances
            distance = round(1.0 / weight, 4)
            
            graph[src].append({
                'to': dst,
                'distance': distance,
                'sensor_id': sensor_encoding.get(dst, 0)
            })
            edge_count += 1
    
    logger.info(f"Built graph with {len(graph)} nodes and {edge_count} edges")
    
    coords = load_sensor_coordinates()
    
    return {
        "graph": graph,
        "sensor_encoding": sensor_encoding,
        "sensor_ids": sorted(sensor_ids, key=str),
        "coordinates": coords
    }


def get_graph() -> Dict[str, Any]:
    """
    Returns the pre-built graph, loading from JSON cache if available,
    otherwise builds from the adjacency pickle.
    """
    if GRAPH_JSON_PATH.exists():
        logger.info(f"Loading cached graph from {GRAPH_JSON_PATH}")
        with open(GRAPH_JSON_PATH, 'r') as f:
            return json.load(f)
    
    # Build from scratch
    logger.info("No cached graph found. Building from adjacency matrix...")
    sensor_ids, sensor_to_idx, adj_matrix = load_adjacency_data()
    sensor_encoding = build_sensor_encoding(sensor_ids)
    graph_data = build_graph(sensor_ids, sensor_to_idx, adj_matrix, sensor_encoding)
    
    # Cache for future use
    with open(GRAPH_JSON_PATH, 'w') as f:
        json.dump(graph_data, f)
    logger.info(f"Graph cached to {GRAPH_JSON_PATH}")
    
    return graph_data


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    
    print("Building METR-LA routing graph...")
    sensor_ids, sensor_to_idx, adj_matrix = load_adjacency_data()
    sensor_encoding = build_sensor_encoding(sensor_ids)
    graph_data = build_graph(sensor_ids, sensor_to_idx, adj_matrix, sensor_encoding)
    
    # Save to JSON
    with open(GRAPH_JSON_PATH, 'w') as f:
        json.dump(graph_data, f, indent=2)
    
    print(f"\nGraph saved to {GRAPH_JSON_PATH}")
    print(f"Nodes: {len(graph_data['graph'])}")
    print(f"Total edges: {sum(len(v) for v in graph_data['graph'].values())}")
    
    # Show a few example entries
    sample_node = graph_data['sensor_ids'][0]
    edges = graph_data['graph'][sample_node]
    print(f"\nExample: Node '{sample_node}' has {len(edges)} edges:")
    for e in edges[:5]:
        print(f"  -> {e['to']} (distance={e['distance']}, ml_sensor_id={e['sensor_id']})")
