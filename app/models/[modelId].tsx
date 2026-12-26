// One semantic model: its measures, their approval, and the context an LLM receives.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { MeasureCard, MeasureSheet } from "@/features/measures";
import {
  Body,
  Btn,
  Card,
  Chips,
  CodeBlock,
  confirm,
  EmptyState,
  ErrorBox,
  icons,
  pretty,
  Screen,
  SectionTitle,
  SkeletonRows,
} from "@/features/ui";
import { api, qk, type Measure } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

const PAGE_SIZES = ["5", "10", "25"] as const;

type NormalizedModelStatus =
  | "DRAFT"
  | "ENRICHED"
  | "APPROVED"
  | "ARCHIVED"
  | "PENDING";

/**
 * Primary translation keys (nested) for each canonical status. These are
 * tried first. If a locale doesn't have the nested `pipeline.*` entry, the
 * flat fallback key below is used instead — that flat key exists in every
 * locale file (`"Approved"`, `"Draft"`, ...).
 */
const STATUS_PRIMARY_KEYS: Record<NormalizedModelStatus, string> = {
  DRAFT: "pipeline.draft",
  ENRICHED: "pipeline.enriched",
  APPROVED: "pipeline.approved",
  ARCHIVED: "pipeline.archived",
  PENDING: "pipeline.pending",
};

/**
 * Flat fallback keys. These exist in every locale file (en-US, pt, es, fr,
 * de, it, pl) even when the nested `pipeline.*` block is missing.
 */
const STATUS_FLAT_KEYS: Record<NormalizedModelStatus, string> = {
  DRAFT: "Draft",
  ENRICHED: "Enriched",
  APPROVED: "Approved",
  ARCHIVED: "Archived",
  PENDING: "Pending review",
};

const STATUS_FALLBACKS: Record<NormalizedModelStatus, string> = {
  DRAFT: "Draft",
  ENRICHED: "Enriched",
  APPROVED: "Approved",
  ARCHIVED: "Archived",
  PENDING: "Pending review",
};

const STATUS_ALIASES: Record<string, NormalizedModelStatus> = {
  DRAFT: "DRAFT",
  ENRICHED: "ENRICHED",
  REVIEWED: "ENRICHED",
  IN_REVIEW: "ENRICHED",
  INREVIEW: "ENRICHED",
  APPROVED: "APPROVED",
  PUBLISHED: "APPROVED",
  VERIFIED: "APPROVED",
  ARCHIVED: "ARCHIVED",
  DEPRECATED: "ARCHIVED",
  INACTIVE: "ARCHIVED",
  PENDING: "PENDING",
  PENDING_REVIEW: "PENDING",
  PENDINGREVIEW: "PENDING",
};

function normalizeStatus(status: unknown): NormalizedModelStatus | null {
  const normalized = String(status ?? "")
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toUpperCase();

  return STATUS_ALIASES[normalized] ?? null;
}

/**
 * Resolve a translated status label.
 *
 * Resolution order:
 *   1. nested key       e.g. `t("pipeline.approved")`
 *   2. flat key         e.g. `t("Approved")`
 *   3. English fallback e.g. `"Approved"`
 *
 * Works regardless of `keySeparator` config: if the global config sets
 * `keySeparator: false`, step 1 returns the key itself (e.g.
 * `"pipeline.approved"`), which we detect via `=== key` and fall through
 * to step 2. The flat keys exist in every locale, so step 2 translates in
 * all languages.
 *
 * When the status is not recognized (not in STATUS_ALIASES) we fall back
 * to the raw value **uppercased** — this keeps the badge visually
 * consistent with the rest of the app (all other status pills render
 * uppercase) and prevents raw lowercase/mixed-case values from leaking
 * through to the UI.
 */
function resolveStatusLabel(
  status: unknown,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  const normalized = normalizeStatus(status);

  if (!normalized) {
    const raw = String(status ?? "").trim();
    return raw ? raw.toUpperCase() : "UNKNOWN";
  }

  const primaryKey = STATUS_PRIMARY_KEYS[normalized];
  const flatKey = STATUS_FLAT_KEYS[normalized];
  const fallback = STATUS_FALLBACKS[normalized];

  // 1) Nested key (e.g. pipeline.approved)
  try {
    const nested = t(primaryKey);
    if (nested && nested !== primaryKey) {
      return nested;
    }
  } catch {
    // ignore — fall through
  }

  // 2) Flat key (e.g. Approved) — present in every locale file
  try {
    const flat = t(flatKey);
    if (flat && flat !== flatKey) {
      return flat;
    }
  } catch {
    // ignore — fall through
  }

  // 3) English fallback
  return fallback;
}

