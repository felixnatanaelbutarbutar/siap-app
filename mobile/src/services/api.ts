import axios from 'axios';
import EncryptedStorage from 'react-native-encrypted-storage';
import { updateStorageBase } from '../utils/url';

export const PRIMARY_SERVER_URL = 'https://puterapersadajaya.co.id/api';
export const FALLBACK_SERVER_URL = 'http://43.133.136.49/api';
export const DEFAULT_SERVER_URL = FALLBACK_SERVER_URL;

export let API_BASE_URL = DEFAULT_SERVER_URL;

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

export const getApiBaseUrl = (): string => API_BASE_URL;

const applyBaseUrl = (url: string): string => {
  API_BASE_URL = url;
  api.defaults.baseURL = url;
  updateStorageBase(url);
  return url;
};

export const initApiBaseUrl = async (): Promise<string> => {
  // Coba koneksi ke domain utama HTTPS lebih dulu; jika DNS/SSL belum aktif, otomatis pakai IP VPS
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${PRIMARY_SERVER_URL}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      return applyBaseUrl(PRIMARY_SERVER_URL);
    }
  } catch {
    // Domain belum aktif atau DNS belum propagasi -> gunakan IP VPS langsung
  }
  return applyBaseUrl(FALLBACK_SERVER_URL);
};

export const setApiBaseUrl = async (url: string): Promise<string> => {
  let clean = url.trim().replace(/\/+$/, '');
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = `https://${clean}`;
  }
  return applyBaseUrl(clean);
};

// Initialize immediately
applyBaseUrl(DEFAULT_SERVER_URL);
void initApiBaseUrl();

api.interceptors.request.use(
  async (config) => {
    config.baseURL = API_BASE_URL;
    const token = await EncryptedStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // Jika domain utama gagal karena jaringan/DNS, otomatis fallback ke IP VPS
    if (!error.response && API_BASE_URL === PRIMARY_SERVER_URL) {
      applyBaseUrl(FALLBACK_SERVER_URL);
    }
    if (error.response?.status === 401) {
      await EncryptedStorage.removeItem('token');
      await EncryptedStorage.removeItem('user');
    }
    return Promise.reject(error);
  }
);
