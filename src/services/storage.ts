
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export const ACCESS_TOKEN_KEY = "ledger.accessToken";
export const REFRESH_TOKEN_KEY = "ledger.refreshToken";

const AUTH_STORAGE_KEYS = [
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
];

export const tokenStorage = {
  async get(key: string = ACCESS_TOKEN_KEY): Promise<string | null> {
    if (Platform.OS === "web") {
      if (typeof window === "undefined") {
        return null;
      }

      return window.localStorage.getItem(key);
    }

    return SecureStore.getItemAsync(key);
  },

  async set(
    key: string,
    value: string,
  ): Promise<void> {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(key, value);
      }

      return;
    }

    await SecureStore.setItemAsync(key, value);
  },

  async remove(key: string): Promise<void> {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(key);
      }

      return;
    }

    await SecureStore.deleteItemAsync(key);
  },

  async clear(): Promise<void> {
    await Promise.all(
      AUTH_STORAGE_KEYS.map((key) => this.remove(key)),
    );
  },
};

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
