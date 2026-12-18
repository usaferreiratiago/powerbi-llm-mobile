import axios from 'axios';
import { env } from '@/config/env';
import { tokenStorage } from './storage';

export const http = axios.create({
  baseURL: env.apiUrl,
  timeout: 20000,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});
http.interceptors.request.use(async config => {
  const token = await tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
