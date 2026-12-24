// Audit log: every governed change, filterable by action, entity, actor and date. Admins only.
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Text, useWindowDimensions, View } from "react-native";

import {
  Banner,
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
import { cn } from "@/lib/utils";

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
  items?: AuditLogEntry[];
  data?: AuditLogEntry[];
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}

type FilterKey = "action" | "entity" | "entityId" | "actorId" | "from" | "to";
type FilterValues = Record<FilterKey, string>;

const EMPTY_FILTERS: FilterValues = {
  action: "",
  entity: "",
  entityId: "",
  actorId: "",
  from: "",
  to: "",
};

const LIMIT = 25;

/** Turns YYYY-MM-DD (or ISO date string) into an ISO timestamp at start or end of day. */
function toIsoTimestamp(value: string, endOfDay: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeAuditPage(
  raw: AuditPage | AuditLogEntry[] | null | undefined,
  page: number,
): { items: AuditLogEntry[]; total: number; totalPages: number } {
  if (Array.isArray(raw)) {
    return {
      items: raw,
      total: raw.length,
      totalPages: Math.max(1, Math.ceil(raw.length / LIMIT)),
    };
  }
  const items = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.data)
      ? raw.data
      : [];
  const total =
    typeof raw?.total === "number" && Number.isFinite(raw.total)
      ? raw.total
      : items.length;
  const totalPages =
    typeof raw?.totalPages === "number" && raw.totalPages > 0
      ? raw.totalPages
      : Math.max(1, Math.ceil(total / LIMIT), page);
  return { items, total, totalPages };
}

function sanitizeFilters(values: FilterValues): FilterValues {
  return {
    action: (values.action ?? "").trim(),
    entity: (values.entity ?? "").trim(),
    entityId: (values.entityId ?? "").trim(),
    actorId: (values.actorId ?? "").trim(),
    from: (values.from ?? "").trim(),
    to: (values.to ?? "").trim(),
  };
}

