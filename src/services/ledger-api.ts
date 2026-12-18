import { env } from '@/src/config/env';
import { apiContract } from '@/src/config/api-contract';
import { http } from './http';
import { dashboardSummary, glossaryTerms, initialImprovements, models, profile } from './mock-data';
import type { Improvement, SemanticModel } from '@/src/types/domain';

export const ledgerApi = {
  async login(email: string, password: string) {
    if (env.useMockData) return { access_token: 'demo-token', user: profile };
    const { data } = await http.post(apiContract.auth.login, { email, password });
    return data as { access_token: string; user?: unknown };
  },
  async getDashboard() {
    if (env.useMockData) return dashboardSummary;
    const { data } = await http.get(apiContract.dashboard.summary);
    return data;
  },
  async getModels(): Promise<SemanticModel[]> {
    if (env.useMockData) return models;
    const { data } = await http.get(apiContract.semanticModels.list);
    return Array.isArray(data) ? data : data.items ?? [];
  },
  async getModel(id: string): Promise<SemanticModel | undefined> {
    if (env.useMockData) return models.find(model => model.id === id);
    const { data } = await http.get(apiContract.semanticModels.detail(id));
    return data;
  },
  async getGlossary() {
    if (env.useMockData) return glossaryTerms;
    const { data } = await http.get(apiContract.glossary.list);
    return Array.isArray(data) ? data : data.items ?? [];
  },
  async getImprovements(): Promise<Improvement[]> {
    if (env.useMockData) return initialImprovements;
    const { data } = await http.get(apiContract.measures.improvements);
    return Array.isArray(data) ? data : data.items ?? [];
  },
  async reviewImprovement(id: string, status: 'approved' | 'rejected') {
    if (env.useMockData) return { id, status };
    const { data } = await http.patch(apiContract.measures.review(id), { status });
    return data;
  },
  async askAssistant(question: string) {
    if (env.useMockData) return `I can help you explore your semantic models. For “${question}”, connect the mobile client to the AI chat endpoint to receive organization-specific results.`;
    const { data } = await http.post(apiContract.ai.ask, { message: question });
    return data.answer ?? data.message ?? JSON.stringify(data);
  },
};
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */

