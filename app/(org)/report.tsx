// Report: generate a Fabric report or dashboard layout from a prompt and a TMDL definition.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { REPORT_DEFAULT_PROMPT, REPORT_SAMPLE_TMDL } from "@/features/samples";
import {
  Badge,
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  CodeBlock,
  ErrorBox,
  Field,
  icons,
  KeyValue,
  pretty,
  Screen,
  SectionTitle,
  SelectField,
  StatTile,
} from "@/features/ui";
import { api, qk } from "@/lib/api";
import { pickTextFile, saveAndShare } from "@/lib/files";
import { errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type ArtifactType = "dashboard" | "report";

interface Binding {
  table: string;
  field: string;
  role: string;
}

interface VisualContainer {
  name: string;
  position: { x: number; y: number; z: number; width: number; height: number };
  visual: {
    visualType: string;
    title?: string;
    subtitle?: string;
    queryBindings: { measures: Binding[]; categories: Binding[] };
  };
  howCreated?: string;
}

interface GeneratedLayout {
  generatedAt: string;
  artifactType: ArtifactType;
  reportName: string;
  aiUsed: boolean;
  summary: string;
  extractedMetadata: {
    tables: string[];
    measures: { name: string; table: string }[];
    columns: { name: string; table: string }[];
  };
  pages: {
    name: string;
    displayName: string;
    width: number;
    height: number;
    visualContainers: VisualContainer[];
  }[];
  bookmarks: {
    name: string;
    displayName: string;
    explorationState: { activeSection: string };
  }[];
}

const MAX_TMDL_CHARS = 512_000;

const bindingText = (items: Binding[]) =>
  items.map((item) => `${item.table}[${item.field}]`).join(", ");

function sanitizeFileBaseName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "report";
}

function normalizeTmdlFileName(raw: string): string {
  const trimmed = raw.trim().replace(/^\/+/, "");
  if (!trimmed) return "model.tmdl";
  return trimmed.endsWith(".tmdl") ? trimmed : `${trimmed}.tmdl`;
}

