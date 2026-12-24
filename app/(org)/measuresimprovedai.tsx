// Measures Improved AI: manage, analyze, approve, optimize, and export AI-improved DAX measures.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  confirm,
  EmptyState,
  ErrorBox,
  Field,
  icons,
  KeyValue,
  Screen,
  Sheet,
  StatusBadge,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { saveAndShare } from "@/lib/files";
import { asList, enc, errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type ApprovalFilter = "all" | "approved" | "unapproved";

interface SemanticModelSummary {
  id: string;
  name: string;
  description?: string | null;
  sourceType?: string;
  status?: string;
  version?: number;
}

interface MeasureSummary {
  id: string;
  organizationId?: string;
  semanticModelId?: string;
  name: string;
  expression: string;
}

interface MeasuresImprovedAiRecord {
  id: string;
  organizationId: string;
  semanticModelId: string;
  sourceMeasureId: string | null;
  name: string;
  expression: string;
  description?: string | null;
  businessDefinition?: string | null;
  synonyms: string[];
  approved: boolean;
  improvementComparison?: string | null;
  improvementPercentage: number;
  createdAt?: string;
  updatedAt?: string;
}

interface DaxRuleFinding {
  ruleId: string;
  title: string;
  severity: "HIGH" | "MEDIUM" | "LOW";
  performanceImpactPoints: number;
  detail: string;
}

interface DaxAnalysisResult {
  measureName: string;
  originalExpression: string;
  improvedExpression: string;
  improvementPercentage: number;
  improvementComparison: string;
  improvementsSummaryDescription: string;
  findings: DaxRuleFinding[];
}

interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface McpManifestResponse {
  name: string;
  version: string;
  protocolVersion: string;
  capabilities: { tools: Record<string, unknown> };
  tools: McpToolDefinition[];
}

interface OptimizeMeasuresBatchResult {
  organizationId: string;
  semanticModelId?: string;
  processedCount: number;
}

interface FormState {
  [key: string]: string;
  name: string;
  semanticModelId: string;
  sourceMeasureId: string;
  expression: string;
  businessDefinition: string;
  description: string;
  synonyms: string;
  improvementComparison: string;
  improvementPercentage: string;
}

const LIMITS = {
  name: 200,
  description: 4000,
  businessDefinition: 2000,
  synonyms: 50,
} as const;

const EMPTY_FORM: FormState = {
  name: "",
  semanticModelId: "",
  sourceMeasureId: "",
  expression: "",
  businessDefinition: "",
  description: "",
  synonyms: "",
  improvementComparison: "",
  improvementPercentage: "0",
};

function parseSynonyms(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,\n]/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  );
}

function normalizeSynonyms(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === "string" ? item.trim() : String(item ?? "").trim(),
      )
      .filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((item) => String(item ?? "").trim())
            .filter(Boolean);
        }
      } catch {
        // Fallback to delimiter parsing.
      }
    }
    return parseSynonyms(trimmed);
  }
  return [];
}

function normalizeRecord(
  raw: MeasuresImprovedAiRecord,
): MeasuresImprovedAiRecord {
  const gain = Number(raw.improvementPercentage);
  return {
    ...raw,
    synonyms: normalizeSynonyms(raw.synonyms),
    approved: Boolean(raw.approved),
    improvementPercentage: Number.isFinite(gain) ? gain : 0,
  };
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: number }).status;
  return status === 404;
}

function buildImprovedQueryString(orgId: string, modelId: string): string {
  const params = new URLSearchParams({ organizationId: orgId });
  if (modelId) params.set("semanticModelId", modelId);
  return params.toString();
}

