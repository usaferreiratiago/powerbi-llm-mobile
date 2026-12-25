// Semantic models: Power BI and warehouse models whose measures are governed.
import { useToast } from "@/components/ui/Toast";
import {
  Banner,
  Body,
  Btn,
  Chips,
  EmptyState,
  ErrorBox,
  Field,
  formatDate,
  icons,
  Screen,
  Sheet,
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { api, qk, type SemanticModel, type SourceType } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { getModelStatusTranslation } from "@/src/i18n/model-status";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

const DEFAULT_PAGE_SIZE = 20;

const SOURCES: { value: SourceType; label: string }[] = [
  { value: "POWER_BI", label: "Power BI" },
  { value: "BIGQUERY", label: "BigQuery" },
  { value: "OTHER", label: "Other" },
];

export default function ModelsScreen() {
  const { t, i18n } = useTranslation("translation");

  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { orgId, canEdit } = useOrg();

  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("POWER_BI");

  // ---------------------------------------------------------------------------
  // Models query
  // ---------------------------------------------------------------------------

  const models = useQuery({
    queryKey: qk.models(orgId, page),
    queryFn: () => api.models(orgId, page, DEFAULT_PAGE_SIZE),
    enabled: Boolean(orgId),
  });

  const modelItems = models.data?.items ?? [];
  const total = models.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / DEFAULT_PAGE_SIZE));

  // ---------------------------------------------------------------------------
  // Translation helpers
  //
  // Status keys come from getModelStatusTranslation() as e.g. "pipeline.draft".
  // The lookup is hardened against three common misconfigurations:
  //   1. `defaultValue` masking a real miss (we now always resolve the key first).
  //   2. `keySeparator: false` in i18n config (we pass `keySeparator: "."` per
  //      call so nested JSON like { pipeline: { draft: "Draft" } } still resolves).
  //   3. Missing `Unknown` translation key (we always echo the fallback in that
  //      branch, never the raw key).
  // ---------------------------------------------------------------------------

  const translateStatus = useCallback(
    (status: unknown): string => {
      const translated = getModelStatusTranslation(status) as
        | { key?: string | null; fallback?: string | null }
        | null
        | undefined;

      const key = translated?.key?.trim();
      const fallback = (translated?.fallback ?? "").trim() || "Unknown";

      // No translation key from the mapping (e.g. status not recognised).
      if (!key) {
        return t("Unknown", {
          defaultValue: fallback,
          keySeparator: ".",
        });
      }

      // Key exists in the loaded resources → resolve it directly.
      // `i18n.exists` honours the current language and any fallbackLng chain.
      if (i18n.exists(key, { keySeparator: "." })) {
        return t(key, { keySeparator: "." });
      }

      // Final attempt: force dot-separated lookup for this call. This is what
      // makes nested JSON (`{ "pipeline": { "draft": "…" } }`) resolve even
      // when the global config set `keySeparator: false`.
      const resolved = t(key, {
        keySeparator: ".",
        defaultValue: fallback,
      });

      // If the lookup returned the key itself, we didn't find it — use fallback.
      return resolved === key ? fallback : resolved;
    },
    [i18n, t],
  );

  // ---------------------------------------------------------------------------
  // Create model
  // ---------------------------------------------------------------------------

  const resetCreateForm = () => {
    setName("");
    setDescription("");
    setSourceType("POWER_BI");
  };

  const closeCreateForm = () => {
    setCreating(false);
    create.reset();
    resetCreateForm();
  };

  const create = useMutation({
    mutationFn: () => {
      if (!orgId) {
        throw new Error("An organization must be selected.");
      }

      const modelName = name.trim();

      if (!modelName) {
        throw new Error("Model name is required.");
      }

      return api.createModel(orgId, {
        name: modelName,
        description: description.trim() || undefined,
        sourceType,
      });
    },

    onSuccess: async (model) => {
      await queryClient.invalidateQueries({
        queryKey: ["org", orgId, "models"],
      });

      toast.show({
        message: t("Model created", {
          defaultValue: "Model created",
          keySeparator: ".",
        }),
      });

      closeCreateForm();

      router.push({
        pathname: "/(org)/models/[modelId]",
        params: {
          modelId: model.id,
        },
      });
    },

    onError: (error) => {
      toast.show({
        message: errorMessage(error),
      });
    },
  });

  // ---------------------------------------------------------------------------
  // Model navigation
  // ---------------------------------------------------------------------------

  const openModel = (model: SemanticModel) => {
    router.push({
      pathname: "/(org)/models/[modelId]",
      params: {
        modelId: model.id,
      },
    });
  };

  // ---------------------------------------------------------------------------
  // Pagination
  // ---------------------------------------------------------------------------

  const goToPreviousPage = () => {
    setPage((current) => Math.max(1, current - 1));
  };

  const goToNextPage = () => {
    setPage((current) => Math.min(pages, current + 1));
  };

  // ---------------------------------------------------------------------------
  // Model list
  // ---------------------------------------------------------------------------

  const renderModel = (model: SemanticModel) => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={model.name}
      onPress={() => openModel(model)}
      className="gap-stack rounded-card border-hairline border-border bg-card p-inset active:bg-secondary"
    >
      <View className="flex-row items-start gap-item">
        <Text
          numberOfLines={2}
          className="min-w-0 flex-1 font-body-semibold text-[16px] leading-[22px] text-foreground"
        >
          {model.name}
        </Text>

        <StatusBadge
          status={String(model.status ?? "UNKNOWN")}
          label={translateStatus(model.status)}
        />
      </View>

      <Body muted>
        {model.description?.trim() ||
          t("No description", {
            defaultValue: "No description",
            keySeparator: ".",
          })}
      </Body>
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
        {t(
          SOURCES.find((source) => source.value === model.sourceType)?.label ??
            String(model.sourceType),
          {
            defaultValue:
              SOURCES.find((source) => source.value === model.sourceType)
                ?.label ?? String(model.sourceType),
            keySeparator: ".",
          },
        )}
        {" · "}v{model.version}
        {" · "}
        {formatDate(model.updatedAt, i18n.language)}
      </Text>
    </Pressable>
  );

  // ---------------------------------------------------------------------------
  // Empty state
  // ---------------------------------------------------------------------------

  const emptyContent = models.isLoading ? (
    <SkeletonRows />
  ) : models.error ? undefined : (
    <EmptyState
      icon={icons.database}
      title={t("No semantic models", {
        defaultValue: "No semantic models",
        keySeparator: ".",
      })}
      hint={t("Add a model, then define and approve its measures.", {
        defaultValue: "Add a model, then define and approve its measures.",
        keySeparator: ".",
      })}
      action={
        canEdit ? (
          <Btn
            label={t("New model", {
              defaultValue: "New model",
              keySeparator: ".",
            })}
            icon={icons.plus}
            onPress={() => setCreating(true)}
          />
        ) : undefined
      }
    />
  );

  // ---------------------------------------------------------------------------
  // Screen
  // ---------------------------------------------------------------------------
  {
    /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
  }
  return (
    <>
      <Screen<SemanticModel>
        title={t("Semantic models", {
          defaultValue: "Semantic models",
          keySeparator: ".",
        })}
        description={t(
          "Power BI and warehouse models whose measures you govern.",
          {
            defaultValue:
              "Power BI and warehouse models whose measures you govern.",
            keySeparator: ".",
          },
        )}
        actions={
          canEdit
            ? [
                {
                  icon: icons.plus,
                  label: t("New model", {
                    defaultValue: "New model",
                    keySeparator: ".",
                  }),
                  onPress: () => setCreating(true),
                },
              ]
            : []
        }
        refreshing={models.isRefetching}
        onRefresh={() => void models.refetch()}
        list={{
          data: modelItems,
          keyExtractor: (model) => model.id,
          renderItem: (model) => renderModel(model),
          empty: emptyContent,
          footer:
            pages > 1 ? (
              <View className="flex-row items-center justify-between gap-item">
                <Btn
                  small
                  variant="secondary"
                  label={t("Previous", {
                    defaultValue: "Previous",
                    keySeparator: ".",
                  })}
                  disabled={page <= 1}
                  onPress={goToPreviousPage}
                />

                <Body muted>
                  {t("Page", {
                    defaultValue: "Page",
                    keySeparator: ".",
                  })}{" "}
                  {page} / {pages}
                </Body>

                <Btn
                  small
                  variant="secondary"
                  label={t("Next", {
                    defaultValue: "Next",
                    keySeparator: ".",
                  })}
                  disabled={page >= pages}
                  onPress={goToNextPage}
                />
              </View>
            ) : undefined,
        }}
      >
        {models.error ? (
          <ErrorBox
            message={errorMessage(models.error)}
            retryLabel={t("Retry", {
              defaultValue: "Retry",
              keySeparator: ".",
            })}
            onRetry={() => void models.refetch()}
          />
        ) : null}
      </Screen>

      {/* Create model sheet */}
      <Sheet
        visible={creating}
        title={t("New semantic model", {
          defaultValue: "New semantic model",
          keySeparator: ".",
        })}
        onClose={closeCreateForm}
        footer={
          <Btn
            label={t("Create", {
              defaultValue: "Create",
              keySeparator: ".",
            })}
            loading={create.isPending}
            disabled={!name.trim() || create.isPending}
            onPress={() => create.mutate()}
          />
        }
      >
        {create.error ? (
          <Banner tone="error">{errorMessage(create.error)}</Banner>
        ) : null}

        <Field
          label={t("Name", {
            defaultValue: "Name",
            keySeparator: ".",
          })}
          value={name}
          onChangeText={setName}
          autoCapitalize="sentences"
          autoFocus
        />

        <Field
          label={t("Description", {
            defaultValue: "Description",
            keySeparator: ".",
          })}
          value={description}
          onChangeText={setDescription}
          area
          autoCapitalize="sentences"
        />

        <Chips
          label={t("Source", {
            defaultValue: "Source",
            keySeparator: ".",
          })}
          options={SOURCES.map((source) => ({
            ...source,
            label: t(source.label, {
              defaultValue: source.label,
              keySeparator: ".",
            }),
          }))}
          value={sourceType}
          onChange={setSourceType}
        />
      </Sheet>
    </>
  );
}
