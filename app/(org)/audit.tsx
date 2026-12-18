// Audit log: every governed change, filterable by action, entity, actor and date. Admins only.
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useForm } from "@/features/hooks";
import {
    Body,
    Btn,
    Card,
    CodeBlock,
    EmptyState,
    ErrorBox,
    Field,
    formatDate,
    icons,
    KeyValue,
    pretty,
    Screen,
    Sheet,
    SkeletonRows,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

interface AuditLogEntry {
  id: string;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: unknown;
  createdAt: string;
}

interface AuditPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

const EMPTY_FILTERS = {
  action: "",
  entity: "",
  entityId: "",
  actorId: "",
  from: "",
  to: "",
};
const LIMIT = 25;

/** Turns YYYY-MM-DD into an ISO timestamp at the start or the end of that day. */
function toIsoTimestamp(value: string, endOfDay: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? `${trimmed}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`
      : trimmed,
  );
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function AuditScreen() {
  const { t, i18n } = useTranslation();
  const { orgId, canAdmin, role } = useOrg();
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const draft = useForm(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);

  const query = useQuery({
    queryKey: qk.feature(orgId, "audit", page, JSON.stringify(applied)),
    queryFn: () => {
      const parts = [`page=${page}`, `limit=${LIMIT}`];
      (["action", "entity", "entityId", "actorId"] as const).forEach((key) => {
        if (applied[key].trim())
          parts.push(`${key}=${encodeURIComponent(applied[key].trim())}`);
      });
      const from = toIsoTimestamp(applied.from, false);
      const to = toIsoTimestamp(applied.to, true);
      if (from) parts.push(`from=${encodeURIComponent(from)}`);
      if (to) parts.push(`to=${encodeURIComponent(to)}`);
      return http<AuditPage>(
        "GET",
        `${orgPath(orgId)}/audit-logs?${parts.join("&")}`,
      );
    },
    enabled: !!orgId && canAdmin,
  });

  if (role && !canAdmin) return <Redirect href="/(org)/overview" />;

  const total = query.data?.total ?? 0;
  const pages = query.data?.totalPages ?? Math.max(1, Math.ceil(total / LIMIT));
  const activeFilters = Object.values(applied).filter((value) =>
    value.trim(),
  ).length;

  return (
    <>
      <Screen<AuditLogEntry>
        title={t("Audit log")}
        description={t(
          "Every change to models, measures, glossary and access is recorded here.",
        )}
        actions={[
          {
            icon: { ios: "line.3.horizontal.decrease", android: "filter_list" },
            label: t("Filters"),
            onPress: () => setFiltersOpen(true),
          },
        ]}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        list={{
          data: query.data?.items ?? [],
          keyExtractor: (entry) => entry.id,
          renderItem: (entry) => (
            <Card>
              <View className="flex-row items-start gap-item">
                <Text className="flex-1 font-mono text-[13px] leading-[18px] text-foreground">
                  {entry.action}
                </Text>
                <Text className="font-body text-[12px] leading-[18px] text-muted-foreground">
                  {formatDate(entry.createdAt, i18n.language)}
                </Text>
              </View>
              <KeyValue label={t("Entity")} value={entry.entity} />
              {entry.entityId ? (
                <KeyValue label={t("Entity ID")} value={entry.entityId} mono />
              ) : null}
              {entry.actorId ? (
                <KeyValue label={t("Actor")} value={entry.actorId} mono />
              ) : null}
              {entry.metadata &&
              Object.keys(entry.metadata as object).length > 0 ? (
                <CodeBlock maxHeight={140}>{pretty(entry.metadata)}</CodeBlock>
              ) : null}
            </Card>
          ),
          empty: query.isLoading ? (
            <SkeletonRows />
          ) : query.error ? undefined : (
            <EmptyState
              icon={icons.history}
              title={t("No audit entries")}
              hint={t("Changes will appear here as your team works.")}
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
                  onPress={() => setPage(page - 1)}
                />
                <Body muted>
                  {t("Page")} {page} / {pages}
                </Body>
                <Btn
                  small
                  variant="secondary"
                  label={t("Next")}
                  disabled={page >= pages}
                  onPress={() => setPage(page + 1)}
                />
              </View>
            ) : undefined,
        }}
      >
        {query.error ? (
          <ErrorBox
            message={errorMessage(query.error)}
            retryLabel={t("Retry")}
            onRetry={() => void query.refetch()}
          />
        ) : null}
        {query.data ? (
          <Body muted>
            {total} {t("entries")}
            {activeFilters
              ? ` · ${activeFilters} ${t("Filters").toLowerCase()}`
              : ""}
          </Body>
        ) : null}
      </Screen>

      <Sheet
        visible={filtersOpen}
        title={t("Filters")}
        onClose={() => setFiltersOpen(false)}
        footer={
          <>
            <Btn
              label={t("Apply filters")}
              onPress={() => {
                setApplied(draft.values);
                setPage(1);
                setFiltersOpen(false);
              }}
            />
            <Btn
              variant="ghost"
              label={t("Clear")}
              onPress={() => {
                draft.reset();
                setApplied(EMPTY_FILTERS);
                setPage(1);
                setFiltersOpen(false);
              }}
            />
          </>
        }
      >
        <Field
          label={t("Action")}
          value={draft.values.action}
          onChangeText={draft.set("action")}
          mono
        />
        <Field
          label={t("Entity")}
          value={draft.values.entity}
          onChangeText={draft.set("entity")}
          mono
        />
        <Field
          label={t("Entity ID")}
          value={draft.values.entityId}
          onChangeText={draft.set("entityId")}
          mono
        />
        <Field
          label={t("Actor ID")}
          value={draft.values.actorId}
          onChangeText={draft.set("actorId")}
          mono
        />
        <Field
          label={t("From")}
          value={draft.values.from}
          onChangeText={draft.set("from")}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
        />
        <Field
          label={t("To")}
          value={draft.values.to}
          onChangeText={draft.set("to")}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
        />
      </Sheet>
    </>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
