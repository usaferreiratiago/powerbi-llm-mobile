export const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api',
  useMockData: (process.env.EXPO_PUBLIC_USE_MOCK_DATA ?? 'true').toLowerCase() === 'true',
};
