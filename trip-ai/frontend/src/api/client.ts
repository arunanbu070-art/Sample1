import axios, { AxiosError } from 'axios';

/** Build-time default; can be overridden per browser on the Settings page. */
export const DEFAULT_API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';
const OVERRIDE_KEY = 'tripai.apiBaseUrl';

function readOverride(): string | null {
  try { return localStorage.getItem(OVERRIDE_KEY); } catch { return null; }
}

let apiBase = readOverride() || DEFAULT_API_BASE_URL;

export const apiClient = axios.create({
  baseURL: apiBase,
  headers: { 'Content-Type': 'application/json' },
  // Generous: on free hosting a sleeping backend can take about a minute to wake up.
  timeout: 120000,
});

export function getApiBaseUrl(): string { return apiBase; }

/** Point the app at another backend (empty string restores the default). */
export function setApiBaseUrl(url: string) {
  const v = url.trim().replace(/\/+$/, '');
  apiBase = v || DEFAULT_API_BASE_URL;
  apiClient.defaults.baseURL = apiBase;
  try {
    if (v && v !== DEFAULT_API_BASE_URL) localStorage.setItem(OVERRIDE_KEY, v);
    else localStorage.removeItem(OVERRIDE_KEY);
  } catch { /* storage unavailable: the change lasts for this session only */ }
}

/** Turn any API failure into a readable message. */
export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError<{ error?: string; detail?: string }>;
    if (e.response?.data?.error) return e.response.data.error;
    if (e.response?.data?.detail) return String(e.response.data.detail);
    if (e.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
    if (!e.response) return `Cannot reach the TRIP.AI backend at ${apiBase}. Is it running? (You can change the address in Settings.)`;
    return `Request failed (${e.response.status}).`;
  }
  return err instanceof Error ? err.message : 'Unexpected error';
}
