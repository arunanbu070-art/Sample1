import heapq
import logging
from typing import Dict, List, Any, Callable

logger = logging.getLogger(__name__)

class RouteOptimizer:
    """
    Implements Dijkstra's algorithm for dynamic route optimization.
    Supports multiple strategies: shortest, fastest, least_traffic.
    """
    def __init__(self, graph: Dict[str, List[Dict[str, Any]]], prediction_fn: Callable[[int, int, int], float]):
        self.graph = graph
        self.prediction_fn = prediction_fn

    def find_shortest_path(self, start_node: str, end_node: str, hour: int, day_of_week: int, strategy: str = 'fastest') -> Dict[str, Any]:
        """
        Finds the optimal path based on the selected strategy.
        Returns path details including edge segments with speeds for visualization.
        """
        if start_node not in self.graph or end_node not in self.graph:
            raise ValueError(f"Start node '{start_node}' or end node '{end_node}' not found in the graph.")

        # pq stores: (cumulative_weight, current_node, path_nodes, cumulative_time, edge_segments)
        pq = [(0.0, start_node, [start_node], 0.0, [])]
        visited = set()
        prediction_cache = {}

        while pq:
            current_weight, current_node, path_nodes, current_time, segments = heapq.heappop(pq)

            if current_node == end_node:
                return {
                    "path": path_nodes,
                    "segments": segments,
                    "total_time_hours": current_time,
                    "strategy_used": strategy
                }

            if current_node in visited:
                continue

            visited.add(current_node)

            for edge in self.graph.get(current_node, []):
                neighbor = edge['to']
                if neighbor in visited:
                    continue

                distance = edge['distance']
                sensor_id = edge['sensor_id']

                # Get predicted speed
                if sensor_id not in prediction_cache:
                    try:
                        speed = self.prediction_fn(sensor_id, hour, day_of_week)
                        speed = max(speed, 1.0)
                        prediction_cache[sensor_id] = speed
                    except Exception as e:
                        logger.warning(f"Prediction failed for sensor {sensor_id}. Error: {e}")
                        prediction_cache[sensor_id] = 30.0
                
                predicted_speed = prediction_cache[sensor_id]
                travel_time = distance / predicted_speed
                
                # Apply strategy heuristics
                if strategy == 'shortest':
                    edge_weight = distance
                elif strategy == 'least_traffic':
                    # Heavily penalize slow roads (1 / speed)
                    edge_weight = 1.0 / predicted_speed
                else:
                    # 'fastest' (default)
                    edge_weight = travel_time
                
                new_segment = {
                    "from": current_node,
                    "to": neighbor,
                    "distance": distance,
                    "speed": round(predicted_speed, 1)
                }
                
                heapq.heappush(pq, (
                    current_weight + edge_weight, 
                    neighbor, 
                    path_nodes + [neighbor], 
                    current_time + travel_time,
                    segments + [new_segment]
                ))

        return {
            "path": [],
            "segments": [],
            "total_time_hours": float('inf'),
            "strategy_used": strategy
        }
