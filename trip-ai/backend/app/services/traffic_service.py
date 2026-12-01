from app.services.routing_engine import RouteOptimizer
from app.services.prediction_service import TrafficPredictionService
from app.services.graph_builder import get_graph
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

# Load the real METR-LA graph at module level (cached after first load)
_graph_data = None

def _get_graph_data():
    """Lazy-loads and caches the graph data."""
    global _graph_data
    if _graph_data is None:
        logger.info("Loading METR-LA routing graph...")
        _graph_data = get_graph()
        logger.info(f"Graph loaded: {len(_graph_data['graph'])} nodes, "
                     f"{sum(len(v) for v in _graph_data['graph'].values())} edges")
    return _graph_data


class TrafficService:
    @staticmethod
    def get_optimized_route(start_node: str, end_node: str, hour: int = None, day_of_week: int = None, strategy: str = 'fastest'):
        graph_data = _get_graph_data()
        real_graph = graph_data['graph']
        
        prediction_service = TrafficPredictionService()
        
        # Default to current time if not provided by user
        now = datetime.now()
        current_hour = int(hour) if hour is not None else now.hour
        current_day = int(day_of_week) if day_of_week is not None else now.weekday()
        
        # Prediction wrapper that uses the encoded sensor_id for ML model
        def prediction_fn(sensor_id, h, d):
            return prediction_service.predict(sensor_id, h, d)
            
        optimizer = RouteOptimizer(real_graph, prediction_fn)
        result = optimizer.find_shortest_path(start_node, end_node, current_hour, current_day, strategy)
        
        coords_map = graph_data.get('coordinates', {})
        result['coordinates'] = {node: coords_map.get(node) for node in result['path'] if node in coords_map}
        
        return result
    
    @staticmethod
    def get_all_sensor_ids():
        """Returns the sorted list of all valid sensor node IDs."""
        graph_data = _get_graph_data()
        return graph_data['sensor_ids']
