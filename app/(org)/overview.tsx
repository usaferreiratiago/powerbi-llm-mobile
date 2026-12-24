// Overview: governance health at a glance.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import {
  Body,
  Btn,
  Card,
  EmptyState,
  ErrorBox,
  formatDate,
  Icon,
  icons,
  Screen,
  SectionTitle,
  SkeletonRows,
  StatTile,
  StatusBadge,
} from "@/features/ui";
import { api, qk } from "@/lib/api";
import { asList, errorMessage, http, orgPath } from "@/lib/http";
import { useThemeColors } from "@/lib/theme";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

const PIPELINE = [
  {
    status: "Draft",
    statusKey: "pipeline.draft",
    hint: "Being defined",
    hintKey: "pipeline.draftHint",
  },
  {
    status: "Enriched",
    statusKey: "pipeline.enriched",
    hint: "Descriptions and synonyms added",
    hintKey: "pipeline.enrichedHint",
  },
  {
    status: "Approved",
    statusKey: "pipeline.approved",
    hint: "Trusted by the LLM",
    hintKey: "pipeline.approvedHint",
  },
  {
    status: "Archived",
    statusKey: "pipeline.archived",
    hint: "No longer in use",
    hintKey: "pipeline.archivedHint",
  },
] as const;

const STATUS_KEY_MAP: Record<string, { key: string; fallback: string }> = {
  draft: { key: "pipeline.draft", fallback: "Draft" },
  enriched: { key: "pipeline.enriched", fallback: "Enriched" },
  approved: { key: "pipeline.approved", fallback: "Approved" },
  archived: { key: "pipeline.archived", fallback: "Archived" },
};

