export type SemanticModel = {
  id: string; name: string; platform: 'Power BI' | 'Tableau' | 'Looker' | 'Microsoft Fabric';
  lastSynced: string; tables: number; measures: number; dimensions: number; relationships: number;
  health: number;
};
export type GlossaryTerm = { id: string; acronym?: string; term: string; definition: string; domain: string; models: number };
export type Improvement = { id: string; title: string; description: string; category: string; status: 'pending' | 'approved' | 'rejected' };
export type DashboardSummary = { semanticModels: number; measures: number; glossaryTerms: number; pendingImprovements: number; modelHealth: number };
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; createdAt: string };
export type UserProfile = { id: string; name: string; email: string; organizationName: string; memberCount: number };