/**
 * Localized status pill. Styled like StatusBadge from `@/features/ui`
 * (green for approved, amber for pending, neutral otherwise) but renders
 * the translated label — never the raw uppercase enum.
 */
function LocalizedStatusBadge({ status }: { status: unknown }) {
  const { t } = useTranslation("translation");
  const normalized = normalizeStatus(status);
  const label = resolveStatusLabel(status, t);
  console.log("[status]", {
    status,
    normalized,
    label,
    t: String(t("Approved")),
  });

  const tone =
    normalized === "APPROVED"
      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
      : normalized === "PENDING"
        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
        : normalized === "ARCHIVED"
          ? "bg-slate-800 border-slate-700 text-slate-300"
          : "bg-indigo-500/15 border-indigo-500/40 text-indigo-200";

  return (
    <View
      className={`shrink-0 self-start rounded-full border px-3 py-1 ${tone}`}
    >
      <Text
        className="font-body-semibold text-[11px] leading-[16px]"
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

export default function ModelDetailScreen() {
  const { t, i18n } = useTranslation("translation");
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { modelId } = useLocalSearchParams<{ modelId: string }>();
  const { orgId, canEdit, canAdmin } = useOrg();

  const enabled = Boolean(orgId && modelId);

  const [tab, setTab] = useState<"measures" | "llm">("measures");
  const [editing, setEditing] = useState<Measure | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>("10");
  const [page, setPage] = useState(1);

  const translateStatus = useCallback(
    (status: unknown) => resolveStatusLabel(status, t),
    [t],
  );

  const model = useQuery({
    queryKey: qk.model(orgId, modelId),
    queryFn: () => api.model(orgId, modelId),
    enabled,
  });

  const measures = useQuery({
    queryKey: qk.measures(orgId, modelId),
    queryFn: () => api.measures(orgId, modelId),
    enabled,
  });

  const llm = useQuery({
    queryKey: qk.llm(orgId, modelId),
    queryFn: () => api.llmContext(orgId, modelId),
    enabled: enabled && tab === "llm",
  });

  const approve = useMutation({
    mutationFn: () => api.approveModel(orgId, modelId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: qk.model(orgId, modelId),
      });

      void queryClient.invalidateQueries({
        queryKey: ["org", orgId, "models"],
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

  const remove = useMutation({
    mutationFn: () => api.deleteModel(orgId, modelId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["org", orgId, "models"],
      });

      toast.show({
        message: t("Model deleted"),
      });

      router.replace("/(org)/models");
    },
    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  const askDelete = async () => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: model.data?.name,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });

    if (confirmed) {
      remove.mutate();
    }
  };

  const copyLlmContext = async () => {
    if (!llmJson) return;

    await Clipboard.setStringAsync(llmJson);

    toast.show({
      message: t("Copied"),
    });
  };

  const all = measures.data ?? [];
  const size = Number(pageSize);
  const pages = Math.max(1, Math.ceil(all.length / size));
  const safePage = Math.min(page, pages);

  const visible =
    tab === "measures" ? all.slice((safePage - 1) * size, safePage * size) : [];

  const approvedCount = all.filter((measure) => measure.approved).length;
  const llmJson = llm.data ? pretty(llm.data) : "";

  const isModelApproved = normalizeStatus(model.data?.status) === "APPROVED";

  const approvedLabel = translateStatus("APPROVED");

  return (
    <>
      <Screen<Measure>
        title={model.data?.name ?? t("Semantic models")}
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/(org)/models")
        }
        actions={
          canEdit && tab === "measures"
            ? [
                {
                  icon: icons.plus,
                  label: t("Add measure"),
                  onPress: () => {
                    setEditing(null);
                    setSheetOpen(true);
                  },
                },
              ]
            : []
        }
        refreshing={measures.isRefetching}
        onRefresh={() => {
          void model.refetch();
          void measures.refetch();
          if (tab === "llm") {
            void llm.refetch();
          }
        }}
        list={{
          data: visible,
          keyExtractor: (measure) => measure.id,
          renderItem: (measure) => (
            <MeasureCard
              measure={measure}
              orgId={orgId}
              modelId={modelId}
              canEdit={canEdit}
              canApprove={canAdmin}
              onEdit={(target) => {
                setEditing(target);
                setSheetOpen(true);
              }}
            />
          ),
          empty:
            tab !== "measures" ? undefined : measures.isLoading ? (
              <SkeletonRows />
            ) : measures.error ? undefined : (
              <EmptyState
                icon={icons.sigma}
                title={t("No measures")}
                hint={t(
                  "Add DAX or SQL measures with a business definition and synonyms.",
                )}
                action={
                  canEdit ? (
                    <Btn
                      label={t("Add measure")}
                      icon={icons.plus}
                      onPress={() => {
                        setEditing(null);
                        setSheetOpen(true);
                      }}
                    />
                  ) : undefined
                }
              />
            ),
          footer:
            tab === "measures" && all.length > 0 ? (
              <View className="gap-item">
                <Chips
                  label={t("Per page:")}
                  options={PAGE_SIZES.map((value) => ({
                    value,
                    label: value,
                  }))}
                  value={pageSize}
                  onChange={(value) => {
                    setPageSize(value);
                    setPage(1);
                  }}
                />
                {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
                {pages > 1 ? (
                  <View className="flex-row items-center justify-between gap-item">
                    <Btn
                      small
                      variant="secondary"
                      label={t("Previous")}
                      disabled={safePage <= 1}
                      onPress={() => setPage(safePage - 1)}
                    />

                    <Body muted>
                      {t("Page")} {safePage} / {pages}
                    </Body>

                    <Btn
                      small
                      variant="secondary"
                      label={t("Next")}
                      disabled={safePage >= pages}
                      onPress={() => setPage(safePage + 1)}
                    />
                  </View>
                ) : null}
              </View>
            ) : undefined,
        }}
      >
        {model.error ? (
          <ErrorBox
            message={errorMessage(model.error)}
            retryLabel={t("Retry")}
            onRetry={() => void model.refetch()}
          />
        ) : null}

        {model.data ? (
          <Card>
            <View className="flex-row items-start gap-item">
              <View className="flex-1 gap-inline">
                <Body muted>
                  {model.data.description || t("No description")}
                </Body>

                <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
                  {model.data.sourceType} · v{model.data.version}
                </Text>
              </View>

              {/* Localized status pill — never the raw enum */}
              <LocalizedStatusBadge status={model.data.status} />
            </View>

            <Body>
              {approvedCount} / {all.length} {approvedLabel.toLowerCase()}
            </Body>

            {canAdmin ? (
              <View className="flex-row flex-wrap gap-stack">
                {!isModelApproved ? (
                  <Btn
                    small
                    label={t("Approve")}
                    icon={icons.check}
                    loading={approve.isPending}
                    onPress={() => approve.mutate()}
                  />
                ) : null}

                <Btn
                  small
                  variant="ghost"
                  label={t("Delete")}
                  icon={icons.trash}
                  loading={remove.isPending}
                  onPress={() => void askDelete()}
                />
              </View>
            ) : null}
          </Card>
        ) : model.isLoading ? (
          <SkeletonRows rows={1} />
        ) : null}

        <Chips
          options={[
            {
              value: "measures",
              label: t("Measures"),
            },
            {
              value: "llm",
              label: t("LLM context"),
            },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === "measures" && measures.error ? (
          <ErrorBox
            message={errorMessage(measures.error)}
            retryLabel={t("Retry")}
            onRetry={() => void measures.refetch()}
          />
        ) : null}

        {tab === "llm" ? (
          <Card>
            <SectionTitle
              detail={t(
                "LLM context built from approved measures and glossary only",
              )}
            >
              {t("LLM context")}
            </SectionTitle>

            {llm.isLoading ? (
              <SkeletonRows rows={1} />
            ) : llm.error ? (
              <ErrorBox
                message={errorMessage(llm.error)}
                retryLabel={t("Retry")}
                onRetry={() => void llm.refetch()}
              />
            ) : (
              <>
                <CodeBlock maxHeight={420}>{llmJson}</CodeBlock>

                <Btn
                  variant="secondary"
                  label={t("Copy JSON")}
                  icon={icons.copy}
                  disabled={!llmJson}
                  onPress={() => void copyLlmContext()}
                />
              </>
            )}
          </Card>
        ) : null}
      </Screen>

      <MeasureSheet
        visible={sheetOpen}
        measure={editing}
        orgId={orgId}
        modelId={modelId}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
      />
    </>
  );
}