export default function OverviewScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const { orgId, organization } = useOrg();
  const enabled = Boolean(orgId);

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const translateStatus = (status?: string | null): string => {
    if (!status) return "";
    const normalized = String(status).trim().toLowerCase();
    const mapped = STATUS_KEY_MAP[normalized];
    if (mapped) {
      return t(mapped.key, { defaultValue: mapped.fallback });
    }
    return t(status, { defaultValue: status });
  };

  const models = useQuery({
    queryKey: qk.models(orgId, 1),
    queryFn: () => api.models(orgId, 1, 100),
    enabled,
    staleTime: 15_000,
    retry: 1,
  });

  const glossary = useQuery({
    queryKey: qk.glossary(orgId),
    queryFn: () => api.glossary(orgId),
    enabled,
    staleTime: 15_000,
    retry: 1,
  });

  const members = useQuery({
    queryKey: qk.feature(orgId, "/members"),
    queryFn: async () =>
      asList<unknown>(await http<unknown>("GET", `${orgPath(orgId)}/members`)),
    enabled,
    staleTime: 15_000,
    retry: 1,
  });

  const items = useMemo(
    () => (Array.isArray(models.data?.items) ? models.data.items : []),
    [models.data?.items],
  );

  const byStatus = useMemo(
    () =>
      items.reduce<Record<string, number>>((acc, model) => {
        const key = String(model.status ?? "").toLowerCase();
        if (!key) return acc;
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    [items],
  );

  const show = (value: number | undefined) =>
    value === undefined ? "–" : value;

  const refreshing =
    models.isRefetching || glossary.isRefetching || members.isRefetching;

  const glossaryCount = Array.isArray(glossary.data)
    ? glossary.data.length
    : undefined;
  const membersCount = Array.isArray(members.data)
    ? members.data.length
    : undefined;

  return (
    <Screen
      title={organization?.name ?? t("Overview")}
      description={t("Governance health at a glance.")}
      refreshing={refreshing}
      onRefresh={() => {
        void models.refetch();
        void glossary.refetch();
        void members.refetch();
      }}
    >
      {models.error ? (
        <ErrorBox
          message={errorMessage(models.error)}
          retryLabel={t("Retry")}
          onRetry={() => void models.refetch()}
        />
      ) : null}

      {glossary.error && !models.error ? (
        <ErrorBox
          message={errorMessage(glossary.error)}
          retryLabel={t("Retry")}
          onRetry={() => void glossary.refetch()}
        />
      ) : null}

      <View className="flex-row flex-wrap gap-item">
        <View
          className={cn(
            isWide
              ? "min-w-[200px] flex-1 basis-[23%]"
              : isTabletOrWide
                ? "min-w-[240px] flex-1 basis-[48%]"
                : "w-full",
          )}
        >
          <StatTile
            label={t("Semantic models")}
            value={show(models.data?.total)}
          />
        </View>
        <View
          className={cn(
            isWide
              ? "min-w-[200px] flex-1 basis-[23%]"
              : isTabletOrWide
                ? "min-w-[240px] flex-1 basis-[48%]"
                : "w-full",
          )}
        >
          <StatTile
            label={t("Approved models")}
            value={show(models.data ? (byStatus.approved ?? 0) : undefined)}
          />
        </View>
        <View
          className={cn(
            isWide
              ? "min-w-[200px] flex-1 basis-[23%]"
              : isTabletOrWide
                ? "min-w-[240px] flex-1 basis-[48%]"
                : "w-full",
          )}
        >
          <StatTile label={t("Glossary terms")} value={show(glossaryCount)} />
        </View>
        <View
          className={cn(
            isWide
              ? "min-w-[200px] flex-1 basis-[23%]"
              : isTabletOrWide
                ? "min-w-[240px] flex-1 basis-[48%]"
                : "w-full",
          )}
        >
          <StatTile label={t("Members")} value={show(membersCount)} />
        </View>
      </View>
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      <View
        className={cn(
          "w-full gap-item",
          isWide ? "flex-row items-start" : "flex-col",
        )}
      >
        <View className={cn(isWide ? "min-w-0 flex-[1.45]" : "w-full")}>
          <Card>
            <View className="flex-row items-center justify-between">
              <SectionTitle>{t("Recent models")}</SectionTitle>
              <Btn
                small
                variant="ghost"
                label={t("All")}
                onPress={() => router.replace("/(org)/models")}
              />
            </View>
            {models.isLoading ? (
              <SkeletonRows rows={2} />
            ) : items.length === 0 ? (
              <EmptyState
                icon={icons.database}
                title={t("No models yet")}
                hint={t(
                  "Register your first Power BI semantic model to start curating measures.",
                )}
                action={
                  <Btn
                    label={t("New model")}
                    icon={icons.plus}
                    onPress={() => router.replace("/(org)/models")}
                  />
                }
              />
            ) : (
              items.slice(0, 6).map((model, index) => (
                <Pressable
                  key={model.id}
                  accessibilityRole="link"
                  accessibilityLabel={model.name}
                  onPress={() =>
                    router.push({
                      pathname: "/(org)/models/[modelId]",
                      params: { modelId: model.id },
                    })
                  }
                  className={cn(
                    "min-h-[56px] flex-row items-center gap-item py-stack active:opacity-70",
                    index > 0 && "border-t-hairline border-border",
                  )}
                >
                  <View className="min-w-0 flex-1">
                    <Text
                      numberOfLines={1}
                      className="font-body-medium text-[15px] leading-[20px] text-foreground"
                    >
                      {model.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="font-body text-[13px] leading-[18px] text-muted-foreground"
                    >
                      v{model.version} · {t("updated")}{" "}
                      {formatDate(model.updatedAt, i18n.language)}
                    </Text>
                  </View>
                  <StatusBadge
                    status={model.status}
                    label={translateStatus(model.status)}
                  />
                  <Icon
                    icon={icons.chevronRight}
                    size={16}
                    color={c.mutedForeground}
                  />
                </Pressable>
              ))
            )}
          </Card>
        </View>

        <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
          <Card>
            <SectionTitle>{t("Pipeline")}</SectionTitle>
            {PIPELINE.map((stage) => (
              <View
                key={stage.status}
                className="flex-row items-center gap-item"
              >
                <View className="min-w-0 flex-1">
                  <Text
                    numberOfLines={1}
                    className="font-body-medium text-[15px] leading-[20px] text-foreground"
                  >
                    {t(stage.statusKey, { defaultValue: stage.status })}
                  </Text>
                  <Body muted className="text-[13px] leading-[18px]">
                    {t(stage.hintKey, { defaultValue: stage.hint })}
                  </Body>
                </View>
                <Text
                  className="font-display text-[20px] leading-[26px] text-foreground"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {models.data
                    ? (byStatus[stage.status.toLowerCase()] ?? 0)
                    : "–"}
                </Text>
              </View>
            ))}
          </Card>
        </View>
      </View>
    </Screen>
  );
}
