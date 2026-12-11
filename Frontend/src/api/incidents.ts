import { apiClient, fetchWithFallback } from './client';
import { Alert } from '../types/itms';
import { mockAlerts } from '../data/mockData';

export const getAlerts = async (): Promise<Alert[]> => {
  return fetchWithFallback(async () => {
    const response = await apiClient.get<any[]>('/alerts');
    if (!Array.isArray(response.data)) return mockAlerts;
    return response.data.map(alert => ({
      ...alert,
      lat: typeof alert.lat === 'number' ? alert.lat : (typeof alert.latitude === 'number' ? alert.latitude : 26.2183),
      lng: typeof alert.lng === 'number' ? alert.lng : (typeof alert.longitude === 'number' ? alert.longitude : 78.1828),
    }));
  }, mockAlerts);
};

export const updateAlertStatus = async (id: string, status: 'acknowledged' | 'resolved'): Promise<Alert> => {
  const fallbackAlert = mockAlerts.find(a => a.id === id) || mockAlerts[0];
  if (fallbackAlert) fallbackAlert.status = status;

  return fetchWithFallback(async () => {
    const response = await apiClient.patch<Alert>(`/incidents/alerts/${id}`, { status });
    return response.data;
  }, fallbackAlert);
};

export interface IncidentAnalysisPayload {
  incident_id?: string | number;
  incident_type?: string;
  class_name?: string;
  confidence?: number;
  location?: string;
  notes?: string;
}

export interface IncidentAnalysisResult {
  summary: string;
  severity: 'high' | 'medium' | 'low' | string;
  recommended_action: string;
  source: 'gemini' | 'fallback' | string;
  model: string;
  fallback_reason?: string;
}

export const analyzeIncident = async (
  payload: IncidentAnalysisPayload
): Promise<IncidentAnalysisResult> => {
  const label = payload.class_name || payload.incident_type || 'road incident';
  const loc = payload.location || 'monitored corridor';
  const fallback: IncidentAnalysisResult = {
    summary: `Detected ${label} at ${loc}. Backend offline — showing local triage estimate.`,
    severity: payload.incident_type?.includes('pothole') ? 'high' : 'medium',
    recommended_action: 'Dispatch municipal field inspection crew to verify and remediate the hazard.',
    source: 'fallback',
    model: 'offline-fallback',
    fallback_reason: 'Backend API unavailable',
  };

  return fetchWithFallback(async () => {
    const response = await apiClient.post<IncidentAnalysisResult>('/incidents/analyze', payload);
    return response.data;
  }, fallback);
};
