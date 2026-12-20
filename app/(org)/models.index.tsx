// Semantic models: Power BI and warehouse models governed by the organization.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { trimmedOrUndefined, useForm, useOrgQuery } from "@/features/hooks";
import {
    Banner,
    Body,
    Btn,
    Card,
    Chips,
    EmptyState,
    ErrorBox,
    Field,
    formatDate,
    icons,
    KeyValue,
    Screen,
    Sheet,
    SkeletonRows,
    StatusBadge,
} from "@/features/ui";
import { qk, type SourceType } from "@/lib/api";
import { asList, errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

interface SemanticModelItem {
  id: string;
  name: string;
  description?: string | null;
  sourceType: SourceType;
  status: string;
  version: string | number;
  updatedAt?: string | null;
}

interface ModelsListResponse {
  items?: SemanticModelItem[];
  total?: number;
}

const SOURCE_OPTIONS: { value: SourceType; label: string }[] = [
  { value: "POWER_BI", label: "Power BI" },
  { value: "BIGQUERY", label: "BigQuery" },
  { value: "OTHER", label: "Other" },
];

const SOURCE_LABEL: Record<SourceType, string> = {
  POWER_BI: "Power BI",
  BIGQUERY: "BigQuery",
  OTHER: "Other",
};

const EMPTY = {
  name: "",
  description: "",
};

const PAGE_LIMIT = 12;

export default function ModelsIndexScreen({
  onSelectModel,
}: {
  onSelectModel?: (modelId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin, role } = useOrg();

  const normalizedRole = String(role ?? "").toUpperCase();
  const canEdit =
    canAdmin ||
    normalizedRole === "EDITOR" ||
    normalizedRole === "ADMIN" ||
    normalizedRole === "OWNER";

  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [sourceType, setSourceType] = useState<SourceType>("POWER_BI");
  const form = useForm(EMPTY);
  const { setValues } = form;
  const v = form.values;

  const modelsQuery = useOrgQuery<ModelsListResponse>(
    orgId,
    `/models?page=${page}&limit=${PAGE_LIMIT}`,
    {
      select: (raw) => {
        if (raw && typeof raw === "object" && "items" in raw) {
          return raw as ModelsListResponse;
        }
        return { items: asList<SemanticModelItem>(raw) };
      },
    },
  );

  useEffect(() => {
    if (!open) return;
    setValues(EMPTY);
    setSourceType("POWER_BI");
  }, [open, setValues]);

  const items = modelsQuery.data?.items ?? [];
  const total = modelsQuery.data?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/models"),
    });
    void queryClient.invalidateQueries({
      queryKey: qk.models(orgId, page),
    });
  };

  const create = useMutation({
    mutationFn: () => {
      const description = trimmedOrUndefined(v.description);
      return http<SemanticModelItem>("POST", `${orgPath(orgId)}/models`, {
        name: v.name.trim(),
        sourceType,
        ...(description ? { description } : {}),
      });
    },
    onSuccess: (created) => {
      refresh();
      toast.show({ message: t("Model created") });
      setOpen(false);
      setPage(1);
      onSelectModel?.(created.id);
    },
  });

  const startCreate = () => {
    setOpen(true);
  };

  return (
    <>
      <Screen<SemanticModelItem>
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
                  onPress: startCreate,
                },
              ]
            : []
        }
        refreshing={modelsQuery.isRefetching}
        onRefresh={() => void modelsQuery.refetch()}
        list={{
          data: items,
          keyExtractor: (item) => item.id,
          renderItem: (item) => (
            <Card>
              <View className="flex-row items-start gap-item">
                <View className="flex-1">
                  <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                    {item.name}
                  </Text>
                  <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
                    {t(SOURCE_LABEL[item.sourceType] ?? item.sourceType)} · v
                    {item.version}
                  </Text>
                </View>
                <StatusBadge status={item.status} label={t(item.status)} />
              </View>

              <Body muted>
                {item.description?.trim()
                  ? item.description
                  : t("No description")}
              </Body>

              {item.updatedAt ? (
                <KeyValue
                  label={t("Updated")}
                  value={formatDate(item.updatedAt, i18n.language)}
                />
              ) : null}

              {onSelectModel ? (
                <View className="flex-row flex-wrap gap-stack">
                  <Btn
                    small
                    variant="secondary"
                    label={t("Open model")}
                    onPress={() => onSelectModel(item.id)}
                  />
                </View>
              ) : null}
            </Card>
          ),
          empty: modelsQuery.isLoading ? (
            <SkeletonRows />
          ) : modelsQuery.error ? undefined : (
            <EmptyState
              icon={icons.key}
              title={t("No semantic models")}
              hint={t("Add a model, then define and approve its measures.")}
              action={
                canEdit ? (
                  <Btn
                    label={t("New model")}
                    icon={icons.plus}
                    onPress={startCreate}
                  />
                ) : undefined
              }
            />
          ),
        }}
      >
        {modelsQuery.error ? (
          <ErrorBox
            message={errorMessage(modelsQuery.error)}
            retryLabel={t("Retry")}
            onRetry={() => void modelsQuery.refetch()}
          />
        ) : null}

        {totalPages > 1 ? (
          <Card>
            <View className="flex-row items-center justify-between gap-stack">
              <Btn
                small
                variant="secondary"
                label={t("Previous")}
                disabled={page <= 1 || modelsQuery.isFetching}
                onPress={() => setPage((prev) => Math.max(1, prev - 1))}
              />
              <Text className="text-[13px] text-muted-foreground">
                {t("Page")} {page} {t("of")} {totalPages}
              </Text>
              <Btn
                small
                variant="secondary"
                label={t("Next")}
                disabled={page >= totalPages || modelsQuery.isFetching}
                onPress={() =>
                  setPage((prev) => Math.min(totalPages, prev + 1))
                }
              />
            </View>
          </Card>
        ) : null}
      </Screen>

      <Sheet
        visible={open}
        title={t("New semantic model")}
        onClose={() => setOpen(false)}
        footer={
          <Btn
            label={t("Create")}
            loading={create.isPending}
            disabled={v.name.trim().length < 2}
            onPress={() => create.mutate()}
          />
        }
      >
        {create.error ? (
          <Banner tone="error">
            {errorMessage(create.error, t("Unable to create model."))}
          </Banner>
        ) : null}

        <Field
          label={t("Name")}
          value={v.name}
          onChangeText={form.set("name")}
          autoCapitalize="words"
          maxLength={120}
        />

        <Chips
          label={t("Source")}
          options={SOURCE_OPTIONS.map((option) => ({
            value: option.value,
            label: t(option.label),
          }))}
          value={sourceType}
          onChange={setSourceType}
        />

        <Field
          label={t("Description")}
          value={v.description}
          onChangeText={form.set("description")}
          multiline
          maxLength={2000}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
