import axios, { AxiosError } from 'axios';

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 60000,
});

/** Turn any API failure into a readable message. */
export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError<{ error?: string; detail?: string }>;
    if (e.response?.data?.error) return e.response.data.error;
    if (e.response?.data?.detail) return String(e.response.data.detail);
    if (e.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
    if (!e.response) return `Cannot reach the TRIP.AI backend at ${API_BASE_URL}. Is it running?`;
    return `Request failed (${e.response.status}).`;
  }
  return err instanceof Error ? err.message : 'Unexpected error';
}