export default function AuditScreen() {
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin, role } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [draft, setDraft] = useState<FilterValues>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<FilterValues>(EMPTY_FILTERS);

  useEffect(() => {
    setPage(1);
    setApplied(EMPTY_FILTERS);
    setDraft(EMPTY_FILTERS);
    setFilterError(null);
  }, [orgId]);

  const appliedKey = useMemo(() => JSON.stringify(applied), [applied]);

  const query = useQuery({
    queryKey: qk.feature(orgId, "audit", page, appliedKey),
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(LIMIT));

      if (applied.action) params.set("action", applied.action);
      if (applied.entity) params.set("entity", applied.entity);
      if (applied.entityId) params.set("entityId", applied.entityId);
      if (applied.actorId) params.set("actorId", applied.actorId);

      const fromIso = toIsoTimestamp(applied.from, false);
      const toIso = toIsoTimestamp(applied.to, true);
      if (fromIso) params.set("from", fromIso);
      if (toIso) params.set("to", toIso);

      const res = await http<AuditPage | AuditLogEntry[]>(
        "GET",
        `${orgPath(orgId)}/audit-logs?${params.toString()}`,
      );
      return normalizeAuditPage(res, page);
    },
    enabled: Boolean(orgId) && canAdmin,
    staleTime: 15_000,
    retry: 1,
  });

  if (role && !canAdmin) return <Redirect href="/(org)/overview" />;

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = query.data?.totalPages ?? 1;
  const activeFilters = Object.values(applied).filter(Boolean).length;

  const updateDraft = (key: FilterKey) => (value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const openFilters = () => {
    setDraft({ ...applied });
    setFilterError(null);
    setFiltersOpen(true);
  };

  const applyFilters = () => {
    const cleaned = sanitizeFilters(draft);
    const fromIso = cleaned.from ? toIsoTimestamp(cleaned.from, false) : null;
    const toIso = cleaned.to ? toIsoTimestamp(cleaned.to, true) : null;

    if (cleaned.from && !fromIso) {
      setFilterError(t('Invalid "From" date. Use YYYY-MM-DD.'));
      return;
    }
    if (cleaned.to && !toIso) {
      setFilterError(t('Invalid "To" date. Use YYYY-MM-DD.'));
      return;
    }
    if (fromIso && toIso && new Date(fromIso) > new Date(toIso)) {
      setFilterError(t('"From" date must be earlier than or equal to "To".'));
      return;
    }

    setFilterError(null);
    setApplied(cleaned);
    setPage(1);
    setFiltersOpen(false);
  };

  const clearFilters = () => {
    setDraft(EMPTY_FILTERS);
    setFilterError(null);
    setApplied(EMPTY_FILTERS);
    setPage(1);
    setFiltersOpen(false);
  };

  const dateKeyboardType =
    Platform.OS === "ios" ? "numbers-and-punctuation" : "default";

  const renderEntryCard = (entry: AuditLogEntry) => (
    <Card>
      <View className="flex-row flex-wrap items-start justify-between gap-item">
        <Text
          numberOfLines={1}
          className="min-w-[160px] flex-1 font-mono text-[13px] leading-[18px] text-foreground"
        >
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
      typeof entry.metadata === "object" &&
      Object.keys(entry.metadata as Record<string, unknown>).length > 0 ? (
        <CodeBlock maxHeight={140}>{pretty(entry.metadata)}</CodeBlock>
      ) : null}
    </Card>
  );

  const paginationBar =
    totalPages > 1 ? (
      <View className="flex-row items-center justify-between gap-item">
        <Btn
          small
          variant="secondary"
          label={t("Previous")}
          disabled={page <= 1 || query.isFetching}
          onPress={() => setPage((p) => Math.max(1, p - 1))}
        />
        <Body muted>
          {t("Page")} {page} / {totalPages}
        </Body>
        <Btn
          small
          variant="secondary"
          label={t("Next")}
          disabled={page >= totalPages || query.isFetching}
          onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
        />
      </View>
    ) : null;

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
            label: activeFilters
              ? `${t("Filters")} (${activeFilters})`
              : t("Filters"),
            onPress: openFilters,
          },
        ]}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        list={
          isWide
            ? undefined
            : {
                data: items,
                keyExtractor: (entry) => entry.id,
                renderItem: renderEntryCard,
                empty: query.isLoading ? (
                  <SkeletonRows />
                ) : query.error ? undefined : (
                  <EmptyState
                    icon={icons.history}
                    title={
                      activeFilters
                        ? t("No matching audit entries")
                        : t("No audit entries")
                    }
                    hint={
                      activeFilters
                        ? t("Try adjusting or clearing your active filters.")
                        : t("Changes will appear here as your team works.")
                    }
                    action={
                      activeFilters ? (
                        <Btn
                          variant="secondary"
                          label={t("Clear filters")}
                          onPress={clearFilters}
                        />
                      ) : undefined
                    }
                  />
                ),
                footer: paginationBar ?? undefined,
              }
        }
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
        {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
        {isWide ? (
          query.isLoading ? (
            <SkeletonRows />
          ) : query.error ? null : items.length === 0 ? (
            <EmptyState
              icon={icons.history}
              title={
                activeFilters
                  ? t("No matching audit entries")
                  : t("No audit entries")
              }
              hint={
                activeFilters
                  ? t("Try adjusting or clearing your active filters.")
                  : t("Changes will appear here as your team works.")
              }
              action={
                activeFilters ? (
                  <Btn
                    variant="secondary"
                    label={t("Clear filters")}
                    onPress={clearFilters}
                  />
                ) : undefined
              }
            />
          ) : (
            <View className="gap-item">
              <View className="flex-row flex-wrap gap-item">
                {items.map((entry) => (
                  <View
                    key={entry.id}
                    className="min-w-[360px] flex-1 basis-[48%]"
                  >
                    {renderEntryCard(entry)}
                  </View>
                ))}
              </View>
              {paginationBar}
            </View>
          )
        ) : null}
      </Screen>

      <Sheet
        visible={filtersOpen}
        title={t("Filters")}
        onClose={() => setFiltersOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row items-center justify-end",
            )}
          >
            <Btn variant="ghost" label={t("Clear")} onPress={clearFilters} />
            <Btn label={t("Apply filters")} onPress={applyFilters} />
          </View>
        }
      >
        {filterError ? <Banner tone="error">{filterError}</Banner> : null}
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("Action")}
              value={draft.action}
              onChangeText={updateDraft("action")}
              mono
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("Entity")}
              value={draft.entity}
              onChangeText={updateDraft("entity")}
              mono
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("Entity ID")}
              value={draft.entityId}
              onChangeText={updateDraft("entityId")}
              mono
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("Actor ID")}
              value={draft.actorId}
              onChangeText={updateDraft("actorId")}
              mono
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("From")}
              value={draft.from}
              onChangeText={updateDraft("from")}
              placeholder="YYYY-MM-DD"
              keyboardType={dateKeyboardType}
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("To")}
              value={draft.to}
              onChangeText={updateDraft("to")}
              placeholder="YYYY-MM-DD"
              keyboardType={dateKeyboardType}
              editable
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}