export default function MeasuresImprovedAiScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [selectedModelId, setSelectedModelId] = useState("");
  const [overwriteExisting, setOverwriteExisting] = useState(true);
  const [selectedMeasureIds, setSelectedMeasureIds] = useState<string[]>([]);

  const [search, setSearch] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("all");

  // Editor sheet state
  const [editing, setEditing] = useState<
    MeasuresImprovedAiRecord | "new" | null
  >(null);
  const [approvedDraft, setApprovedDraft] = useState(false);
  const editorForm = useForm(EMPTY_FORM);
  const setEditorValuesRef = useRef(editorForm.setValues);
  setEditorValuesRef.current = editorForm.setValues;
  const initializedEditKeyRef = useRef<string | null>(null);
  const ev = editorForm.values;

  // Analyzer sheet state
  const [analyzerOpen, setAnalyzerOpen] = useState(false);
  const [analyzerName, setAnalyzerName] = useState("Gross Margin %");
  const [analyzerExpr, setAnalyzerExpr] = useState(
    "Sales[GrossProfit] / Sales[TotalRevenue]",
  );
  const [analysisResult, setAnalysisResult] =
    useState<DaxAnalysisResult | null>(null);

  // Diff sheet state
  const [inspectingDiff, setInspectingDiff] =
    useState<MeasuresImprovedAiRecord | null>(null);

  // Exported TMDL preview sheet state
  const [exportedTmdl, setExportedTmdl] = useState<string | null>(null);

  useEffect(() => {
    setSelectedModelId("");
    setSelectedMeasureIds([]);
    setSearch("");
    setApprovalFilter("all");
    setEditing(null);
    initializedEditKeyRef.current = null;
    setAnalyzerOpen(false);
    setAnalysisResult(null);
    setInspectingDiff(null);
    setExportedTmdl(null);
  }, [orgId]);

  const modelsQuery = useOrgQuery<SemanticModelSummary[]>(orgId, "/models", {
    select: (raw) => asList<SemanticModelSummary>(raw),
  });

  const measuresQuery = useOrgQuery<MeasureSummary[]>(
    orgId,
    selectedModelId ? `/models/${enc(selectedModelId)}/measures` : "/measures",
    {
      enabled: Boolean(orgId),
      select: (raw) => asList<MeasureSummary>(raw),
    },
  );

  const improvedQuery = useQuery<MeasuresImprovedAiRecord[]>({
    queryKey: ["measures-improved-ai", orgId, selectedModelId],
    enabled: Boolean(orgId),
    staleTime: 15_000,
    retry: 1,
    queryFn: async () => {
      const qs = buildImprovedQueryString(orgId, selectedModelId);
      const raw = await http<unknown>("GET", `/measures-improved-ai?${qs}`);
      return asList<MeasuresImprovedAiRecord>(raw).map(normalizeRecord);
    },
  });

  const manifestQuery = useQuery<McpManifestResponse>({
    queryKey: ["measures-improved-ai", "mcp-manifest"],
    enabled: Boolean(orgId),
    staleTime: 60_000,
    retry: 1,
    queryFn: () =>
      http<McpManifestResponse>("GET", "/measures-improved-ai/mcp/manifest"),
  });

  const models = useMemo(
    () => (Array.isArray(modelsQuery.data) ? modelsQuery.data : []),
    [modelsQuery.data],
  );
  const sourceMeasures = useMemo(
    () => (Array.isArray(measuresQuery.data) ? measuresQuery.data : []),
    [measuresQuery.data],
  );
  const records = useMemo(
    () => (Array.isArray(improvedQuery.data) ? improvedQuery.data : []),
    [improvedQuery.data],
  );
  const mcpManifest = manifestQuery.data;
  const fallbackModelId = selectedModelId || models[0]?.id || "";

  useEffect(() => {
    if (!models.length) return;
    if (!selectedModelId || !models.some((m) => m.id === selectedModelId)) {
      setSelectedModelId(models[0].id);
    }
  }, [models, selectedModelId]);

  const editingKey =
    editing === null
      ? null
      : editing === "new"
        ? `new:${fallbackModelId}`
        : `edit:${editing.id}:${editing.updatedAt ?? ""}:${String(editing.approved)}`;

  useEffect(() => {
    if (!editing || !editingKey) {
      initializedEditKeyRef.current = null;
      return;
    }
    if (initializedEditKeyRef.current === editingKey) {
      return;
    }
    initializedEditKeyRef.current = editingKey;

    if (editing === "new") {
      setEditorValuesRef.current({
        ...EMPTY_FORM,
        semanticModelId: fallbackModelId,
      });
      setApprovedDraft(false);
      return;
    }

    setEditorValuesRef.current({
      name: editing.name,
      semanticModelId: editing.semanticModelId,
      sourceMeasureId: editing.sourceMeasureId ?? "",
      expression: editing.expression,
      businessDefinition: editing.businessDefinition ?? "",
      description: editing.description ?? "",
      synonyms: editing.synonyms.join(", "),
      improvementComparison: editing.improvementComparison ?? "",
      improvementPercentage: String(editing.improvementPercentage ?? 0),
    });
    setApprovedDraft(Boolean(editing.approved));
  }, [editing, editingKey, fallbackModelId]);

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: ["measures-improved-ai"],
    });
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/measures"),
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((item) => {
      if (selectedModelId && item.semanticModelId !== selectedModelId) {
        return false;
      }
      if (approvalFilter === "approved" && !item.approved) return false;
      if (approvalFilter === "unapproved" && item.approved) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.expression.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        (item.businessDefinition ?? "").toLowerCase().includes(q) ||
        item.synonyms.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [records, selectedModelId, approvalFilter, search]);

  const saveRecord = useMutation({
    mutationFn: () => {
      const name = ev.name.trim();
      const semanticModelId = ev.semanticModelId.trim() || fallbackModelId;
      const expression = ev.expression.trim();
      const synonyms = parseSynonyms(ev.synonyms);
      const gain = Number(ev.improvementPercentage);
      const improvementPercentage = Number.isFinite(gain)
        ? Math.min(100, Math.max(0, gain))
        : 0;

      if (editing && editing !== "new") {
        return http<MeasuresImprovedAiRecord>(
          "PATCH",
          `/measures-improved-ai/${enc(editing.id)}`,
          {
            name,
            expression,
            businessDefinition: ev.businessDefinition.trim() || null,
            description: ev.description.trim() || null,
            synonyms,
            improvementComparison: ev.improvementComparison.trim() || null,
            improvementPercentage,
            approved: approvedDraft,
          },
        );
      }

      return http<MeasuresImprovedAiRecord>("POST", "/measures-improved-ai", {
        organizationId: orgId,
        semanticModelId,
        sourceMeasureId: ev.sourceMeasureId.trim() || undefined,
        name,
        expression,
        businessDefinition: ev.businessDefinition.trim() || undefined,
        description: ev.description.trim() || undefined,
        synonyms,
        improvementComparison: ev.improvementComparison.trim() || undefined,
        improvementPercentage,
        approved: approvedDraft,
      });
    },
    onSuccess: (saved) => {
      refresh();
      const wasCreate = editing === "new";
      initializedEditKeyRef.current = null;
      setEditing(null);
      toast.show({
        message: wasCreate
          ? t('"{{name}}" created successfully.', { name: saved.name })
          : t('"{{name}}" updated successfully.', { name: saved.name }),
      });
    },
  });

  const toggleApproval = useMutation({
    mutationFn: (record: MeasuresImprovedAiRecord) =>
      http<MeasuresImprovedAiRecord>(
        "PATCH",
        `/measures-improved-ai/${enc(record.id)}`,
        { approved: !record.approved },
      ),
    onSuccess: (updated) => {
      refresh();
      toast.show({
        message: updated.approved
          ? t('"{{name}}" approved.', { name: updated.name })
          : t('"{{name}}" approval revoked.', { name: updated.name }),
      });
    },
    onError: (err) => toast.show({ message: errorMessage(err) }),
  });

  const removeRecord = useMutation({
    mutationFn: (record: MeasuresImprovedAiRecord) =>
      http<void>("DELETE", `/measures-improved-ai/${enc(record.id)}`),
    onSuccess: (_data, record) => {
      refresh();
      toast.show({
        message: t('"{{name}}" deleted successfully.', { name: record.name }),
      });
    },
    onError: (err) => toast.show({ message: errorMessage(err) }),
  });

  const optimizeBatch = useMutation({
    mutationFn: () =>
      http<OptimizeMeasuresBatchResult>(
        "POST",
        "/measures-improved-ai/mcp/optimize-measures",
        {
          organizationId: orgId,
          ...(selectedModelId ? { semanticModelId: selectedModelId } : {}),
          ...(selectedMeasureIds.length > 0
            ? { measureIds: selectedMeasureIds }
            : {}),
          overwriteExisting,
        },
      ),
    onSuccess: (res) => {
      refresh();
      toast.show({
        message: t(
          "AI & MCP iterated through {{count}} measure expression(s) and updated MeasuresImprovedAi.",
          { count: res.processedCount ?? 0 },
        ),
      });
    },
    onError: (err) =>
      toast.show({
        message: errorMessage(
          err,
          t("Failed to optimize measures with AI & MCP."),
        ),
      }),
  });

  const analyzeDax = useMutation({
    mutationFn: async () => {
      const rpc = await http<{
        result?: { content?: Array<{ type?: string; text?: string }> };
        error?: { message?: string };
      }>("POST", "/measures-improved-ai/mcp/rpc", {
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: "analyze_dax_measure",
          arguments: {
            name: analyzerName.trim() || "Measure",
            expression: analyzerExpr,
          },
        },
      });

      if (rpc.error?.message) throw new Error(rpc.error.message);
      const rawText = rpc.result?.content?.[0]?.text;
      if (!rawText) throw new Error(t("MCP tool returned an empty response."));
      return JSON.parse(rawText) as DaxAnalysisResult;
    },
    onSuccess: (parsed) => setAnalysisResult(parsed),
  });

  const exportTmdl = useMutation({
    mutationFn: () => {
      const params = new URLSearchParams({ organizationId: orgId });
      if (selectedModelId) params.set("semanticModelId", selectedModelId);
      if (approvalFilter === "approved") params.set("approvedOnly", "true");
      return http<string>(
        "GET",
        `/measures-improved-ai/export/tmdl?${params.toString()}`,
      );
    },
    onSuccess: (text) => {
      setExportedTmdl(text);
      toast.show({
        message: t("Exported {{file}} with all AI-improved DAX expressions.", {
          file: "_measure.tmdl",
        }),
      });
    },
    onError: (err) =>
      toast.show({
        message: errorMessage(
          err,
          t("Failed to export {{file}}.", { file: "_measure.tmdl" }),
        ),
      }),
  });

  const shareExportedTmdl = async (content: string) => {
    try {
      await saveAndShare("_measure.tmdl", content, "text/plain");
    } catch {
      toast.show({ message: t("The file could not be shared.") });
    }
  };

  const askDelete = async (record: MeasuresImprovedAiRecord) => {
    const confirmed = await confirm({
      title: t("Delete measure"),
      message: t(
        "Delete {{name}}? This removes the AI-improved measure and cannot be undone.",
        { name: record.name },
      ),
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) removeRecord.mutate(record);
  };

  const toggleSourceMeasure = (id: string) => {
    setSelectedMeasureIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openCreate = () => {
    saveRecord.reset();
    initializedEditKeyRef.current = null;
    setEditing("new");
  };

  const openEdit = (record: MeasuresImprovedAiRecord) => {
    saveRecord.reset();
    initializedEditKeyRef.current = null;
    setEditing(record);
  };

  const closeEditor = () => {
    initializedEditKeyRef.current = null;
    setEditing(null);
  };

  const endpointNotFound = isNotFoundError(improvedQuery.error);

  const renderRecordCard = (item: MeasuresImprovedAiRecord) => (
    <Card>
      <View className="flex-row items-start justify-between gap-item">
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="font-body-semibold text-[16px] leading-[22px] text-foreground"
          >
            {item.name}
          </Text>
          <Text className="font-mono text-[12px] text-emerald-700">
            +{item.improvementPercentage ?? 0}%
          </Text>
        </View>
        <StatusBadge
          status={item.approved ? "APPROVED" : "UNAPPROVED"}
          label={item.approved ? t("Approved") : t("Unapproved")}
        />
      </View>

      <ScrollView horizontal className="rounded-md bg-muted p-2.5">
        <Text className="font-mono text-[12px] leading-[18px] text-foreground">
          {item.expression}
        </Text>
      </ScrollView>

      {item.businessDefinition ? <Body>{item.businessDefinition}</Body> : null}

      {item.description && item.description !== item.businessDefinition ? (
        <Body muted>{item.description}</Body>
      ) : null}

      {item.synonyms.length > 0 ? (
        <KeyValue label={t("Synonyms")} value={item.synonyms.join(", ")} />
      ) : null}

      <View className="flex-row flex-wrap gap-stack">
        {item.improvementComparison ? (
          <Btn
            small
            variant="secondary"
            label={t("Diff")}
            onPress={() => setInspectingDiff(item)}
          />
        ) : null}
        {canAdmin ? (
          <Btn
            small
            variant="secondary"
            label={item.approved ? t("Revoke") : t("Approve")}
            loading={
              toggleApproval.isPending &&
              toggleApproval.variables?.id === item.id
            }
            onPress={() => toggleApproval.mutate(item)}
          />
        ) : null}
        <Btn
          small
          variant="ghost"
          label={t("Edit")}
          icon={icons.edit}
          onPress={() => openEdit(item)}
        />
        {canAdmin ? (
          <Btn
            small
            variant="ghost"
            label={t("Delete")}
            icon={icons.trash}
            loading={
              removeRecord.isPending && removeRecord.variables?.id === item.id
            }
            onPress={() => void askDelete(item)}
          />
        ) : null}
      </View>
    </Card>
  );

  const emptyContent =
    improvedQuery.isLoading ? undefined : endpointNotFound ? (
      <EmptyState
        icon={icons.key}
        title={t("MeasuresImprovedAi endpoint returned 404")}
        hint={t(
          "Verify that /api/v1/measures-improved-ai is registered and reachable on the backend.",
        )}
        action={
          <Btn
            label={t("Retry")}
            onPress={() => void improvedQuery.refetch()}
          />
        }
      />
    ) : (
      <EmptyState
        icon={icons.key}
        title={
          records.length === 0
            ? t("No AI-improved measures yet")
            : t("No measures match your current filter.")
        }
        hint={t(
          "Run AI optimization to iterate through Measure expressions one by one, analyze a single DAX formula, or create a measure manually.",
        )}
        action={
          <Btn
            label={t("+ New measure")}
            icon={icons.plus}
            onPress={openCreate}
          />
        }
      />
    );

  return (
    <>
      <Screen<MeasuresImprovedAiRecord>
        title={t("AI-Improved DAX Measures")}
        description={
          mcpManifest
            ? `${t(
                "Iterate through Measure expressions one by one with AI & MCP best practices, automatically persist improved DAX expressions in MeasuresImprovedAi, and export a complete {{file}} file.",
                { file: "_measure.tmdl" },
              )} · ${mcpManifest.name} v${mcpManifest.version}`
            : t(
                "Iterate through Measure expressions one by one with AI & MCP best practices, automatically persist improved DAX expressions in MeasuresImprovedAi, and export a complete {{file}} file.",
                { file: "_measure.tmdl" },
              )
        }
        actions={[
          {
            icon: icons.plus,
            label: t("+ New measure"),
            onPress: openCreate,
          },
        ]}
        refreshing={
          improvedQuery.isRefetching ||
          modelsQuery.isRefetching ||
          measuresQuery.isRefetching
        }
        onRefresh={() => {
          void improvedQuery.refetch();
          void modelsQuery.refetch();
          void measuresQuery.refetch();
        }}
        list={
          isWide
            ? undefined
            : {
                data: filtered,
                keyExtractor: (item) => item.id,
                renderItem: renderRecordCard,
                empty: emptyContent,
              }
        }
      >
        {improvedQuery.error && !endpointNotFound ? (
          <ErrorBox
            message={errorMessage(
              improvedQuery.error,
              t(
                "An unexpected error occurred while loading AI-improved measures.",
              ),
            )}
            retryLabel={t("Try again")}
            onRetry={() => void improvedQuery.refetch()}
          />
        ) : null}

        <View
          className={cn(
            "w-full gap-item",
            isWide ? "flex-row items-start" : "flex-col",
          )}
        >
          <View className={cn(isWide ? "min-w-0 flex-[1.2]" : "w-full")}>
            <Card>
              {models.length > 0 ? (
                <Chips
                  label={t("Semantic Model")}
                  options={[
                    { value: "", label: t("All semantic models") },
                    ...models.map((m) => ({
                      value: m.id,
                      label: m.status ? `${m.name} (${m.status})` : m.name,
                    })),
                  ]}
                  value={selectedModelId}
                  onChange={(val) => {
                    setSelectedModelId(val);
                    setSelectedMeasureIds([]);
                  }}
                />
              ) : null}

              <Toggle
                label={t("Overwrite existing improved expressions")}
                value={overwriteExisting}
                onChange={setOverwriteExisting}
              />

              {sourceMeasures.length > 0 ? (
                <Chips
                  label={t(
                    "Source measures to process one by one (leave unselected to process all):",
                  )}
                  options={sourceMeasures.map((m) => ({
                    value: m.id,
                    label: selectedMeasureIds.includes(m.id)
                      ? `✓ ${m.name}`
                      : m.name,
                  }))}
                  value={selectedMeasureIds[0] ?? ""}
                  onChange={toggleSourceMeasure}
                />
              ) : null}

              <View className="flex-row flex-wrap gap-stack">
                <Btn
                  small
                  variant="secondary"
                  label={t("Analyze DAX")}
                  onPress={() => {
                    analyzeDax.reset();
                    setAnalysisResult(null);
                    setAnalyzerOpen(true);
                  }}
                />
                <Btn
                  small
                  variant="secondary"
                  label={t("Optimize with AI")}
                  loading={optimizeBatch.isPending}
                  onPress={() => optimizeBatch.mutate()}
                />
                <Btn
                  small
                  variant="secondary"
                  label={t("Export {{file}}", { file: "_measure.tmdl" })}
                  loading={exportTmdl.isPending}
                  onPress={() => exportTmdl.mutate()}
                />
              </View>
            </Card>
          </View>

          <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
            <Card>
              <Field
                label={t("Search improved measures")}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                placeholder={t(
                  "Search measures, DAX expressions, definitions or synonyms...",
                )}
              />
              <Chips
                label={t("Approval filter")}
                options={[
                  { value: "all" as ApprovalFilter, label: t("All") },
                  {
                    value: "approved" as ApprovalFilter,
                    label: t("Approved"),
                  },
                  {
                    value: "unapproved" as ApprovalFilter,
                    label: t("Unapproved"),
                  },
                ]}
                value={approvalFilter}
                onChange={(next) => setApprovalFilter(next as ApprovalFilter)}
              />
            </Card>
          </View>
        </View>

        {isWide ? (
          filtered.length === 0 ? (
            emptyContent
          ) : (
            <View className="flex-row flex-wrap gap-item">
              {filtered.map((item) => (
                <View
                  key={item.id}
                  className="min-w-[340px] flex-1 basis-[48%]"
                >
                  {renderRecordCard(item)}
                </View>
              ))}
            </View>
          )
        ) : null}
      </Screen>
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      {/* Create / Edit Sheet */}
      <Sheet
        visible={editing !== null}
        title={
          editing === "new"
            ? t("New improved measure")
            : t("Edit improved measure")
        }
        onClose={closeEditor}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={editing === "new" ? t("Add measure") : t("Save changes")}
              loading={saveRecord.isPending}
              disabled={
                !ev.name.trim() ||
                !ev.expression.trim() ||
                (editing === "new" &&
                  !(ev.semanticModelId.trim() || fallbackModelId))
              }
              onPress={() => saveRecord.mutate()}
            />
          </View>
        }
      >
        {saveRecord.error ? (
          <Banner tone="error">
            {errorMessage(
              saveRecord.error,
              t("An unexpected error occurred while saving the measure."),
            )}
          </Banner>
        ) : null}

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Name")}
              value={ev.name}
              onChangeText={editorForm.set("name")}
              placeholder={t("e.g. Total Net Sales")}
              maxLength={LIMITS.name}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
            <Field
              label={t("Improvement Gain (%)")}
              value={ev.improvementPercentage}
              onChangeText={editorForm.set("improvementPercentage")}
              keyboardType="numeric"
              mono
            />
          </View>
        </View>

        {editing === "new" ? (
          <View
            className={cn(
              "gap-item",
              isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
            )}
          >
            <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
              <Field
                label={t("Semantic Model")}
                value={ev.semanticModelId}
                onChangeText={editorForm.set("semanticModelId")}
                placeholder={t("Semantic model UUID")}
                mono
                autoCorrect={false}
              />
            </View>
            <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
              <Field
                label={t("Source Measure ID (optional)")}
                value={ev.sourceMeasureId}
                onChangeText={editorForm.set("sourceMeasureId")}
                placeholder={t("Source measure UUID")}
                mono
                autoCorrect={false}
              />
            </View>
          </View>
        ) : null}

        <Field
          label={t("Expression (DAX)")}
          value={ev.expression}
          onChangeText={editorForm.set("expression")}
          placeholder={t(
            "e.g. DIVIDE(SUM(Sales[NetAmount]), SUM(Sales[Qty]), 0)",
          )}
          multiline
          mono
          autoCorrect={false}
        />

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[240px] flex-1")}>
            <Field
              label={t("Business Definition")}
              value={ev.businessDefinition}
              onChangeText={editorForm.set("businessDefinition")}
              placeholder={t(
                "Explain how business users and AI should interpret this metric",
              )}
              multiline
              maxLength={LIMITS.businessDefinition}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[240px] flex-1")}>
            <Field
              label={t("Technical Description & AI Notes")}
              value={ev.description}
              onChangeText={editorForm.set("description")}
              placeholder={t(
                "Optimization summary or notes on filters and grain",
              )}
              multiline
              maxLength={LIMITS.description}
            />
          </View>
        </View>

        <Field
          label={t("Synonyms")}
          value={ev.synonyms}
          onChangeText={editorForm.set("synonyms")}
          placeholder={t("Comma-separated, e.g. net revenue, top-line sales")}
          hint={t("{{count}}/{{max}} {{label}}", {
            count: parseSynonyms(ev.synonyms).length,
            max: LIMITS.synonyms,
            label:
              parseSynonyms(ev.synonyms).length === 1
                ? t("synonym")
                : t("synonyms"),
          })}
        />

        <Field
          label={t("Improvement Comparison (Before / After)")}
          value={ev.improvementComparison}
          onChangeText={editorForm.set("improvementComparison")}
          multiline
          mono
          autoCorrect={false}
        />

        <Toggle
          label={t("Approved")}
          value={approvedDraft}
          onChange={setApprovedDraft}
        />
      </Sheet>

      {/* MCP DAX Analyzer Sheet */}
      <Sheet
        visible={analyzerOpen}
        title={t("Analyze DAX with MCP")}
        onClose={() => setAnalyzerOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Analyze DAX")}
              loading={analyzeDax.isPending}
              disabled={!analyzerExpr.trim()}
              onPress={() => analyzeDax.mutate()}
            />
          </View>
        }
      >
        {analyzeDax.error ? (
          <Banner tone="error">
            {errorMessage(
              analyzeDax.error,
              t("Failed to analyze DAX measure."),
            )}
          </Banner>
        ) : null}

        <Field
          label={t("Name")}
          value={analyzerName}
          onChangeText={setAnalyzerName}
          placeholder={t("e.g. Gross Margin %")}
          maxLength={LIMITS.name}
        />

        <Field
          label={t("Expression (DAX)")}
          value={analyzerExpr}
          onChangeText={setAnalyzerExpr}
          multiline
          mono
          autoCorrect={false}
        />

        {analysisResult ? (
          <Card>
            <KeyValue
              label={t("Recommended DAX")}
              value={`+${analysisResult.improvementPercentage}%`}
            />
            <ScrollView horizontal className="rounded-md bg-muted p-2.5">
              <Text className="font-mono text-[12px] text-foreground">
                {analysisResult.improvedExpression}
              </Text>
            </ScrollView>
            {analysisResult.findings?.map((f, i) => (
              <Body key={`${f.ruleId}-${i}`} muted>
                [{f.severity}] {f.title} (+{f.performanceImpactPoints}%):{" "}
                {f.detail}
              </Body>
            ))}
            <Btn
              small
              variant="secondary"
              label={t("Use improved DAX")}
              onPress={() => {
                setAnalyzerOpen(false);
                setApprovedDraft(false);
                saveRecord.reset();
                initializedEditKeyRef.current = null;
                setEditing("new");
                setEditorValuesRef.current({
                  ...EMPTY_FORM,
                  semanticModelId: fallbackModelId,
                  name: analysisResult.measureName,
                  expression: analysisResult.improvedExpression,
                  description: analysisResult.improvementsSummaryDescription,
                  improvementComparison: analysisResult.improvementComparison,
                  improvementPercentage: String(
                    analysisResult.improvementPercentage,
                  ),
                });
              }}
            />
          </Card>
        ) : null}
      </Sheet>

      {/* Diff Sheet */}
      <Sheet
        visible={inspectingDiff !== null}
        title={
          inspectingDiff
            ? t("DAX Comparison — {{name}} (+{{gain}}%)", {
                name: inspectingDiff.name,
                gain: inspectingDiff.improvementPercentage ?? 0,
              })
            : t("Diff")
        }
        onClose={() => setInspectingDiff(null)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              variant="secondary"
              label={t("Close")}
              onPress={() => setInspectingDiff(null)}
            />
          </View>
        }
      >
        <ScrollView horizontal className="rounded-md bg-muted p-3">
          <Text className="font-mono text-[12px] leading-[18px] text-foreground">
            {inspectingDiff?.improvementComparison ?? ""}
          </Text>
        </ScrollView>
      </Sheet>

      {/* Exported _measure.tmdl Sheet */}
      <Sheet
        visible={exportedTmdl !== null}
        title={t("Export {{file}}", { file: "_measure.tmdl" })}
        onClose={() => setExportedTmdl(null)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              variant="secondary"
              icon={icons.share}
              label={t("Share {{file}}", { file: "_measure.tmdl" })}
              disabled={!exportedTmdl}
              onPress={() => {
                if (exportedTmdl) void shareExportedTmdl(exportedTmdl);
              }}
            />
            <Btn
              variant="secondary"
              label={t("Close")}
              onPress={() => setExportedTmdl(null)}
            />
          </View>
        }
      >
        <ScrollView horizontal className="rounded-md bg-muted p-3">
          <Text className="font-mono text-[12px] leading-[18px] text-foreground">
            {exportedTmdl ?? ""}
          </Text>
        </ScrollView>
      </Sheet>
    </>
  );
}
