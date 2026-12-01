import { apiClient } from '../api/client';

export interface TrafficPrediction {
  node_id: string;
  predicted_speed: number;
  timestamp: string;
}

export const getTrafficPrediction = async (nodeId: string): Promise<TrafficPrediction> => {
  const response = await apiClient.get(`/traffic/predict/${nodeId}`);
  return response.data;
};

export const getAvailableNodes = async (): Promise<string[]> => {
  const response = await apiClient.get('/traffic/routes/nodes');
  return response.data.nodes;
};

export const getRouteOptimization = async (startNodeId: string, endNodeId: string, hour?: number, dayOfWeek?: number, strategy?: string) => {
  const payload: any = {
    start_node: startNodeId,
    end_node: endNodeId,
  };
  
  if (hour !== undefined) payload.hour = hour;
  if (dayOfWeek !== undefined) payload.day_of_week = dayOfWeek;
  if (strategy !== undefined) payload.strategy = strategy;

  const response = await apiClient.post('/traffic/routes/optimize', payload);
  return response.data;
};

