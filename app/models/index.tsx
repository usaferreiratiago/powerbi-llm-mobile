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
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

const DEFAULT_PAGE_SIZE = 20;

const SOURCES: { value: SourceType; label: string }[] = [
  { value: "POWER_BI", label: "Power BI" },
  { value: "BIGQUERY", label: "BigQuery" },
  { value: "OTHER", label: "Other" },
];

export default function ModelsScreen() {
  const { t, i18n } = useTranslation();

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
  // ---------------------------------------------------------------------------

  const translateStatus = (status: unknown): string => {
    const translated = getModelStatusTranslation(status);

    if (!translated.key) {
      return t("Unknown", {
        defaultValue: translated.fallback || "Unknown",
      });
    }

    return t(translated.key, {
      defaultValue: translated.fallback,
    });
  };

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
      })}
      hint={t("Add a model, then define and approve its measures.", {
        defaultValue: "Add a model, then define and approve its measures.",
      })}
      action={
        canEdit ? (
          <Btn
            label={t("New model", {
              defaultValue: "New model",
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

  return (
    <>
      <Screen<SemanticModel>
        title={t("Semantic models", {
          defaultValue: "Semantic models",
        })}
        description={t(
          "Power BI and warehouse models whose measures you govern.",
          {
            defaultValue:
              "Power BI and warehouse models whose measures you govern.",
          },
        )}
        actions={
          canEdit
            ? [
                {
                  icon: icons.plus,
                  label: t("New model", {
                    defaultValue: "New model",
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
                  })}
                  disabled={page <= 1}
                  onPress={goToPreviousPage}
                />

                <Body muted>
                  {t("Page", {
                    defaultValue: "Page",
                  })}{" "}
                  {page} / {pages}
                </Body>

                <Btn
                  small
                  variant="secondary"
                  label={t("Next", {
                    defaultValue: "Next",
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
        })}
        onClose={closeCreateForm}
        footer={
          <Btn
            label={t("Create", {
              defaultValue: "Create",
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
          })}
          value={name}
          onChangeText={setName}
          autoCapitalize="sentences"
          autoFocus
        />

        <Field
          label={t("Description", {
            defaultValue: "Description",
          })}
          value={description}
          onChangeText={setDescription}
          area
          autoCapitalize="sentences"
        />

        <Chips
          label={t("Source", {
            defaultValue: "Source",
          })}
          options={SOURCES.map((source) => ({
            ...source,
            label: t(source.label, {
              defaultValue: source.label,
            }),
          }))}
          value={sourceType}
          onChange={setSourceType}
        />
      </Sheet>
    </>
  );
}
