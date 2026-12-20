// Report: generate a Fabric report or dashboard layout from a prompt and a TMDL definition.
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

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

const bindingText = (items: Binding[]) =>
  items.map((item) => `${item.table}[${item.field}]`).join(", ");

export default function ReportScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { orgId } = useOrg();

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
    enabled: !!orgId,
  });

  const generate = useMutation({
    mutationFn: () => {
      if (!prompt.trim())
        throw new Error(
          t("Enter a prompt describing the dashboard or report."),
        );
      const normalizedFileName = fileName.trim() || "model.tmdl";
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
    },
  });

  const selectDoc = (id: string) => {
    setSelectedDocId(id);
    const doc = (docs.data ?? []).find((item) => item.id === id);
    if (!doc) {
      setFileName("tables/FactOrders.tmdl");
      setTmdlContent(REPORT_SAMPLE_TMDL);
      return;
    }
    setFileName(doc.name.endsWith(".tmdl") ? doc.name : `${doc.name}.tmdl`);
    setTmdlContent(doc.enrichedContent || doc.rawContent || "");
  };

  const upload = async () => {
    try {
      const file = await pickTextFile();
      if (!file) return;
      setSelectedDocId("");
      setFileName(file.name);
      setTmdlContent(file.text);
    } catch {
      toast.show({ message: t("That file could not be opened.") });
    }
  };

  const layout = generate.data;
  const page =
    layout?.pages[Math.min(pageIndex, (layout?.pages.length ?? 1) - 1)];
  const docOptions = [
    { value: "", label: t("— Sample / Custom —") },
    ...(docs.data ?? []).map((doc) => ({
      value: doc.id,
      label: `${doc.name} (${doc.enrichedContent ? t("Enriched") : t("RAW")})`,
    })),
  ];

  const exportJson = async () => {
    if (!layout) return;
    try {
      await saveAndShare(
        `${(layout.reportName || "report").replace(/\s+/g, "-").toLowerCase()}-layout.json`,
        pretty(layout),
        "application/json",
      );
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  };

  return (
    <Screen
      title={t("Report")}
      description={t("AI Fabric Report & Dashboard Layout Generator")}
      refreshing={docs.isRefetching}
      onRefresh={() => void docs.refetch()}
    >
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
            { value: "dashboard", label: t("Dashboard") },
            { value: "report", label: t("Report") },
          ]}
          value={artifactType}
          onChange={setArtifactType}
        />
        <Field
          label={t("Report / Dashboard Name")}
          value={reportName}
          onChangeText={setReportName}
          placeholder={t("Auto-derived if blank")}
          autoCapitalize="words"
        />
        <Field
          label={t("Semantic Model ID (Optional)")}
          value={semanticModelId}
          onChangeText={setSemanticModelId}
          placeholder="model-id"
          autoCorrect={false}
          mono
        />
      </Card>

      <Card>
        <SectionTitle>{t("TMDL Definition Source")}</SectionTitle>
        <SelectField
          label={t("Stored TMDL Document")}
          options={docOptions}
          value={selectedDocId}
          onChange={selectDoc}
          placeholder={t("— Sample / Custom —")}
        />
        <Field
          label={t("TMDL file name")}
          value={fileName}
          onChangeText={setFileName}
          autoCorrect={false}
          mono
        />
        <Field
          label="TMDL"
          value={tmdlContent}
          onChangeText={setTmdlContent}
          area
          mono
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
        <Toggle
          label={t("Use AI layout planner (with heuristic fallback)")}
          value={useAi}
          onChange={setUseAi}
        />
        <Toggle
          label={t("Generate Fabric bookmarks")}
          value={includeBookmarks}
          onChange={setIncludeBookmarks}
        />
      </Card>

      {generate.error ? (
        <Banner tone="error">
          {errorMessage(generate.error, "Failed to generate report layout.")}
        </Banner>
      ) : null}
      <Btn
        label={t("Generate Fabric Layout")}
        icon={icons.sparkles}
        loading={generate.isPending}
        onPress={() => generate.mutate()}
      />

      {layout ? (
        <>
          <Card>
            <View className="flex-row items-start gap-item">
              <View className="flex-1">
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
                onPress={() => setShowJson(!showJson)}
              />
              <Btn
                small
                variant="secondary"
                label={t("Export JSON")}
                icon={icons.share}
                onPress={() => void exportJson()}
              />
            </View>
          </Card>

          <View className="flex-row flex-wrap gap-item">
            <StatTile
              label={t("Pages Generated")}
              value={layout.pages.length}
            />
            <StatTile
              label={t("Tables Parsed")}
              value={layout.extractedMetadata.tables.length}
            />
            <StatTile
              label={t("Measures Parsed")}
              value={layout.extractedMetadata.measures.length}
            />
            <StatTile label={t("Bookmarks")} value={layout.bookmarks.length} />
          </View>

          {showJson ? (
            <CodeBlock maxHeight={480}>{pretty(layout)}</CodeBlock>
          ) : (
            <>
              {layout.pages.length > 1 ? (
                <Chips
                  label={t("Pages")}
                  options={layout.pages.map((item, index) => ({
                    value: String(index),
                    label: item.displayName || item.name,
                  }))}
                  value={String(pageIndex)}
                  onChange={(value) => setPageIndex(Number(value))}
                />
              ) : null}
              {page ? (
                <Card>
                  <SectionTitle
                    detail={`${page.width} × ${page.height} · ${page.visualContainers.length} ${t("Visuals").toLowerCase()}`}
                  >
                    {page.displayName || page.name}
                  </SectionTitle>
                  {page.visualContainers.map((container) => (
                    <View
                      key={container.name}
                      className="gap-inline rounded-control border-hairline border-border p-[12px]"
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
                      {container.visual.queryBindings.measures.length > 0 ? (
                        <KeyValue
                          label={t("Measures")}
                          value={bindingText(
                            container.visual.queryBindings.measures,
                          )}
                          mono
                        />
                      ) : null}
                      {container.visual.queryBindings.categories.length > 0 ? (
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
                </Card>
              ) : null}
              {layout.bookmarks.length > 0 ? (
                <Card>
                  <SectionTitle>{t("Fabric Bookmarks")}</SectionTitle>
                  {layout.bookmarks.map((bookmark) => (
                    <KeyValue
                      key={bookmark.name}
                      label={bookmark.displayName || bookmark.name}
                      value={bookmark.explorationState?.activeSection ?? "—"}
                      mono
                    />
                  ))}
                </Card>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