export default function ReportScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { orgId } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [prompt, setPrompt] = useState(REPORT_DEFAULT_PROMPT);
  const [artifactType, setArtifactType] = useState<ArtifactType>("dashboard");
  const [reportName, setReportName] = useState("");
  const [semanticModelId, setSemanticModelId] = useState("");
  const [fileName, setFileName] = useState("tables/FactOrders.tmdl");
  const [tmdlContent, setTmdlContent] = useState(REPORT_SAMPLE_TMDL);
  const [useAi, setUseAi] = useState(true);
  const [includeBookmarks, setIncludeBookmarks] = useState(true);
  const [selectedDocId, setSelectedDocId] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [showJson, setShowJson] = useState(false);

  const docs = useQuery({
    queryKey: qk.tmdl(orgId),
    queryFn: () => api.tmdlDocuments(orgId),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    retry: 1,
  });

  useEffect(() => {
    setSelectedDocId("");
    setSemanticModelId("");
    setPageIndex(0);
    setShowJson(false);
  }, [orgId]);

  const generate = useMutation({
    mutationFn: () => {
      if (!orgId) {
        throw new Error(
          t("Select an organization before generating a layout."),
        );
      }
      if (!prompt.trim()) {
        throw new Error(
          t("Enter a prompt describing the dashboard or report."),
        );
      }
      if (tmdlContent.length > MAX_TMDL_CHARS) {
        throw new Error(t("TMDL content exceeds the maximum allowed size."));
      }
      const normalizedFileName = normalizeTmdlFileName(fileName);
      return http<GeneratedLayout>("POST", "/reports/generate", {
        prompt: prompt.trim(),
        artifactType,
        organizationId: orgId,
        ...(reportName.trim() ? { reportName: reportName.trim() } : {}),
        ...(semanticModelId.trim()
          ? { semanticModelId: semanticModelId.trim() }
          : {}),
        tmdlFiles: tmdlContent.trim()
          ? [{ fileName: normalizedFileName, content: tmdlContent }]
          : [],
        useAi,
        includeBookmarks,
      });
    },
    onSuccess: () => {
      setPageIndex(0);
      setShowJson(false);
      toast.show({ message: t("Fabric layout generated") });
    },
  });

  const docList = useMemo(
    () => (Array.isArray(docs.data) ? docs.data : []),
    [docs.data],
  );

  const selectDoc = (id: string) => {
    setSelectedDocId(id);
    const doc = docList.find((item) => item.id === id);
    if (!doc) {
      setFileName("tables/FactOrders.tmdl");
      setTmdlContent(REPORT_SAMPLE_TMDL);
      return;
    }
    setFileName(normalizeTmdlFileName(doc.name));
    setTmdlContent(doc.enrichedContent || doc.rawContent || "");
  };

  const upload = async () => {
    try {
      const file = await pickTextFile();
      if (!file) return;
      if (file.text.length > MAX_TMDL_CHARS) {
        toast.show({
          message: t("Selected TMDL file exceeds the maximum allowed size."),
        });
        return;
      }
      setSelectedDocId("");
      setFileName(normalizeTmdlFileName(file.name));
      setTmdlContent(file.text);
    } catch {
      toast.show({ message: t("That file could not be opened.") });
    }
  };

  const layout = generate.data;
  const pages = useMemo(
    () => (Array.isArray(layout?.pages) ? layout.pages : []),
    [layout?.pages],
  );
  const bookmarks = useMemo(
    () => (Array.isArray(layout?.bookmarks) ? layout.bookmarks : []),
    [layout?.bookmarks],
  );

  const safePageIndex =
    pages.length > 0 ? Math.min(Math.max(0, pageIndex), pages.length - 1) : 0;
  const page = pages[safePageIndex];

  const docOptions = useMemo(
    () => [
      { value: "", label: t("— Sample / Custom —") },
      ...docList.map((doc) => ({
        value: doc.id,
        label: `${doc.name} (${doc.enrichedContent ? t("Enriched") : t("RAW")})`,
      })),
    ],
    [docList, t],
  );

  const exportJson = async () => {
    if (!layout) return;
    try {
      const baseName = sanitizeFileBaseName(layout.reportName || "report");
      await saveAndShare(
        `${baseName}-layout.json`,
        pretty(layout),
        "application/json",
      );
    } catch (error) {
      toast.show({
        message: errorMessage(error, t("Failed to export JSON layout.")),
      });
    }
  };

  const extractedTables = Array.isArray(layout?.extractedMetadata?.tables)
    ? layout.extractedMetadata.tables
    : [];
  const extractedMeasures = Array.isArray(layout?.extractedMetadata?.measures)
    ? layout.extractedMetadata.measures
    : [];

  return (
    <Screen
      title={t("Report")}
      description={t("AI Fabric Report & Dashboard Layout Generator")}
      refreshing={docs.isRefetching}
      onRefresh={() => void docs.refetch()}
    >
      {docs.error ? (
        <ErrorBox
          message={errorMessage(
            docs.error,
            t("Failed to load TMDL documents."),
          )}
          retryLabel={t("Retry")}
          onRetry={() => void docs.refetch()}
        />
      ) : null}

      <View
        className={cn(
          "w-full gap-item",
          isWide ? "flex-row items-start" : "flex-col",
        )}
      >
        <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
          <Card>
            <Field
              label={t("Dashboard or Report Prompt")}
              value={prompt}
              onChangeText={setPrompt}
              area
              autoCapitalize="sentences"
            />
            <Chips
              label={t("Artifact Type")}
              options={[
                { value: "dashboard" as ArtifactType, label: t("Dashboard") },
                { value: "report" as ArtifactType, label: t("Report") },
              ]}
              value={artifactType}
              onChange={(next) => setArtifactType(next as ArtifactType)}
            />
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Report / Dashboard Name")}
                  value={reportName}
                  onChangeText={setReportName}
                  placeholder={t("Auto-derived if blank")}
                  autoCapitalize="words"
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Semantic Model ID (Optional)")}
                  value={semanticModelId}
                  onChangeText={setSemanticModelId}
                  placeholder="model-id"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
          </Card>
        </View>

        <View className={cn(isWide ? "min-w-0 flex-[1.2]" : "w-full")}>
          <Card>
            <SectionTitle>{t("TMDL Definition Source")}</SectionTitle>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <SelectField
                  label={t("Stored TMDL Document")}
                  options={docOptions}
                  value={selectedDocId}
                  onChange={selectDoc}
                  placeholder={t("— Sample / Custom —")}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("TMDL file name")}
                  value={fileName}
                  onChangeText={setFileName}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <Field
              label="TMDL"
              value={tmdlContent}
              onChangeText={setTmdlContent}
              area
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View className="flex-row flex-wrap gap-stack">
              <Btn
                small
                variant="secondary"
                label={t("Upload .tmdl")}
                icon={icons.upload}
                onPress={() => void upload()}
              />
              <Btn
                small
                variant="ghost"
                label={t("Refresh TMDL Docs")}
                icon={icons.refresh}
                loading={docs.isFetching}
                onPress={() => void docs.refetch()}
              />
            </View>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Toggle
                  label={t("Use AI layout planner (with heuristic fallback)")}
                  value={useAi}
                  onChange={setUseAi}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Toggle
                  label={t("Generate Fabric bookmarks")}
                  value={includeBookmarks}
                  onChange={setIncludeBookmarks}
                />
              </View>
            </View>
          </Card>
        </View>
      </View>

      {generate.error ? (
        <Banner tone="error">
          {errorMessage(generate.error, t("Failed to generate report layout."))}
        </Banner>
      ) : null}

      <View
        className={cn("gap-stack", isTabletOrWide && "flex-row justify-end")}
      >
        <Btn
          label={t("Generate Fabric Layout")}
          icon={icons.sparkles}
          loading={generate.isPending}
          disabled={!orgId || !prompt.trim() || generate.isPending}
          onPress={() => generate.mutate()}
        />
      </View>

      {layout ? (
        <>
          <Card>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide
                  ? "flex-row flex-wrap items-start justify-between"
                  : "flex-col",
              )}
            >
              <View className="flex-row min-w-0 flex-1 items-start gap-item">
                <View className="min-w-0 flex-1">
                  <SectionTitle detail={layout.summary}>
                    {layout.reportName}
                  </SectionTitle>
                </View>
                <Badge
                  label={layout.aiUsed ? t("AI Plan") : t("TMDL Heuristic")}
                  tone={layout.aiUsed ? "success" : "neutral"}
                />
              </View>
              <View className="flex-row flex-wrap gap-stack">
                <Btn
                  small
                  variant="secondary"
                  label={
                    showJson
                      ? t("Show Visual Inspector")
                      : t("Show JSON Definition")
                  }
                  onPress={() => setShowJson((prev) => !prev)}
                />
                <Btn
                  small
                  variant="secondary"
                  label={t("Export JSON")}
                  icon={icons.share}
                  onPress={() => void exportJson()}
                />
              </View>
            </View>
          </Card>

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
              <StatTile label={t("Pages Generated")} value={pages.length} />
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
                label={t("Tables Parsed")}
                value={extractedTables.length}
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
                label={t("Measures Parsed")}
                value={extractedMeasures.length}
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
              <StatTile label={t("Bookmarks")} value={bookmarks.length} />
            </View>
          </View>
          {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
          {showJson ? (
            <CodeBlock maxHeight={480}>{pretty(layout)}</CodeBlock>
          ) : (
            <>
              {pages.length > 1 ? (
                <Chips
                  label={t("Pages")}
                  options={pages.map((item, index) => ({
                    value: String(index),
                    label: item.displayName || item.name,
                  }))}
                  value={String(safePageIndex)}
                  onChange={(value) => setPageIndex(Number(value))}
                />
              ) : null}

              {page ? (
                <Card>
                  <SectionTitle
                    detail={`${page.width} × ${page.height} · ${
                      page.visualContainers?.length ?? 0
                    } ${t("Visuals").toLowerCase()}`}
                  >
                    {page.displayName || page.name}
                  </SectionTitle>
                  <View
                    className={cn(
                      "gap-inline",
                      isWide ? "flex-row flex-wrap" : "flex-col",
                    )}
                  >
                    {(page.visualContainers ?? []).map((container) => (
                      <View
                        key={container.name}
                        className={cn(
                          "gap-inline rounded-control border-hairline border-border p-[12px]",
                          isWide && "min-w-[340px] flex-1 basis-[48%]",
                        )}
                      >
                        <View className="flex-row items-start gap-item">
                          <Text className="flex-1 font-body-semibold text-[15px] leading-[20px] text-foreground">
                            {container.visual.title || container.name}
                          </Text>
                          <Badge
                            label={container.visual.visualType}
                            tone="info"
                          />
                        </View>
                        {container.visual.subtitle ? (
                          <Body muted>{container.visual.subtitle}</Body>
                        ) : null}
                        <KeyValue
                          label={t("Position")}
                          value={`${container.position.x}, ${container.position.y} · ${container.position.width} × ${container.position.height}`}
                          mono
                        />
                        {(container.visual.queryBindings?.measures?.length ??
                          0) > 0 ? (
                          <KeyValue
                            label={t("Measures")}
                            value={bindingText(
                              container.visual.queryBindings.measures,
                            )}
                            mono
                          />
                        ) : null}
                        {(container.visual.queryBindings?.categories?.length ??
                          0) > 0 ? (
                          <KeyValue
                            label={t("Categories")}
                            value={bindingText(
                              container.visual.queryBindings.categories,
                            )}
                            mono
                          />
                        ) : null}
                      </View>
                    ))}
                  </View>
                </Card>
              ) : null}

              {bookmarks.length > 0 ? (
                <Card>
                  <SectionTitle>{t("Fabric Bookmarks")}</SectionTitle>
                  <View
                    className={cn(
                      "gap-stack",
                      isWide ? "flex-row flex-wrap" : "flex-col",
                    )}
                  >
                    {bookmarks.map((bookmark) => (
                      <View
                        key={bookmark.name}
                        className={cn(
                          isWide && "min-w-[280px] flex-1 basis-[48%]",
                        )}
                      >
                        <KeyValue
                          label={bookmark.displayName || bookmark.name}
                          value={
                            bookmark.explorationState?.activeSection ?? "—"
                          }
                          mono
                        />
                      </View>
                    ))}
                  </View>
                </Card>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}
