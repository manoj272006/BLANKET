import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'blanketrun_auth_tokens';

export function getStoredTokens() {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens) {
  if (!tokens) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const tokens = getStoredTokens();
  const bearer = tokens?.id_token || tokens?.access_token;
  if (bearer) {
    config.headers.Authorization = `Bearer ${bearer}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const path = error?.config?.url || '';
      if (!path.includes('/auth/login') && !path.includes('/auth/register')) {
        setStoredTokens(null);
        window.dispatchEvent(new CustomEvent('blanketrun:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
