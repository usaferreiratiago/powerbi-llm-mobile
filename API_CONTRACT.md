# Backend integration contract

This mobile repository is intentionally a separate client; it does not duplicate the NestJS backend.

Before switching off demo mode, verify each route and DTO against the current backend controllers and Swagger/OpenAPI document.

| Mobile operation | Proposed route key | Verify in backend |
|---|---|---|
| Sign in | `auth.login` | Existing auth strategy, request DTO, token response |
| Current user | `auth.me` | Current-user endpoint and profile DTO |
| Organizations | `organizations.list` | Organization membership/permissions |
| Semantic models | `semanticModels.list` | Workspace/model filters and response shape |
| Model detail | `semanticModels.get` | Tables, columns, relationships, measures |
| Glossary | `glossary.list` | Search/filter/pagination DTO |
| AI improvements | `measures.aiImprovements` | Existing AI-improved measures endpoints |
| Approve/reject | `measures.reviewImprovement` | Existing review status endpoint |
| Assistant | `ai.ask` | Existing AI controller request/response |

Route defaults are centralized in `src/config/api-contract.ts`. Keep route names and DTO conversion in that file/service rather than scattering URLs across screens.

Authentication uses Expo SecureStore for the access token. Do not store client secrets, service-principal secrets, or long-lived credentials in the mobile app. Microsoft Entra interactive sign-in should be implemented using the backend-supported OAuth flow and a native redirect URI; never embed the backend's Entra client secret in the app.
