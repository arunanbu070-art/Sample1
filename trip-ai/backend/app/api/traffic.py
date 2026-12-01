from flask import Blueprint, jsonify, request
from app.services.traffic_service import TrafficService

traffic_bp = Blueprint('traffic', __name__)

@traffic_bp.route('/routes/nodes', methods=['GET'])
def get_nodes():
    """Returns all valid sensor node IDs for the METR-LA network."""
    try:
        nodes = TrafficService.get_all_sensor_ids()
        return jsonify({'nodes': nodes, 'count': len(nodes)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@traffic_bp.route('/routes/optimize', methods=['POST'])
def optimize_route():
    data = request.json
    start_node = data.get('start_node')
    end_node = data.get('end_node')
    
    # Optional parameters for advanced routing
    hour = data.get('hour')
    day_of_week = data.get('day_of_week')
    strategy = data.get('strategy', 'fastest')
    
    if not start_node or not end_node:
        return jsonify({'error': 'start_node and end_node required'}), 400
        
    try:
        route = TrafficService.get_optimized_route(start_node, end_node, hour, day_of_week, strategy)
        return jsonify(route), 200
    except ValueError as e:
        return jsonify({'error': str(e)}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500
