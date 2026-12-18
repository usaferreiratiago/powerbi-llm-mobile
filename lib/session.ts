// Session state for the Ledger API: bearer token (secure storage on phones), API base URL and active organization.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

const TOKEN_KEY = "pbi-llm.token";
const URL_KEY = "pbi-llm.apiUrl";
const ORG_KEY = "pbi-llm.orgId";

export const DEFAULT_API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000"
).replace(/\/+$/, "");

interface SessionState {
  ready: boolean;
  token: string | null;
  apiUrl: string;
  orgId: string | null;
}

let state: SessionState = {
  ready: false,
  token: null,
  apiUrl: DEFAULT_API_URL,
  orgId: null,
};
const listeners = new Set<() => void>();

function update(patch: Partial<SessionState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

const secure = {
  get: (key: string) =>
    Platform.OS === "web"
      ? AsyncStorage.getItem(key)
      : SecureStore.getItemAsync(key),
  set: (key: string, value: string) =>
    Platform.OS === "web"
      ? AsyncStorage.setItem(key, value)
      : SecureStore.setItemAsync(key, value),
  remove: (key: string) =>
    Platform.OS === "web"
      ? AsyncStorage.removeItem(key)
      : SecureStore.deleteItemAsync(key),
};

export const session = {
  async load() {
    try {
      const [token, apiUrl, orgId] = await Promise.all([
        secure.get(TOKEN_KEY),
        AsyncStorage.getItem(URL_KEY),
        AsyncStorage.getItem(ORG_KEY),
      ]);
      update({
        ready: true,
        token: token || null,
        apiUrl: apiUrl || DEFAULT_API_URL,
        orgId: orgId || null,
      });
    } catch {
      update({ ready: true });
    }
  },
  getToken: () => state.token,
  getApiUrl: () => state.apiUrl,
  getOrgId: () => state.orgId,
  setToken(token: string) {
    update({ token });
    void secure.set(TOKEN_KEY, token).catch(() => undefined);
  },
  setApiUrl(url: string) {
    const apiUrl = url.trim().replace(/\/+$/, "") || DEFAULT_API_URL;
    update({ apiUrl });
    void AsyncStorage.setItem(URL_KEY, apiUrl).catch(() => undefined);
  },
  setOrgId(orgId: string | null) {
    update({ orgId });
    void (
      orgId
        ? AsyncStorage.setItem(ORG_KEY, orgId)
        : AsyncStorage.removeItem(ORG_KEY)
    ).catch(() => undefined);
  },
  clear() {
    update({ token: null, orgId: null });
    void secure.remove(TOKEN_KEY).catch(() => undefined);
    void AsyncStorage.removeItem(ORG_KEY).catch(() => undefined);
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useSession(): SessionState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
