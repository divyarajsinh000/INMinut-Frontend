import { logger } from '@/utils/logger';
import axios from 'axios';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  "https://api.inminut.com/"
if (!API_BASE_URL) {
  throw new Error('EXPO_PUBLIC_API_URL missing');
}
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (__DEV__) {
    logger('API Request:', {
      method: config.method,
      url: /\/api\/guest-users(?:\/|$)/.test(config.url || "") ? "/api/guest-users/[redacted]" : `${config.baseURL}${config.url}`,
      data: /\/api\/(guest-users|notifications)(?:\/|$)/.test(config.url || "") ? undefined : config.data,
    });
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (__DEV__) {
      logger('API Error:', {
        baseURL: error?.config?.baseURL,
        url: /\/api\/guest-users(?:\/|$)/.test(error?.config?.url || "") ? "/api/guest-users/[redacted]" : error?.config?.url,
        message: error?.message,
        status: error?.response?.status,
        data: /\/api\/(guest-users|notifications)(?:\/|$)/.test(error?.config?.url || "") ? undefined : error?.response?.data,
      });
    }

    return Promise.reject(error);
  }
);

export default apiClient;