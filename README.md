# Ledger Mobile — `powerbi-llm-mobile`

React Native + Expo application for iOS and Android, following the approved **Ledger** mobile concept and the yellow Power BI-inspired visual identity.

## Stack

- Expo SDK 58 / React Native 0.88 / React 19
- TypeScript, Expo Router (file-based navigation)
- i18next + react-i18next (same internationalization approach as `powerbi-llm-frontend`)
- TanStack Query, Axios, SecureStore, AsyncStorage

## Requirements

- Node.js 22 LTS (Expo SDK 58 toolchain)
- npm
- Expo Go compatible with SDK 58, or an iOS/Android development build
- For iOS native builds: macOS with Xcode

## Run locally

```bash
git clone https://github.com/usaferreiratiago/powerbi-llm-mobile.git
cd powerbi-llm-mobile
npm install
cp .env.example .env
npx expo start
```

Use `a` for Android emulator or `i` for iOS simulator. For a physical device, set `EXPO_PUBLIC_API_URL` to the host machine's LAN IP, not `localhost`.

## Demo mode and backend integration

The app starts in **demo mode** (`EXPO_PUBLIC_USE_MOCK_DATA=true`) so all primary screens can be explored without a backend. Demo data is clearly isolated in `src/services/mock-data.ts`.

To connect the NestJS backend:

1. Set `EXPO_PUBLIC_USE_MOCK_DATA=false`.
2. Set `EXPO_PUBLIC_API_URL` to the reachable backend URL.
3. Review `src/config/api-contract.ts` and map each operation to the exact routes and DTOs exposed by the current `powerbi-llm` backend.
4. Implement/adjust request and response mapping in `src/services/ledger-api.ts`.
5. Configure the backend CORS policy for the mobile development environment if the API is also used by web clients. Native mobile requests do not use browser CORS, but network reachability and authentication still apply.

**Important integration boundary:** the public frontend repository confirms the React/Vite stack and i18next packages, but the complete NestJS route/DTO contract was not available during generation. Therefore, API route names in `api-contract.ts` are an explicit integration map, not a claim that those exact routes already exist. The app does not silently pretend remote operations succeeded: demo mode is local; API mode surfaces server errors.

## Internationalization

The app uses the same `i18next` + `react-i18next` libraries as the web frontend. Locale resources are organized as one JSON file per language under `src/i18n/locales/`.

Supported locales are limited to `EN (US)`, `PT (BR)`, `ES`, `FR`, `DE`, and `IT`. English (United States) is the fallback. The language selector persists the selected locale, and previously stored `en` / `pt` preferences are migrated automatically.

## Main screens

- Sign in
- Dashboard / overview
- Semantic models
- Model explorer (overview, tables, measures, relationships)
- AI assistant
- AI improvements (approve/reject interaction)
- Business glossary
- More / profile / organization / integrations / language

## Repository layout

```text
app/
  (app)/               # authenticated tab routes
  _layout.tsx
  index.tsx             # sign-in / session gate
src/
  components/           # shared UI components
  config/               # environment and API contract
  i18n/                 # i18next setup and locale resources
  services/             # API client, auth, mock data
  theme/                # colors, spacing, typography
  types/                # domain contracts
.github/workflows/      # CI checks
```

## Quality checks

```bash
npm run typecheck
npx expo-doctor
```

CI runs dependency installation and TypeScript checks. Native builds and App Store / Play Store submission require EAS credentials and signing configuration.
