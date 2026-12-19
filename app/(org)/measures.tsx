// Measures: browse, edit, approve and import the measures of any semantic model.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { MeasureCard, MeasureSheet } from "@/features/measures";
import {
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  EmptyState,
  ErrorBox,
  Field,
  icons,
  Screen,
  SelectField,
  Sheet,
  SkeletonRows,
} from "@/features/ui";
import { api, qk, type Measure } from "@/lib/api";
import { pickTextFile } from "@/lib/files";
import { errorMessage } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_PRESETS = [10, 20, 50, 100] as const;
const LIMITS = {
  minPageSize: 1,
  maxPageSize: 500,
} as const;

function sanitizePageSize(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_PAGE_SIZE;
  const integer = Math.floor(numeric);
  if (integer < LIMITS.minPageSize) return LIMITS.minPageSize;
  if (integer > LIMITS.maxPageSize) return LIMITS.maxPageSize;
  return integer;
}

function getPageNumbers(
  currentPage: number,
  totalPages: number,
): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) pages.push("ellipsis");
  for (let page = start; page <= end; page += 1) pages.push(page);
  if (end < totalPages - 1) pages.push("ellipsis");

  pages.push(totalPages);
  return pages;
}

export default function MeasuresScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canEdit, canAdmin } = useOrg();

  const [modelId, setModelId] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Measure | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [tmdlContent, setTmdlContent] = useState("");
  const [targetTable, setTargetTable] = useState("");
  const [overwriteExisting, setOverwriteExisting] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [pageSizeInput, setPageSizeInput] = useState<string>(
    String(DEFAULT_PAGE_SIZE),
  );

  const models = useQuery({
    queryKey: qk.models(orgId, 1),
    queryFn: () => api.models(orgId, 1, 100),
    enabled: !!orgId,
  });

  const options = useMemo(
    () =>
      (models.data?.items ?? []).map((model) => ({
        value: model.id,
        label: model.name,
      })),
    [models.data],
  );

  useEffect(() => {
    if (!modelId && options[0]) setModelId(options[0].value);
  }, [modelId, options]);

  const measures = useQuery({
    queryKey: qk.measures(orgId, modelId),
    queryFn: () => api.measures(orgId, modelId),
    enabled: !!orgId && !!modelId,
  });

  useEffect(() => {
    setPage(1);
  }, [modelId, search]);

  const applyPageSize = useCallback((nextValue: number) => {
    const sanitized = sanitizePageSize(nextValue);
    setPageSize(sanitized);
    setPageSizeInput(String(sanitized));
    setPage(1);
  }, []);

  const handlePageSizeInputChange = (raw: string) => {
    setPageSizeInput(raw);
    if (raw.trim() === "") return;

    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= LIMITS.minPageSize) {
      const clamped = Math.min(LIMITS.maxPageSize, Math.floor(parsed));
      setPageSize(clamped);
      setPage(1);
    }
  };

  const handlePageSizeInputBlur = () => {
    const trimmed = pageSizeInput.trim();
    if (!trimmed) {
      setPageSizeInput(String(pageSize));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < LIMITS.minPageSize) {
      applyPageSize(DEFAULT_PAGE_SIZE);
      return;
    }
    applyPageSize(parsed);
  };

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const items = measures.data ?? [];
    return needle
      ? items.filter(
          (item) =>
            item.name.toLowerCase().includes(needle) ||
            item.expression.toLowerCase().includes(needle) ||
            (item.description ?? "").toLowerCase().includes(needle) ||
            (item.businessDefinition ?? "").toLowerCase().includes(needle) ||
            (item.synonyms ?? []).some((s) => s.toLowerCase().includes(needle)),
        )
      : items;
  }, [measures.data, search]);

  const effectivePageSize = sanitizePageSize(pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / effectivePageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedMeasures = useMemo(() => {
    const startIndex = (currentPage - 1) * effectivePageSize;
    return filtered.slice(startIndex, startIndex + effectivePageSize);
  }, [filtered, currentPage, effectivePageSize]);

  const rangeStart =
    filtered.length === 0 ? 0 : (currentPage - 1) * effectivePageSize + 1;
  const rangeEnd = Math.min(filtered.length, currentPage * effectivePageSize);

  const importTmdl = useMutation({
    mutationFn: () =>
      api.importMeasuresFromTmdl(orgId, modelId, {
        tmdlContent: tmdlContent.trim(),
        targetTable: targetTable.trim(),
        overwriteExisting,
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: qk.measures(orgId, modelId),
      });
      toast.show({
        message: t(
          "Imported {{created}} new, {{updated}} updated, {{skipped}} skipped.",
          {
            created: result.createdCount,
            updated: result.updatedCount,
            skipped: result.skippedCount,
          },
        ),
      });
      setImportOpen(false);
      setTmdlContent("");
    },
  });

  const chooseFile = async () => {
    try {
      const file = await pickTextFile();
      if (file) setTmdlContent(file.text);
    } catch {
      toast.show({ message: t("That file could not be read.") });
    }
  };

  const startCreate = () => {
    setEditing(null);
    setSheetOpen(true);
  };

  const actions =
    canEdit && modelId
      ? [
          {
            icon: icons.upload,
            label: t("Import TMDL"),
            onPress: () => setImportOpen(true),
          },
          { icon: icons.plus, label: t("Add measure"), onPress: startCreate },
        ]
      : [];

  return (
    <>
      <Screen<Measure>
        title={t("Measures")}
        description={t(
          "Add DAX or SQL measures with a business definition and synonyms.",
        )}
        actions={actions}
        refreshing={measures.isRefetching}
        onRefresh={() => void measures.refetch()}
        list={{
          data: paginatedMeasures,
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
            models.isLoading || measures.isLoading ? (
              <SkeletonRows />
            ) : measures.error || models.error ? undefined : !modelId ? (
              <EmptyState
                icon={icons.database}
                title={t("No semantic models")}
                hint={t("Add a model, then define and approve its measures.")}
              />
            ) : (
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
                      onPress={startCreate}
                    />
                  ) : undefined
                }
              />
            ),
        }}
      >
        {models.error ? (
          <ErrorBox
            message={errorMessage(models.error)}
            retryLabel={t("Retry")}
            onRetry={() => void models.refetch()}
          />
        ) : null}

        {measures.error ? (
          <ErrorBox
            message={errorMessage(measures.error)}
            retryLabel={t("Retry")}
            onRetry={() => void measures.refetch()}
          />
        ) : null}

        <SelectField
          label={t("Semantic model")}
          options={options}
          value={modelId}
          onChange={setModelId}
          placeholder={t("Select a model")}
        />

        <Field
          label={t("Search")}
          value={search}
          onChangeText={setSearch}
          placeholder={t(
            "Search measures, DAX expressions, definitions, or synonyms...",
          )}
          returnKeyType="search"
        />

        {measures.data ? (
          <Body muted>
            {measures.data.filter((item) => item.approved).length} /{" "}
            {measures.data.length} {t("Approved").toLowerCase()}
          </Body>
        ) : null}

        {!measures.isLoading && !measures.error && (measures.data?.length ?? 0) > 0 ? (
          <Card>
            <Body muted>
              {filtered.length === 0
                ? t("0 of {{total}} {{label}}", {
                    total: measures.data?.length ?? 0,
                    label:
                      (measures.data?.length ?? 0) === 1
                        ? t("measure")
                        : t("measures"),
                  })
                : t("{{start}}–{{end}} of {{filtered}} ({{total}} total)", {
                    start: rangeStart,
                    end: rangeEnd,
                    filtered: filtered.length,
                    total: measures.data?.length ?? 0,
                  })}
            </Body>

            <Field
              label={t("Measures per page")}
              value={pageSizeInput}
              onChangeText={handlePageSizeInputChange}
              onBlur={handlePageSizeInputBlur}
              keyboardType="numeric"
              mono
            />

            <Chips
              label={t("Quick page sizes")}
              options={PAGE_SIZE_PRESETS.map((preset) => ({
                value: String(preset),
                label: String(preset),
              }))}
              value={String(effectivePageSize)}
              onChange={(value) => applyPageSize(Number(value))}
            />

            <Body muted>
              {t("Page {{current}} of {{total}} ({{size}} per page · {{count}} {{label}})", {
                current: currentPage,
                total: totalPages,
                size: effectivePageSize,
                count: filtered.length,
                label:
                  filtered.length === 1
                    ? t("matching measure")
                    : t("matching measures"),
              })}
            </Body>

            <View className="flex-row flex-wrap items-center gap-stack">
              <Btn
                small
                variant="secondary"
                label={t("First")}
                disabled={currentPage <= 1}
                onPress={() => setPage(1)}
              />
              <Btn
                small
                variant="secondary"
                label={t("Previous")}
                disabled={currentPage <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
              />
              {getPageNumbers(currentPage, totalPages).map((entry, index) =>
                entry === "ellipsis" ? (
                  <Text
                    key={`ellipsis-${index}`}
                    className="px-1 text-[12px] text-muted-foreground"
                  >
                    …
                  </Text>
                ) : (
                  <Btn
                    key={entry}
                    small
                    variant={entry === currentPage ? "primary" : "ghost"}
                    label={String(entry)}
                    onPress={() => setPage(entry)}
                  />
                ),
              )}
              <Btn
                small
                variant="secondary"
                label={t("Next")}
                disabled={currentPage >= totalPages}
                onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
              />
              <Btn
                small
                variant="secondary"
                label={t("Last")}
                disabled={currentPage >= totalPages}
                onPress={() => setPage(totalPages)}
              />
            </View>
          </Card>
        ) : null}
      </Screen>

      <MeasureSheet
        visible={sheetOpen}
        measure={editing}
        orgId={orgId}
        modelId={modelId}
        onClose={() => setSheetOpen(false)}
      />

      <Sheet
        visible={importOpen}
        title={t("Import TMDL")}
        onClose={() => setImportOpen(false)}
        footer={
          <Btn
            label={t("Import")}
            loading={importTmdl.isPending}
            disabled={!tmdlContent.trim()}
            onPress={() => importTmdl.mutate()}
          />
        }
      >
        {importTmdl.error ? (
          <Banner tone="error">{errorMessage(importTmdl.error)}</Banner>
        ) : null}
        <Btn
          variant="secondary"
          label={t("Choose file")}
          icon={icons.upload}
          onPress={() => void chooseFile()}
        />
        <Field
          label={t("TMDL content")}
          value={tmdlContent}
          onChangeText={setTmdlContent}
          area
          mono
          autoCorrect={false}
        />
        <Field
          label={t("Target table")}
          value={targetTable}
          onChangeText={setTargetTable}
          mono
        />
        <Toggle
          label={t("Overwrite existing measures")}
          value={overwriteExisting}
          onChange={setOverwriteExisting}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
