// Measures: browse, edit, approve and import the measures of any semantic model.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { MeasureCard, MeasureSheet } from "@/features/measures";
import {
    Banner,
    Body,
    Btn,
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

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const items = measures.data ?? [];
    return needle
      ? items.filter(
          (item) =>
            item.name.toLowerCase().includes(needle) ||
            item.expression.toLowerCase().includes(needle),
        )
      : items;
  }, [measures.data, search]);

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
          data: filtered,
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
          returnKeyType="search"
        />
        {measures.data ? (
          <Body muted>
            {measures.data.filter((item) => item.approved).length} /{" "}
            {measures.data.length} {t("Approved").toLowerCase()}
          </Body>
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
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
