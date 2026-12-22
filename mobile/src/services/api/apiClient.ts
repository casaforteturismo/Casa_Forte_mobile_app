import axios from "axios";
import { env } from "@config/env";
import { authService } from "@services/auth/authService";
import { demoApiAdapter } from "@features/demo/demoApi";

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 15000,
  ...(env.demoMode ? { adapter: demoApiAdapter } : {}),
  headers: {
    "content-type": "application/json"
  }
});

apiClient.interceptors.request.use(async (config) => {
  if (env.demoMode) return config;
  const token = await authService.getAccessToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;

    if (status === 401 || status === 403) {
      // Centralize session expiration handling in the auth feature.
    }

    return Promise.reject(error);
  }
);
