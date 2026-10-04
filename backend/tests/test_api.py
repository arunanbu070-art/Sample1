def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_sample_network_seeded(client):
    assert len(client.get("/api/network/nodes").json()) == 25
    assert len(client.get("/api/network/edges").json()) == 80
    geo = client.get("/api/network/geojson").json()
    assert geo["type"] == "FeatureCollection" and len(geo["features"]) == 80


def test_optimize_route_by_name(client):
    r = client.post("/api/routes/optimize", json={"source": "A1", "target": "E5", "user_id": "u1"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["path"][0]["name"] == "A1" and body["path"][-1]["name"] == "E5"
    assert len(body["steps"]) == len(body["path"]) - 1
    assert body["history_id"] is not None

    history = client.get("/api/routes/history", params={"user_id": "u1"}).json()
    assert history[0]["id"] == body["history_id"]


def test_compare(client):
    r = client.post("/api/routes/compare", json={"source": "A1", "target": "E5"}).json()
    assert abs(r["dijkstra"]["duration_s"] - r["astar"]["duration_s"]) < 0.5
    assert r["astar_nodes_saved"] >= 0


def test_predicted_route(client):
    r = client.post("/api/routes/optimize",
                    json={"source": "A1", "target": "C3", "departure_time": "2026-10-05T08:30:00Z"})
    assert r.status_code == 200, r.text


def test_unknown_node(client):
    r = client.post("/api/routes/optimize", json={"source": "A1", "target": "ZZ"})
    assert r.status_code == 404


def test_traffic_update_reroutes(client):
    route = client.post("/api/routes/optimize", json={"source": "A1", "target": "A5"}).json()
    jammed = [{"edge_id": s["edge_id"], "congestion": 1.0} for s in route["steps"]]
    assert client.post("/api/traffic/update", json=jammed).status_code == 200

    rerouted = client.post("/api/routes/optimize", json={"source": "A1", "target": "A5"}).json()
    assert rerouted["path"] != route["path"]


def test_traffic_from_speed_and_predict(client):
    edge = client.get("/api/network/edges").json()[0]
    r = client.post("/api/traffic/update",
                    json=[{"edge_id": edge["id"], "avg_speed_kmh": edge["speed_limit_kmh"] / 2}])
    assert r.json()[0]["congestion"] == 0.5
    p = client.get(f"/api/traffic/predict/{edge['id']}").json()
    assert 0 <= p["predicted_congestion"] <= 1
    assert client.post("/api/traffic/update", json=[{"edge_id": edge["id"]}]).status_code == 422


def test_create_node_and_edge(client):
    a = client.post("/api/network/nodes", json={"name": "Depot", "lat": 12.95, "lon": 77.59}).json()
    a1 = next(n for n in client.get("/api/network/nodes").json() if n["name"] == "A1")
    edges = client.post("/api/network/edges",
                        json={"source_id": a["id"], "target_id": a1["id"], "name": "Depot Rd"})
    assert edges.status_code == 201 and len(edges.json()) == 2
    r = client.post("/api/routes/optimize", json={"source": "Depot", "target": "B2"})
    assert r.status_code == 200
    assert client.post("/api/network/nodes", json={"name": "Depot", "lat": 0, "lon": 0}).status_code == 409
