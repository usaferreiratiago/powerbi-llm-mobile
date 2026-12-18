// Typed endpoints shared across screens. Feature-specific calls live beside their screens and use `http` directly.
import { asList, enc, http, orgPath } from "./http";
import type { Role } from "./roles";

export type SourceType = "POWER_BI" | "BIGQUERY" | "OTHER";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export interface Me {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  jobTitle?: string | null;
  phone?: string | null;
  memberships: {
    role: Role;
    organization: Pick<Organization, "id" | "name" | "slug">;
  }[];
}

export interface SemanticModel {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  sourceType: SourceType;
  status: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Measure {
  id: string;
  semanticModelId: string;
  name: string;
  expression: string;
  description: string | null;
  businessDefinition: string | null;
  synonyms: string[];
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeasureInput {
  name: string;
  expression: string;
  description?: string;
  businessDefinition?: string;
  synonyms?: string[];
}

export interface GlossaryTerm {
  id: string;
  term: string;
  definition: string;
  synonyms: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export interface TmdlDocument {
  id: string;
  organizationId: string;
  semanticModelId: string | null;
  name: string;
  tableName: string | null;
  rawContent: string;
  enrichedContent: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  createdGlossaryTermsCount?: number;
}

const model = (orgId: string, modelId: string) =>
  `${orgPath(orgId)}/semantic-models/${enc(modelId)}`;

export const api = {
  health: () =>
    http<unknown>("GET", "/health/ready", undefined, { auth: false }),
  login: (body: { email: string; password: string }) =>
    http<{ accessToken: string }>("POST", "/auth/login", body, { auth: false }),
  register: (body: {
    email: string;
    name: string;
    password: string;
    organizationName: string;
  }) =>
    http<{ accessToken: string; organizationId: string }>(
      "POST",
      "/auth/register",
      body,
      { auth: false },
    ),
  forgotPassword: (body: { email: string }) =>
    http<{ message: string }>("POST", "/auth/forgot-password", body, {
      auth: false,
    }),
  resetPassword: (body: { token: string; newPassword: string }) =>
    http<{ message: string }>("POST", "/auth/reset-password", body, {
      auth: false,
    }),
  microsoftLoginUrl: () =>
    http<{ authorizationUrl: string }>(
      "GET",
      "/auth/microsoft/login",
      undefined,
      { auth: false },
    ),
  me: () => http<Me>("GET", "/auth/me"),

  org: (orgId: string) => http<Organization>("GET", orgPath(orgId)),
  models: async (orgId: string, page = 1, limit = 20) => {
    const data = await http<Paginated<SemanticModel> | SemanticModel[]>(
      "GET",
      `${orgPath(orgId)}/semantic-models?page=${page}&limit=${limit}`,
    );
    const items = asList<SemanticModel>(data);
    const total =
      !Array.isArray(data) && typeof data?.total === "number"
        ? data.total
        : items.length;
    return { items, total, page, limit };
  },
  model: (orgId: string, id: string) =>
    http<SemanticModel>("GET", model(orgId, id)),
  createModel: (
    orgId: string,
    body: { name: string; description?: string; sourceType?: SourceType },
  ) => http<SemanticModel>("POST", `${orgPath(orgId)}/semantic-models`, body),
  approveModel: (orgId: string, id: string) =>
    http<SemanticModel>("POST", `${model(orgId, id)}/approve`),
  deleteModel: (orgId: string, id: string) =>
    http<void>("DELETE", model(orgId, id)),
  llmContext: (orgId: string, id: string) =>
    http<unknown>("GET", `${model(orgId, id)}/llm-context`),

  measures: async (orgId: string, modelId: string) =>
    asList<Measure>(
      await http<unknown>("GET", `${model(orgId, modelId)}/measures`),
    ),
  createMeasure: (orgId: string, modelId: string, body: MeasureInput) =>
    http<Measure>("POST", `${model(orgId, modelId)}/measures`, body),
  updateMeasure: (
    orgId: string,
    modelId: string,
    id: string,
    body: Partial<MeasureInput>,
  ) =>
    http<Measure>(
      "PATCH",
      `${model(orgId, modelId)}/measures/${enc(id)}`,
      body,
    ),
  setMeasureApproval: (
    orgId: string,
    modelId: string,
    id: string,
    approve: boolean,
  ) =>
    http<Measure>(
      "POST",
      `${model(orgId, modelId)}/measures/${enc(id)}/${approve ? "approve" : "revoke"}`,
    ),
  deleteMeasure: (orgId: string, modelId: string, id: string) =>
    http<void>("DELETE", `${model(orgId, modelId)}/measures/${enc(id)}`),
  importMeasuresFromTmdl: (
    orgId: string,
    modelId: string,
    body: {
      tmdlContent: string;
      targetTable: string;
      overwriteExisting: boolean;
    },
  ) =>
    http<{
      tableName: string;
      totalParsed: number;
      createdCount: number;
      updatedCount: number;
      skippedCount: number;
    }>("POST", `${model(orgId, modelId)}/measures/import-tmdl`, body),

  glossary: async (orgId: string) =>
    asList<GlossaryTerm>(
      await http<unknown>("GET", `${orgPath(orgId)}/glossary`),
    ),
  createTerm: (
    orgId: string,
    body: { term: string; definition: string; synonyms?: string[] },
  ) => http<GlossaryTerm>("POST", `${orgPath(orgId)}/glossary`, body),
  updateTerm: (
    orgId: string,
    id: string,
    body: { term?: string; definition?: string; synonyms?: string[] },
  ) =>
    http<GlossaryTerm>("PATCH", `${orgPath(orgId)}/glossary/${enc(id)}`, body),
  deleteTerm: (orgId: string, id: string) =>
    http<void>("DELETE", `${orgPath(orgId)}/glossary/${enc(id)}`),

  tmdlDocuments: async (orgId: string) =>
    asList<TmdlDocument>(await http<unknown>("GET", `${orgPath(orgId)}/tmdl`)),
};

export const qk = {
  me: ["me"] as const,
  org: (id: string) => ["org", id] as const,
  models: (id: string, page = 1) => ["org", id, "models", page] as const,
  model: (id: string, modelId: string) =>
    ["org", id, "model", modelId] as const,
  measures: (id: string, modelId: string) =>
    ["org", id, "model", modelId, "measures"] as const,
  llm: (id: string, modelId: string) =>
    ["org", id, "model", modelId, "llm"] as const,
  glossary: (id: string) => ["org", id, "glossary"] as const,
  tmdl: (id: string) => ["org", id, "tmdl"] as const,
  feature: (
    id: string,
    ...parts: (string | number | boolean | null | undefined)[]
  ) => ["org", id, ...parts] as const,
};
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
