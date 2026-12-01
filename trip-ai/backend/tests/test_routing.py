import pytest
from app.services.routing_engine import RouteOptimizer

SAMPLE_GRAPH = {
    'A': [
        {'to': 'B', 'distance': 10, 'sensor_id': 1}, 
        {'to': 'C', 'distance': 15, 'sensor_id': 2}
    ],
    'B': [{'to': 'D', 'distance': 12, 'sensor_id': 3}],
    'C': [{'to': 'D', 'distance': 10, 'sensor_id': 4}],
    'D': [],
    'E': []
}

def mock_prediction_fn(sensor_id: int, hour: int, day_of_week: int) -> float:
    speeds = {1: 5.0, 2: 60.0, 3: 30.0, 4: 60.0}
    return speeds.get(sensor_id, 30.0)

def test_routing_fastest_strategy():
    optimizer = RouteOptimizer(SAMPLE_GRAPH, mock_prediction_fn)
    result = optimizer.find_shortest_path('A', 'D', hour=8, day_of_week=1, strategy='fastest')
    
    assert result['path'] == ['A', 'C', 'D']
    assert len(result['segments']) == 2
    assert result['segments'][0]['speed'] == 60.0

def test_routing_shortest_strategy():
    optimizer = RouteOptimizer(SAMPLE_GRAPH, mock_prediction_fn)
    # Shortest should ignore traffic completely
    # A->B->D = 10 + 12 = 22
    # A->C->D = 15 + 10 = 25
    result = optimizer.find_shortest_path('A', 'D', hour=8, day_of_week=1, strategy='shortest')
    
    assert result['path'] == ['A', 'B', 'D']
    assert result['strategy_used'] == 'shortest'

def test_caching_mechanism():
    call_count = 0
    def counting_mock(sensor_id, hour, day):
        nonlocal call_count
        call_count += 1
        return 30.0

    graph = {
        'A': [{'to': 'B', 'distance': 10, 'sensor_id': 99}],
        'B': [{'to': 'C', 'distance': 10, 'sensor_id': 99}], 
        'C': []
    }
    
    optimizer = RouteOptimizer(graph, counting_mock)
    optimizer.find_shortest_path('A', 'C', hour=8, day_of_week=1)
    
    assert call_count == 1
