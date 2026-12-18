export const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.0.241:3000/api/v1",
  useMockData:
    (process.env.EXPO_PUBLIC_USE_MOCK_DATA ?? "true").toLowerCase() === "true",
};
