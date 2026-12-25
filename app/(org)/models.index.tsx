// Model detail: manage semantic model status, DAX/SQL measures, approvals, and LLM context.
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
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { api, qk, type Measure, type MeasureInput } from "@/lib/api";
import { asList, enc, errorMessage } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

type TabMode = "measures" | "llm";

type NormalizedModelStatus = "Draft" | "Enriched" | "Approved" | "Archived";

interface SemanticModelDetail {
  id: string;
  name: string;
  description?: string | null;
  sourceType?: string;
  status: string;
  version: string | number;
}

interface LlmContextResponse {
  measures: unknown[];
  glossary: unknown[];
  [key: string]: unknown;
}

const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_PRESETS = [10, 20, 50, 100] as const;

const STATUS_TRANSLATION_KEYS: Record<NormalizedModelStatus, string> = {
  Draft: "pipeline.draft",
  Enriched: "pipeline.enriched",
  Approved: "pipeline.approved",
  Archived: "pipeline.archived",
};

const STATUS_HINT_TRANSLATION_KEYS: Record<NormalizedModelStatus, string> = {
  Draft: "pipeline.draftHint",
  Enriched: "pipeline.enrichedHint",
  Approved: "pipeline.approvedHint",
  Archived: "pipeline.archivedHint",
};

const EMPTY_MEASURE = {
  name: "",
  expression: "",
  description: "",
  businessDefinition: "",
  synonyms: "",
};

/* -------------------------------------------------------------------------- */
/* Status Normalization                                                       */
/* -------------------------------------------------------------------------- */

function normalizeModelStatus(raw: unknown): NormalizedModelStatus | null {
  const normalized = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  switch (normalized) {
    case "draft":
      return "Draft";

    case "enriched":
    case "reviewed":
    case "in_review":
    case "inreview":
      return "Enriched";

    case "approved":
    case "published":
    case "verified":
      return "Approved";

    case "archived":
    case "deprecated":
    case "inactive":
      return "Archived";

    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Translated Status Badge                                                    */
/* -------------------------------------------------------------------------- */

function TranslatedStatusBadge({ status }: { status: unknown }) {
  const { t } = useTranslation();

  const normalizedStatus = normalizeModelStatus(status);

  const label = normalizedStatus
    ? t(STATUS_TRANSLATION_KEYS[normalizedStatus], {
        defaultValue: normalizedStatus,
      })
    : String(status ?? "Unknown");

  return <StatusBadge status={String(status ?? "UNKNOWN")} label={label} />;
}

/* -------------------------------------------------------------------------- */
/* Translated Status Hint                                                     */
/* -------------------------------------------------------------------------- */

function TranslatedStatusHint({ status }: { status: unknown }) {
  const { t } = useTranslation();

  const normalizedStatus = normalizeModelStatus(status);

  if (!normalizedStatus) {
    return null;
  }

  const hintKey = STATUS_HINT_TRANSLATION_KEYS[normalizedStatus];

  const hint = t(hintKey, {
    defaultValue: "",
  });

  if (!hint || hint === hintKey) {
    return null;
  }

  return <Body muted>{hint}</Body>;
}

/* -------------------------------------------------------------------------- */
/* Measure Status                                                             */
/* -------------------------------------------------------------------------- */

function TranslatedMeasureStatusBadge({ approved }: { approved: boolean }) {
  const { t } = useTranslation();

  const label = approved
    ? t("pipeline.approved", { defaultValue: "Approved" })
    : t("pipeline.pending", { defaultValue: "Pending review" });

  return (
    <StatusBadge status={approved ? "APPROVED" : "PENDING"} label={label} />
  );
}

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function splitSynonyms(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

function normalizeSynonyms(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof raw === "string") {
    return splitSynonyms(raw);
  }

  return [];
}

function matchesQuery(value: unknown, query: string): boolean {
  if (!query) return true;
  if (value == null) return false;

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value).toLowerCase().includes(query);
  }

  if (Array.isArray(value)) {
    return value.some((item) => matchesQuery(item, query));
  }

  if (typeof value === "object") {
    return Object.values(value).some((v) => matchesQuery(v, query));
  }

  return false;
}

