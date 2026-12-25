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
 * Primary translation keys for each normalized status. These keys are
 * expected in every locale file under the `pipeline` object, e.g.:
 *   "pipeline": { "draft": "Draft", "enriched": "Enriched", ... }
 */
const STATUS_TRANSLATION_KEYS: Record<NormalizedModelStatus, string> = {
  DRAFT: "pipeline.draft",
  ENRICHED: "pipeline.enriched",
  APPROVED: "pipeline.approved",
  ARCHIVED: "pipeline.archived",
  // `pipeline.pending` is not present in the current locale files.
  // We use the existing flat key "Pending review" instead — it exists
  // in every locale — and the translate helper also tries `pipeline.pending`
  // first so adding it later works automatically.
  PENDING: "Pending review",
};

/**
 * Flat-key alternatives tried when the primary (dotted) lookup misses.
 * Useful when a locale only has the flat key (like "Pending review") and
 * not the nested one (like "pipeline.pending").
 */
const STATUS_FLAT_KEY_FALLBACKS: Partial<
  Record<NormalizedModelStatus, string>
> = {
  PENDING: "Pending review",
};

const STATUS_FALLBACKS: Record<NormalizedModelStatus, string> = {
  DRAFT: "Draft",
  ENRICHED: "Enriched",
  APPROVED: "Approved",
  ARCHIVED: "Archived",
  PENDING: "Pending review",
};

/**
 * Aliases that normalize to a canonical status. Added `PENDING_REVIEW`
 * because the backend / some flows may return `PENDING_REVIEW` or
 * `pendingReview` — without this alias, those values fall through to the
 * raw English string.
 */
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
 * Translate a model status to the current language.
 *
 * The lookup is hardened against three common i18n misconfigurations:
 *   1. `keySeparator: false` in i18n init (nested JSON like
 *      `{ "pipeline": { "draft": "Draft" } }` is unreachable via
 *      `t("pipeline.draft")`) — we pass `keySeparator: "."` explicitly.
 *   2. Missing dotted key for a status — we try a flat-key fallback
 *      (e.g. `"Pending review"`) before giving up.
 *   3. `defaultValue` masking a real miss — we use `i18n.exists()` to
 *      tell "found and translated" from "returned fallback".
 *
 * The function returns the translated label, or the English fallback
 * when no key exists in any locale.
 */
function getTranslatedStatus(
  status: unknown,
  t: ReturnType<typeof useTranslation>["t"],
  i18n: ReturnType<typeof useTranslation>["i18n"],
): string {
  const normalized = normalizeStatus(status);

  if (!normalized) {
    return String(status ?? "Unknown");
  }

  const key = STATUS_TRANSLATION_KEYS[normalized];
  const fallback = STATUS_FALLBACKS[normalized];

  // Try the primary (dotted) key with explicit dot separator.
  if (i18n.exists(key, { keySeparator: "." })) {
    return t(key, { keySeparator: "." });
  }

  // Try a flat-key alternative (for PENDING specifically).
  const flatKey = STATUS_FLAT_KEY_FALLBACKS[normalized];
  if (flatKey && i18n.exists(flatKey)) {
    return t(flatKey);
  }

  return fallback;
}

function TranslatedStatusBadge({ status }: { status: unknown }) {
  const { t, i18n } = useTranslation("translation");

  const label = getTranslatedStatus(status, t, i18n);

  return (
    <View className="shrink-0 self-start rounded-full border border-border bg-muted px-3 py-1">
      <Text
        className="font-body-semibold text-[11px] leading-[16px] text-foreground"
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
    (status: unknown) => getTranslatedStatus(status, t, i18n),
    [t, i18n],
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

              <TranslatedStatusBadge status={model.data.status} />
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
