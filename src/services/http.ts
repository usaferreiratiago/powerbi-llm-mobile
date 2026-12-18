/* eslint-disable import/no-named-as-default-member */

import axios from "axios";

import { env } from "@/src/config/env";
import { ACCESS_TOKEN_KEY, tokenStorage } from "@/src/services/storage";

export const http = axios.create({
  baseURL: env.apiUrl,
  timeout: 20000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

http.interceptors.request.use(async (config) => {
  const token = await tokenStorage.get(ACCESS_TOKEN_KEY);

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    delete config.headers.Authorization;
  }

  return config;
});
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