/* -------------------------------------------------------------------------- */
/* Model Detail Screen                                                        */
/* -------------------------------------------------------------------------- */

export default function ModelDetailScreen({
  modelId,
  onDeleted,
}: {
  modelId: string;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin: orgCanAdmin, role } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const normalizedRole = String(role ?? "").toUpperCase();

  const canEdit =
    orgCanAdmin ||
    normalizedRole === "EDITOR" ||
    normalizedRole === "ADMIN" ||
    normalizedRole === "OWNER";

  const canAdmin =
    orgCanAdmin || normalizedRole === "ADMIN" || normalizedRole === "OWNER";

  const [tab, setTab] = useState<TabMode>("measures");
  const [measureSearch, setMeasureSearch] = useState("");
  const [llmSearch, setLlmSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Measure | null>(null);

  const form = useForm(EMPTY_MEASURE);
  const { setValues } = form;
  const v = form.values;

  useEffect(() => {
    setTab("measures");
    setMeasureSearch("");
    setLlmSearch("");
    setPage(1);
    setPageSize(DEFAULT_PAGE_SIZE);
    setOpen(false);
    setEditing(null);
  }, [orgId, modelId]);

  /* ------------------------------------------------------------------------ */
  /* Queries                                                                  */
  /* ------------------------------------------------------------------------ */

  const modelQuery = useOrgQuery<SemanticModelDetail>(
    orgId,
    `/models/${enc(modelId)}`,
    {
      enabled: Boolean(orgId) && Boolean(modelId),
    },
  );

  const measuresQuery = useOrgQuery<Measure[]>(
    orgId,
    `/models/${enc(modelId)}/measures`,
    {
      enabled: Boolean(orgId) && Boolean(modelId),
      select: (raw) => asList<Measure>(raw),
    },
  );

  const llmQuery = useOrgQuery<LlmContextResponse>(
    orgId,
    `/models/${enc(modelId)}/llm-context`,
    {
      enabled: Boolean(orgId) && Boolean(modelId) && tab === "llm",
    },
  );

  /* ------------------------------------------------------------------------ */
  /* Form                                                                     */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (!open) return;

    if (!editing) {
      setValues(EMPTY_MEASURE);
      return;
    }

    setValues({
      name: editing.name ?? "",
      expression: editing.expression ?? "",
      description: editing.description ?? "",
      businessDefinition: editing.businessDefinition ?? "",
      synonyms: normalizeSynonyms(editing.synonyms).join(", "),
    });
  }, [open, editing, setValues]);

  /* ------------------------------------------------------------------------ */
  /* Query Refresh                                                            */
  /* ------------------------------------------------------------------------ */

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.model(orgId, modelId),
    });

    void queryClient.invalidateQueries({
      queryKey: qk.measures(orgId, modelId),
    });

    void queryClient.invalidateQueries({
      queryKey: qk.llm(orgId, modelId),
    });
  };

  /* ------------------------------------------------------------------------ */
  /* Mutations                                                                */
  /* ------------------------------------------------------------------------ */

  const approveModel = useMutation({
    mutationFn: () => api.approveModel(orgId, modelId),

    onSuccess: () => {
      refresh();

      void queryClient.invalidateQueries({
        queryKey: qk.models(orgId),
      });

      toast.show({
        message: t("Model approved"),
      });
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  const deleteModel = useMutation({
    mutationFn: () => api.deleteModel(orgId, modelId),

    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: qk.models(orgId),
      });

      toast.show({
        message: t("Model deleted"),
      });

      onDeleted?.();
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  const approval = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) =>
      api.setMeasureApproval(orgId, modelId, id, on),

    onSuccess: (_data, vars) => {
      refresh();

      toast.show({
        message: vars.on ? t("Measure approved") : t("Approval revoked"),
      });
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  const deleteMeasure = useMutation({
    mutationFn: (id: string) => api.deleteMeasure(orgId, modelId, id),

    onSuccess: () => {
      refresh();

      toast.show({
        message: t("Measure deleted"),
      });
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  const saveMeasure = useMutation({
    mutationFn: () => {
      const payload: MeasureInput = {
        name: v.name.trim(),
        expression: v.expression.trim(),
        description: v.description.trim(),
        businessDefinition: v.businessDefinition.trim(),
        synonyms: splitSynonyms(v.synonyms),
      };

      return editing
        ? api.updateMeasure(orgId, modelId, editing.id, payload)
        : api.createMeasure(orgId, modelId, payload);
    },

    onSuccess: () => {
      refresh();

      toast.show({
        message: editing
          ? editing.approved
            ? t("Saved — approval revoked, needs re-review")
            : t("Measure saved")
          : t("Measure added"),
      });

      setOpen(false);
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  /* ------------------------------------------------------------------------ */
  /* Delete Actions                                                           */
  /* ------------------------------------------------------------------------ */

  const askDeleteModel = async () => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: t("this model and all its measures"),
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });

    if (confirmed) {
      deleteModel.mutate();
    }
  };

  const askDeleteMeasure = async (item: Measure) => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: `"${item.name}"`,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });

    if (confirmed) {
      deleteMeasure.mutate(item.id);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* Measure Actions                                                          */
  /* ------------------------------------------------------------------------ */

  const startCreate = () => {
    saveMeasure.reset();
    setEditing(null);
    setOpen(true);
  };

  const startEdit = (item: Measure) => {
    saveMeasure.reset();
    setEditing(item);
    setOpen(true);
  };

  /* ------------------------------------------------------------------------ */
  /* Measure Data                                                             */
  /* ------------------------------------------------------------------------ */

  const list = useMemo(
    () => (Array.isArray(measuresQuery.data) ? measuresQuery.data : []),
    [measuresQuery.data],
  );

  const approvedCount = useMemo(
    () => list.filter((m) => m.approved).length,
    [list],
  );

  const normalizedMeasureSearch = measureSearch.trim().toLowerCase();

  const filteredList = useMemo(() => {
    if (!normalizedMeasureSearch) return list;

    return list.filter(
      (m) =>
        matchesQuery(m.name, normalizedMeasureSearch) ||
        matchesQuery(m.description, normalizedMeasureSearch) ||
        matchesQuery(m.expression, normalizedMeasureSearch) ||
        matchesQuery(m.businessDefinition, normalizedMeasureSearch) ||
        matchesQuery(m.synonyms, normalizedMeasureSearch),
    );
  }, [list, normalizedMeasureSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));

  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [normalizedMeasureSearch]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const paginatedMeasures = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  const rangeStart =
    filteredList.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;

  const rangeEnd = Math.min(filteredList.length, currentPage * pageSize);

  /* ------------------------------------------------------------------------ */
  /* LLM Context                                                              */
  /* ------------------------------------------------------------------------ */

  const normalizedLlmSearch = llmSearch.trim().toLowerCase();

  const filteredLlmPayload = useMemo(() => {
    if (!llmQuery.data) return null;

    const measures = Array.isArray(llmQuery.data.measures)
      ? llmQuery.data.measures
      : [];

    const glossary = Array.isArray(llmQuery.data.glossary)
      ? llmQuery.data.glossary
      : [];

    if (!normalizedLlmSearch) {
      return {
        ...llmQuery.data,
        measures,
        glossary,
      };
    }

    return {
      ...llmQuery.data,
      measures: measures.filter((m) => matchesQuery(m, normalizedLlmSearch)),
      glossary: glossary.filter((g) => matchesQuery(g, normalizedLlmSearch)),
    };
  }, [llmQuery.data, normalizedLlmSearch]);

  const model = modelQuery.data;

  const llmJson = filteredLlmPayload
    ? JSON.stringify(filteredLlmPayload, null, 2)
    : "";

  const isModelApproved = normalizeModelStatus(model?.status) === "Approved";

  /* ------------------------------------------------------------------------ */
  /* Measure Card                                                             */
  /* ------------------------------------------------------------------------ */

  const renderMeasureCard = (item: Measure) => {
    const syns = normalizeSynonyms(item.synonyms);

    return (
      <Card>
        <View className="flex-row items-start gap-item">
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[16px] leading-[22px] text-foreground"
            >
              {item.name}
            </Text>

            {item.description ? (
              <Text
                numberOfLines={2}
                className="mt-0.5 text-[13px] text-muted-foreground"
              >
                {item.description}
              </Text>
            ) : null}
          </View>

          <TranslatedMeasureStatusBadge approved={item.approved} />
        </View>

        <ScrollView horizontal className="rounded-md bg-muted p-3">
          <Text className="font-mono text-[12px] leading-[18px] text-foreground">
            {item.expression}
          </Text>
        </ScrollView>

        <KeyValue
          label={t("Business definition")}
          value={item.businessDefinition || "—"}
        />

        <KeyValue
          label={t("Synonyms")}
          value={syns.length ? syns.join(", ") : "—"}
        />

        <View className="flex-row flex-wrap gap-stack">
          {canAdmin ? (
            <Btn
              small
              variant="secondary"
              label={item.approved ? t("Revoke") : t("Approve")}
              icon={icons.key}
              loading={approval.isPending && approval.variables?.id === item.id}
              onPress={() =>
                approval.mutate({
                  id: item.id,
                  on: !item.approved,
                })
              }
            />
          ) : null}

          {canEdit ? (
            <Btn
              small
              variant="secondary"
              label={t("Edit")}
              icon={icons.edit}
              onPress={() => startEdit(item)}
            />
          ) : null}

          {canAdmin ? (
            <Btn
              small
              variant="ghost"
              label={t("Delete")}
              icon={icons.trash}
              loading={
                deleteMeasure.isPending && deleteMeasure.variables === item.id
              }
              onPress={() => void askDeleteMeasure(item)}
            />
          ) : null}
        </View>
      </Card>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* Empty Measure State                                                      */
  /* ------------------------------------------------------------------------ */

  const emptyMeasuresContent = measuresQuery.isLoading ? (
    <SkeletonRows />
  ) : measuresQuery.error ? undefined : list.length > 0 &&
    filteredList.length === 0 ? (
    <EmptyState
      icon={icons.key}
      title={t("No matching measures")}
      hint={t('No measures matched "{{query}}". Try another search term.', {
        query: measureSearch.trim(),
      })}
      action={
        <Btn
          variant="secondary"
          label={t("Clear search")}
          onPress={() => setMeasureSearch("")}
        />
      }
    />
  ) : (
    <EmptyState
      icon={icons.key}
      title={t("No measures")}
      hint={t(
        "Add DAX or SQL measures with a business definition and synonyms.",
      )}
      action={
        canEdit ? (
          <Btn
            label={t("Add measure")}
            icon={icons.plus}
            onPress={startCreate}
          />
        ) : undefined
      }
    />
  );

  /* ------------------------------------------------------------------------ */
  /* Screen                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <>
      <Screen<Measure>
        title={model?.name ?? t("Semantic model")}
        description={
          model
            ? model.description?.trim() || t("No description")
            : t("Loading model details...")
        }
        actions={
          canEdit && tab === "measures"
            ? [
                {
                  icon: icons.plus,
                  label: t("Add measure"),
                  onPress: startCreate,
                },
              ]
            : []
        }
        refreshing={
          modelQuery.isRefetching ||
          measuresQuery.isRefetching ||
          (tab === "llm" && llmQuery.isRefetching)
        }
        onRefresh={() => {
          void modelQuery.refetch();
          void measuresQuery.refetch();

          if (tab === "llm") {
            void llmQuery.refetch();
          }
        }}
        list={
          isWide || tab !== "measures"
            ? undefined
            : {
                data: paginatedMeasures,
                keyExtractor: (item) => item.id,
                renderItem: renderMeasureCard,
                empty: emptyMeasuresContent,
              }
        }
      >
        {modelQuery.error ? (
          <ErrorBox
            message={errorMessage(modelQuery.error)}
            retryLabel={t("Retry")}
            onRetry={() => void modelQuery.refetch()}
          />
        ) : null}

        {model ? (
          <Card>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide
                  ? "flex-row flex-wrap items-center justify-between"
                  : "flex-col",
              )}
            >
              <View className="flex-row flex-wrap items-center gap-2">
                <View className="flex-col">
                  <TranslatedStatusBadge status={model.status} />
                  <TranslatedStatusHint status={model.status} />
                </View>
                {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
                <Text className="font-mono text-[12px] text-muted-foreground">
                  v{model.version}
                </Text>
              </View>

              {canAdmin ? (
                <View className="flex-row flex-wrap gap-stack">
                  {!isModelApproved ? (
                    <Btn
                      small
                      variant="secondary"
                      label={t("Approve model")}
                      icon={icons.key}
                      loading={approveModel.isPending}
                      onPress={() => approveModel.mutate()}
                    />
                  ) : null}

                  <Btn
                    small
                    variant="ghost"
                    label={t("Delete")}
                    icon={icons.trash}
                    loading={deleteModel.isPending}
                    onPress={() => void askDeleteModel()}
                  />
                </View>
              ) : null}
            </View>
          </Card>
        ) : null}

        <View
          className={cn(
            "gap-item",
            isTabletOrWide
              ? "flex-row flex-wrap items-center justify-between"
              : "flex-col",
          )}
        >
          <Chips
            label={t("Section")}
            options={[
              {
                value: "measures" as TabMode,
                label: `${t("Measures")} (${approvedCount}/${list.length})`,
              },
              {
                value: "llm" as TabMode,
                label: t("LLM context"),
              },
            ]}
            value={tab}
            onChange={(next) => setTab(next as TabMode)}
          />

          {tab === "measures" ? (
            <Body muted>
              {t(
                "Editing a measure revokes its approval. Only approved measures reach the LLM.",
              )}
            </Body>
          ) : null}
        </View>

        {tab === "measures" ? (
          <>
            {measuresQuery.error ? (
              <ErrorBox
                message={errorMessage(measuresQuery.error)}
                retryLabel={t("Retry")}
                onRetry={() => void measuresQuery.refetch()}
              />
            ) : null}

            {list.length > 0 ? (
              <Card>
                <View
                  className={cn(
                    "gap-item",
                    isTabletOrWide
                      ? "flex-row flex-wrap items-end"
                      : "flex-col",
                  )}
                >
                  <View
                    className={cn(isTabletOrWide && "min-w-[260px] flex-1")}
                  >
                    <Field
                      label={t("Search measures")}
                      value={measureSearch}
                      onChangeText={setMeasureSearch}
                      autoCorrect={false}
                      placeholder={t(
                        "Search by name, DAX/SQL expression, definition, description, or synonym...",
                      )}
                    />
                  </View>

                  {measureSearch ? (
                    <Btn
                      small
                      variant="ghost"
                      label={t("Clear search")}
                      onPress={() => setMeasureSearch("")}
                    />
                  ) : null}
                </View>

                <View
                  className={cn(
                    "gap-item",
                    isTabletOrWide
                      ? "flex-row flex-wrap items-center justify-between"
                      : "flex-col",
                  )}
                >
                  <Body muted>
                    {t("Showing")} {rangeStart}–{rangeEnd} {t("of")}{" "}
                    {filteredList.length}{" "}
                    {filteredList.length === 1 ? t("measure") : t("measures")}
                    {normalizedMeasureSearch
                      ? ` (${t("filtered from")} ${list.length})`
                      : ""}
                  </Body>

                  <Chips
                    label={t("Per page:")}
                    options={PAGE_SIZE_PRESETS.map((preset) => ({
                      value: String(preset),
                      label: String(preset),
                    }))}
                    value={String(pageSize)}
                    onChange={(value) => {
                      setPageSize(Number(value));
                      setPage(1);
                    }}
                  />
                </View>

                {totalPages > 1 ? (
                  <View className="flex-row items-center justify-between gap-stack">
                    <Btn
                      small
                      variant="secondary"
                      label={t("Previous")}
                      disabled={currentPage <= 1}
                      onPress={() => setPage((p) => Math.max(1, p - 1))}
                    />

                    <Text className="text-[13px] text-muted-foreground">
                      {t("Page")} {currentPage} {t("of")} {totalPages}
                    </Text>

                    <Btn
                      small
                      variant="secondary"
                      label={t("Next")}
                      disabled={currentPage >= totalPages}
                      onPress={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                    />
                  </View>
                ) : null}
              </Card>
            ) : null}

            {isWide ? (
              paginatedMeasures.length === 0 ? (
                emptyMeasuresContent
              ) : (
                <View className="flex-row flex-wrap gap-item">
                  {paginatedMeasures.map((item) => (
                    <View
                      key={item.id}
                      className="min-w-[340px] flex-1 basis-[48%]"
                    >
                      {renderMeasureCard(item)}
                    </View>
                  ))}
                </View>
              )
            ) : null}
          </>
        ) : (
          <>
            {llmQuery.error ? (
              <ErrorBox
                message={errorMessage(llmQuery.error)}
                retryLabel={t("Retry")}
                onRetry={() => void llmQuery.refetch()}
              />
            ) : llmQuery.isLoading ? (
              <SkeletonRows />
            ) : llmQuery.data && filteredLlmPayload ? (
              <Card>
                <View
                  className={cn(
                    "gap-item",
                    isTabletOrWide
                      ? "flex-row flex-wrap items-end"
                      : "flex-col",
                  )}
                >
                  <View
                    className={cn(isTabletOrWide && "min-w-[260px] flex-1")}
                  >
                    <Field
                      label={t("Search LLM context")}
                      value={llmSearch}
                      onChangeText={setLlmSearch}
                      autoCorrect={false}
                      placeholder={t(
                        "Search measures, expressions, glossary terms, definitions, or synonyms...",
                      )}
                    />
                  </View>

                  {llmSearch ? (
                    <Btn
                      small
                      variant="ghost"
                      label={t("Clear search")}
                      onPress={() => setLlmSearch("")}
                    />
                  ) : null}
                </View>

                <Body muted>
                  {filteredLlmPayload.measures.length}
                  {normalizedLlmSearch
                    ? `/${
                        Array.isArray(llmQuery.data.measures)
                          ? llmQuery.data.measures.length
                          : 0
                      }`
                    : ""}{" "}
                  {t("approved measures and")}{" "}
                  {filteredLlmPayload.glossary.length}
                  {normalizedLlmSearch
                    ? `/${
                        Array.isArray(llmQuery.data.glossary)
                          ? llmQuery.data.glossary.length
                          : 0
                      }`
                    : ""}{" "}
                  {t("glossary terms — the exact payload served to your LLM.")}
                </Body>

                <ScrollView
                  horizontal
                  className="max-h-96 rounded-md bg-muted p-3"
                >
                  <Text className="font-mono text-[12px] leading-[18px] text-foreground">
                    {llmJson}
                  </Text>
                </ScrollView>
              </Card>
            ) : null}
          </>
        )}
      </Screen>

      {/* Measure Editor */}
      <Sheet
        visible={open}
        title={editing ? t("Edit measure") : t("Add measure")}
        onClose={() => setOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Save")}
              loading={saveMeasure.isPending}
              disabled={!v.name.trim() || !v.expression.trim()}
              onPress={() => saveMeasure.mutate()}
            />
          </View>
        }
      >
        {saveMeasure.error ? (
          <Banner tone="error">
            {errorMessage(saveMeasure.error, t("Unable to save measure."))}
          </Banner>
        ) : null}

        {editing?.approved ? (
          <Banner tone="info">
            {t("Saving changes will revoke this measure's approval.")}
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
              value={v.name}
              onChangeText={form.set("name")}
              maxLength={200}
            />
          </View>

          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Synonyms")}
              value={v.synonyms}
              onChangeText={form.set("synonyms")}
              autoCorrect={false}
              placeholder={t("revenue, sales, turnover")}
              hint={t("Comma-separated")}
            />
          </View>
        </View>

        <Field
          label={t("Expression (DAX / SQL)")}
          value={v.expression}
          onChangeText={form.set("expression")}
          multiline
          mono
          autoCorrect={false}
          placeholder={t("SUM ( Sales[Amount] )")}
        />

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Description")}
              value={v.description}
              onChangeText={form.set("description")}
              maxLength={2000}
            />
          </View>

          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Business definition")}
              value={v.businessDefinition}
              onChangeText={form.set("businessDefinition")}
              multiline
              maxLength={2000}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}
