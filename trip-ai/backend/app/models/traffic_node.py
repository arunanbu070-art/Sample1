from app.extensions import db
from datetime import datetime

class TrafficNode(db.Model):
    __tablename__ = 'traffic_nodes'

    id = db.Column(db.String(50), primary_key=True)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class PredictionHistory(db.Model):
    __tablename__ = 'prediction_history'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    node_id = db.Column(db.String(50), db.ForeignKey('traffic_nodes.id'), nullable=False)
    predicted_speed = db.Column(db.Float, nullable=False)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)
