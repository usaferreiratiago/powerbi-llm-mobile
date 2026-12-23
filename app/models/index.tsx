// Semantic models: the Power BI and warehouse models whose measures are governed.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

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

const SOURCES: { value: SourceType; label: string }[] = [
  { value: "POWER_BI", label: "Power BI" },
  { value: "BIGQUERY", label: "BigQuery" },
  { value: "OTHER", label: "Other" },
];

const MODEL_STATUS_KEYS: Record<string, { key: string; fallback: string }> = {
  DRAFT: { key: "pipeline.draft", fallback: "Draft" },
  ENRICHED: { key: "pipeline.enriched", fallback: "Enriched" },
  APPROVED: { key: "pipeline.approved", fallback: "Approved" },
  ARCHIVED: { key: "pipeline.archived", fallback: "Archived" },
  PENDING: { key: "pipeline.pending", fallback: "Pending review" },
};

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

  const translateStatus = (status?: string | null): string => {
    if (!status) return "";
    const normalized = String(status).trim().toUpperCase();
    const mapped = MODEL_STATUS_KEYS[normalized];
    if (mapped) {
      return t(mapped.key, { defaultValue: mapped.fallback });
    }
    return t(status, { defaultValue: status });
  };

  const models = useQuery({
    queryKey: qk.models(orgId, page),
    queryFn: () => api.models(orgId, page, 20),
    enabled: !!orgId,
  });
  const total = models.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 20));

  const create = useMutation({
    mutationFn: () =>
      api.createModel(orgId, {
        name: name.trim(),
        description: description.trim() || undefined,
        sourceType,
      }),
    onSuccess: (model) => {
      void queryClient.invalidateQueries({
        queryKey: ["org", orgId, "models"],
      });
      toast.show({ message: t("Model created") });
      setCreating(false);
      setName("");
      setDescription("");
      router.push({
        pathname: "/(org)/models/[modelId]",
        params: { modelId: model.id },
      });
    },
  });

  return (
    <>
      <Screen<SemanticModel>
        title={t("Semantic models")}
        description={t(
          "Power BI and warehouse models whose measures you govern.",
        )}
        actions={
          canEdit
            ? [
                {
                  icon: icons.plus,
                  label: t("New model"),
                  onPress: () => setCreating(true),
                },
              ]
            : []
        }
        refreshing={models.isRefetching}
        onRefresh={() => void models.refetch()}
        list={{
          data: models.data?.items ?? [],
          keyExtractor: (model) => model.id,
          renderItem: (model) => (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={model.name}
              onPress={() =>
                router.push({
                  pathname: "/(org)/models/[modelId]",
                  params: { modelId: model.id },
                })
              }
              className="gap-stack rounded-card border-hairline border-border bg-card p-inset active:bg-secondary"
            >
              <View className="flex-row items-start gap-item">
                <Text className="flex-1 font-body-semibold text-[16px] leading-[22px] text-foreground">
                  {model.name}
                </Text>
                <StatusBadge
                  status={model.status}
                  label={translateStatus(model.status)}
                />
              </View>
              <Body muted>{model.description || t("No description")}</Body>
              <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
                {model.sourceType} · v{model.version} ·{" "}
                {formatDate(model.updatedAt, i18n.language)}
              </Text>
            </Pressable>
          ),
          empty: models.isLoading ? (
            <SkeletonRows />
          ) : models.error ? undefined : (
            <EmptyState
              icon={icons.database}
              title={t("No semantic models")}
              hint={t("Add a model, then define and approve its measures.")}
              action={
                canEdit ? (
                  <Btn
                    label={t("New model")}
                    icon={icons.plus}
                    onPress={() => setCreating(true)}
                  />
                ) : undefined
              }
            />
          ),
          footer:
            pages > 1 ? (
              <View className="flex-row items-center justify-between gap-item">
                <Btn
                  small
                  variant="secondary"
                  label={t("Previous")}
                  disabled={page <= 1}
                  onPress={() => setPage((value) => value - 1)}
                />
                <Body muted>
                  {t("Page")} {page} / {pages}
                </Body>
                <Btn
                  small
                  variant="secondary"
                  label={t("Next")}
                  disabled={page >= pages}
                  onPress={() => setPage((value) => value + 1)}
                />
              </View>
            ) : undefined,
        }}
      >
        {models.error ? (
          <ErrorBox
            message={errorMessage(models.error)}
            retryLabel={t("Retry")}
            onRetry={() => void models.refetch()}
          />
        ) : null}
      </Screen>

      <Sheet
        visible={creating}
        title={t("New semantic model")}
        onClose={() => setCreating(false)}
        footer={
          <Btn
            label={t("Create")}
            loading={create.isPending}
            disabled={!name.trim()}
            onPress={() => create.mutate()}
          />
        }
      >
        {create.error ? (
          <Banner tone="error">{errorMessage(create.error)}</Banner>
        ) : null}
        <Field
          label={t("Name")}
          value={name}
          onChangeText={setName}
          autoCapitalize="sentences"
          autoFocus
        />
        <Field
          label={t("Description")}
          value={description}
          onChangeText={setDescription}
          area
          autoCapitalize="sentences"
        />
        <Chips
          label={t("Source")}
          options={SOURCES.map((source) => ({
            ...source,
            label: t(source.label),
          }))}
          value={sourceType}
          onChange={setSourceType}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
