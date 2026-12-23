// Dashboard: semantic model maturity KPIs, per-document completeness and Power BI project export.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import {
  Badge,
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
  ProgressBar,
  Screen,
  SectionTitle,
  SelectField,
  Sheet,
  SkeletonRows,
  StatTile,
  StatusBadge,
} from "@/features/ui";
import { api, qk } from "@/lib/api";
import { saveAndShare } from "@/lib/files";
import { errorMessage, http, httpBytes, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

const DEFAULT_PAGES = [
  "Semantic Model",
  "Prompts & TMDL",
  "Impact & Effectiveness",
  "Accuracy Drill-Down",
];
type StatusFilter = "all" | "RAW" | "ENRICHED";
type KindFilter = "all" | "table" | "measure" | "column";

interface ObjectMetric {
  documentId: string;
  documentName: string;
  tableName: string;
  kind: "table" | "measure" | "column";
  name: string;
  hasDescription: boolean;
  hasSynonyms: boolean;
  hasEnrichmentStatus: boolean;
  completenessScore: number;
}

interface DashboardSummary {
  generatedAtUtc: string;
  counts: {
    documents: number;
    enrichedDocuments: number;
    rawDocuments: number;
    glossaryTerms: number;
    totalObjects: number;
    tables: number;
    measures: number;
    columns: number;
    objectsWithDescription: number;
    objectsWithSynonyms: number;
  };
  kpis: {
    completenessPct: number;
    manualReviewPct: number;
    readinessPct: number;
    mcpReadyPct: number;
    maturityStage: string;
  };
  byDocument: {
    id: string;
    name: string;
    tableName: string | null;
    status: string;
    objectCount: number;
    avgCompletenessPct: number;
    updatedAt: string;
  }[];
  objects?: ObjectMetric[];
}

const pct = (value: number | undefined) => `${Math.round(value ?? 0)}%`;
const parseWeight = (value: string) => {
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : null;
};

export default function DashboardScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { orgId } = useOrg();
  const base = `${orgPath(orgId)}/dashboard`;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [semanticModelId, setSemanticModelId] = useState("");
  const [weights, setWeights] = useState({
    completeness: "0.35",
    manualReview: "0.35",
    readiness: "0.3",
  });
  const [applied, setApplied] = useState({
    completeness: 0.35,
    manualReview: 0.35,
    readiness: 0.3,
  });
  const [kind, setKind] = useState<KindFilter>("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [reportTitle, setReportTitle] = useState("Semantic Model Monitor");
  const [selectedPages, setSelectedPages] = useState<string[]>(DEFAULT_PAGES);
  const [customPage, setCustomPage] = useState("");
  const [objectLimit, setObjectLimit] = useState(20);

  useEffect(() => {
    setSemanticModelId("");
    setKind("all");
    setObjectLimit(20);
  }, [orgId]);

  const models = useQuery({
    queryKey: qk.models(orgId, 1),
    queryFn: () => api.models(orgId, 1, 100),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    retry: 1,
  });

  const appliedKey = useMemo(() => JSON.stringify(applied), [applied]);

  const summary = useQuery({
    queryKey: qk.feature(
      orgId,
      "dashboard",
      statusFilter,
      semanticModelId,
      appliedKey,
    ),
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("status", statusFilter);
      params.set("includeObjects", "true");
      params.set("completenessWeight", String(applied.completeness));
      params.set("manualReviewWeight", String(applied.manualReview));
      params.set("readinessWeight", String(applied.readiness));
      if (semanticModelId) {
        params.set("semanticModelId", semanticModelId);
      }
      return http<DashboardSummary>(
        "GET",
        `${base}/summary?${params.toString()}`,
      );
    },
    enabled: Boolean(orgId),
    staleTime: 15_000,
    retry: 1,
  });

  const exportBody = (format: "json" | "zip") => ({
    format,
    title: reportTitle.trim() || t("Semantic Model Monitor"),
    pages: selectedPages.length ? selectedPages : DEFAULT_PAGES,
    ...(semanticModelId ? { semanticModelId } : {}),
    completenessWeight: applied.completeness,
    manualReviewWeight: applied.manualReview,
    readinessWeight: applied.readiness,
  });

  const exportPbip = useMutation({
    mutationFn: async (format: "json" | "zip") => {
      const slug = (reportTitle.trim() || "semantic-model-monitor")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      const safeName = slug || "semantic-model-monitor";

      if (format === "zip") {
        const bytes = await httpBytes(
          "POST",
          `${base}/export-pbip`,
          exportBody("zip"),
        );
        await saveAndShare(`${safeName}.pbip.zip`, bytes, "application/zip");
      } else {
        const bundle = await http<unknown>(
          "POST",
          `${base}/export-pbip`,
          exportBody("json"),
        );
        await saveAndShare(
          `${safeName}.pbip.json`,
          JSON.stringify(bundle, null, 2),
          "application/json",
        );
      }
    },
    onSuccess: () => {
      toast.show({ message: t("Power BI project exported.") });
      setExportOpen(false);
    },
    onError: (err) => {
      toast.show({
        message: errorMessage(err, t("Unable to export Power BI project.")),
      });
    },
  });

  const data = summary.data;
  const objects = useMemo(
    () =>
      (data?.objects ?? []).filter(
        (item) => kind === "all" || item.kind === kind,
      ),
    [data?.objects, kind],
  );

  const parsed = {
    completeness: parseWeight(weights.completeness),
    manualReview: parseWeight(weights.manualReview),
    readiness: parseWeight(weights.readiness),
  };
  const weightsValid =
    parsed.completeness !== null &&
    parsed.manualReview !== null &&
    parsed.readiness !== null;

  const modelOptions = useMemo(
    () => [
      { value: "", label: t("All models") },
      ...(models.data?.items ?? []).map((model) => ({
        value: model.id,
        label: model.name,
      })),
    ],
    [models.data?.items, t],
  );

  const byDocument = Array.isArray(data?.byDocument) ? data.byDocument : [];

  return (
    <>
      <Screen<ObjectMetric>
        title={t("Dashboard")}
        description={t("Semantic model maturity and MCP readiness.")}
        actions={[
          {
            icon: { ios: "slider.horizontal.3", android: "tune" },
            label: t("Filters"),
            onPress: () => setSettingsOpen(true),
          },
          {
            icon: icons.share,
            label: t("Export PBIP"),
            onPress: () => setExportOpen(true),
          },
        ]}
        refreshing={summary.isRefetching}
        onRefresh={() => void summary.refetch()}
        list={{
          data: objects.slice(0, objectLimit),
          keyExtractor: (item, index) =>
            `${item.documentId}-${item.kind}-${item.name}-${index}`,
          renderItem: (item) => (
            <Card>
              <View className="flex-row items-start gap-item">
                <View className="flex-1">
                  <Text className="font-body-semibold text-[15px] leading-[20px] text-foreground">
                    {item.name}
                  </Text>
                  <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
                    {item.kind} · {item.tableName} · {item.documentName}
                  </Text>
                </View>
                <Text className="font-display text-[17px] leading-[22px] text-foreground">
                  {pct(item.completenessScore)}
                </Text>
              </View>
              <ProgressBar value={item.completenessScore} tone="success" />
              <View className="flex-row flex-wrap gap-stack">
                <Badge
                  label={t("Description")}
                  tone={item.hasDescription ? "success" : "neutral"}
                />
                <Badge
                  label={t("Synonyms")}
                  tone={item.hasSynonyms ? "success" : "neutral"}
                />
                <Badge
                  label={t("Enrichment status")}
                  tone={item.hasEnrichmentStatus ? "success" : "neutral"}
                />
              </View>
            </Card>
          ),
          empty: summary.isLoading ? (
            <SkeletonRows />
          ) : data ? (
            <EmptyState
              icon={icons.dashboard}
              title={t("No objects found")}
              hint={t(
                "Upload and enrich TMDL documents to see their completeness here.",
              )}
            />
          ) : undefined,
          footer:
            objects.length > objectLimit ? (
              <Btn
                variant="secondary"
                label={t("Show more")}
                onPress={() => setObjectLimit((n) => n + 20)}
              />
            ) : undefined,
        }}
      >
        {summary.error ? (
          <ErrorBox
            message={errorMessage(
              summary.error,
              t("An unexpected error occurred while loading dashboard data."),
            )}
            retryLabel={t("Retry")}
            onRetry={() => void summary.refetch()}
          />
        ) : null}
        {data ? (
          <>
            <Card>
              <View className="flex-row items-center justify-between gap-item">
                <SectionTitle
                  detail={`${t("Generated")} ${formatDate(data.generatedAtUtc, i18n.language)}`}
                >
                  {t("Maturity stage")}
                </SectionTitle>
                <Badge label={t(data.kpis.maturityStage)} tone="warning" />
              </View>
              {(
                [
                  ["Completeness", data.kpis.completenessPct],
                  ["Manual review", data.kpis.manualReviewPct],
                  ["Readiness", data.kpis.readinessPct],
                  ["MCP ready", data.kpis.mcpReadyPct],
                ] as const
              ).map(([label, value]) => (
                <View key={label} className="gap-inline">
                  <KeyValue label={t(label)} value={pct(value)} />
                  <ProgressBar value={value} />
                </View>
              ))}
            </Card>
            <View className="flex-row flex-wrap gap-item">
              <StatTile
                label={t("Documents")}
                value={data.counts.documents}
                hint={`${data.counts.enrichedDocuments} ${t("Enriched").toLowerCase()} · ${data.counts.rawDocuments} ${t("Raw").toLowerCase()}`}
              />
              <StatTile
                label={t("Glossary terms")}
                value={data.counts.glossaryTerms}
              />
              <StatTile
                label={t("Objects")}
                value={data.counts.totalObjects}
                hint={`${data.counts.tables} ${t("tables")} · ${data.counts.measures} ${t("measures")} · ${data.counts.columns} ${t("columns")}`}
              />
              <StatTile
                label={t("With description")}
                value={data.counts.objectsWithDescription}
                hint={`${data.counts.objectsWithSynonyms} ${t("with synonyms")}`}
              />
            </View>
            <Card>
              <SectionTitle>{t("By document")}</SectionTitle>
              {byDocument.length === 0 ? (
                <Body muted>{t("No documents yet.")}</Body>
              ) : null}
              {byDocument.map((doc) => (
                <View key={doc.id} className="gap-inline">
                  <View className="flex-row items-center gap-item">
                    <Text className="flex-1 font-body-medium text-[14px] leading-[20px] text-foreground">
                      {doc.name}
                    </Text>
                    <StatusBadge status={doc.status} />
                  </View>
                  <ProgressBar value={doc.avgCompletenessPct} tone="success" />
                  <Text className="font-body text-[12px] leading-[16px] text-muted-foreground">
                    {doc.objectCount} {t("objects")} ·{" "}
                    {pct(doc.avgCompletenessPct)}
                  </Text>
                </View>
              ))}
            </Card>
            <Chips
              label={t("Objects")}
              options={[
                { value: "all", label: t("All") },
                { value: "table", label: t("Tables") },
                { value: "measure", label: t("Measures") },
                { value: "column", label: t("Columns") },
              ]}
              value={kind}
              onChange={(value) => {
                setKind(value as KindFilter);
                setObjectLimit(20);
              }}
            />
          </>
        ) : null}
      </Screen>

      <Sheet
        visible={settingsOpen}
        title={t("Filters")}
        onClose={() => setSettingsOpen(false)}
        footer={
          <Btn
            label={t("Apply filters")}
            disabled={!weightsValid}
            onPress={() => {
              setApplied({
                completeness: parsed.completeness ?? 0.35,
                manualReview: parsed.manualReview ?? 0.35,
                readiness: parsed.readiness ?? 0.3,
              });
              setObjectLimit(20);
              setSettingsOpen(false);
            }}
          />
        }
      >
        <Chips
          label={t("Document status")}
          options={[
            { value: "all", label: t("All") },
            { value: "ENRICHED", label: t("Enriched") },
            { value: "RAW", label: t("Raw") },
          ]}
          value={statusFilter}
          onChange={(value) => setStatusFilter(value as StatusFilter)}
        />
        <SelectField
          label={t("Semantic model")}
          options={modelOptions}
          value={semanticModelId}
          onChange={setSemanticModelId}
          placeholder={t("All models")}
        />
        <Field
          label={t("Completeness weight")}
          value={weights.completeness}
          onChangeText={(value) =>
            setWeights((prev) => ({ ...prev, completeness: value }))
          }
          keyboardType="decimal-pad"
        />
        <Field
          label={t("Manual review weight")}
          value={weights.manualReview}
          onChangeText={(value) =>
            setWeights((prev) => ({ ...prev, manualReview: value }))
          }
          keyboardType="decimal-pad"
        />
        <Field
          label={t("Readiness weight")}
          value={weights.readiness}
          onChangeText={(value) =>
            setWeights((prev) => ({ ...prev, readiness: value }))
          }
          keyboardType="decimal-pad"
        />
        {!weightsValid ? (
          <Banner tone="error">
            {t("Each weight must be a number between 0 and 1.")}
          </Banner>
        ) : null}
      </Sheet>

      <Sheet
        visible={exportOpen}
        title={t("Export PBIP")}
        onClose={() => setExportOpen(false)}
        footer={
          <>
            <Btn
              label={t("Export ZIP")}
              icon={icons.share}
              loading={exportPbip.isPending && exportPbip.variables === "zip"}
              onPress={() => exportPbip.mutate("zip")}
            />
            <Btn
              variant="secondary"
              label={t("Export JSON")}
              loading={exportPbip.isPending && exportPbip.variables === "json"}
              onPress={() => exportPbip.mutate("json")}
            />
          </>
        }
      >
        {exportPbip.error ? (
          <Banner tone="error">{errorMessage(exportPbip.error)}</Banner>
        ) : null}
        <Field
          label={t("Report title")}
          value={reportTitle}
          onChangeText={setReportTitle}
          autoCapitalize="words"
        />
        <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
          {t("Pages")}
        </Text>
        <View className="flex-row flex-wrap gap-stack">
          {[...new Set([...DEFAULT_PAGES, ...selectedPages])].map((page) => {
            const selected = selectedPages.includes(page);
            return (
              <Btn
                key={page}
                small
                variant={selected ? "primary" : "secondary"}
                label={t(page)}
                onPress={() =>
                  setSelectedPages((current) =>
                    selected
                      ? current.filter((value) => value !== page)
                      : [...current, page],
                  )
                }
              />
            );
          })}
        </View>
        <Field
          label={t("Custom page")}
          value={customPage}
          onChangeText={setCustomPage}
          autoCapitalize="words"
        />
        <Btn
          variant="secondary"
          label={t("Add page")}
          icon={icons.plus}
          disabled={
            !customPage.trim() || selectedPages.includes(customPage.trim())
          }
          onPress={() => {
            setSelectedPages((current) => [...current, customPage.trim()]);
            setCustomPage("");
          }}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
