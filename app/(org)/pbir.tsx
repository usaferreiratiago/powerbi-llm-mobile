// PBIR + TMDL Layout Converter: validate, convert, inspect cached layouts, and explore governance in Expo Go.
import { useMutation } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import {
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  EmptyState,
  Field,
  icons,
  KeyValue,
  Screen,
  StatusBadge,
} from "@/features/ui";
import { enc, errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type PbirSourceMode = "inline" | "filesystem";
type ActiveTab = "overview" | "pages" | "semantic" | "governance" | "json";

interface TmdlColumnSummary {
  name: string;
  dataType?: string;
  sourceColumn?: string;
  isHidden?: boolean;
  summarizeBy?: string;
  formatString?: string;
  displayFolder?: string;
  description?: string;
}

interface TmdlMeasureSummary {
  name: string;
  expression: string;
  formatString?: string;
  displayFolder?: string;
  description?: string;
  isHidden?: boolean;
}

interface TmdlTableSummary {
  name: string;
  isHidden?: boolean;
  description?: string;
  columns: TmdlColumnSummary[];
  measures: TmdlMeasureSummary[];
}

interface TmdlRelationshipSummary {
  name?: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  crossFilteringBehavior?: string;
  isActive: boolean;
}

interface SemanticModelSummary {
  modelName?: string;
  culture?: string;
  tables: TmdlTableSummary[];
  relationships: TmdlRelationshipSummary[];
  totalTables: number;
  totalColumns: number;
  totalMeasures: number;
  totalRelationships: number;
}

interface VisualBindingSummary {
  role: string;
  entity?: string;
  property?: string;
  fieldType: "column" | "measure" | "aggregation" | "literal" | "unknown";
  expression?: string;
  resolvedInModel: boolean;
}

interface LayoutVisualNode {
  id: string;
  name: string;
  visualType: string;
  position: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
  };
  bindings: VisualBindingSummary[];
  referencedTables: string[];
  referencedMeasures: string[];
  isHidden: boolean;
  altText?: string;
}

interface LayoutPageNode {
  id: string;
  name: string;
  displayName: string;
  ordinal: number;
  width: number;
  height: number;
  displayOption?: string;
  isHidden: boolean;
  visuals: LayoutVisualNode[];
}

interface LayoutBookmarkNode {
  id: string;
  name: string;
  displayName?: string;
  activePageName?: string;
}

interface LayoutDiagnostic {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
  pageName?: string;
  visualId?: string;
}

interface ReportLayoutJson {
  schemaVersion: "1.0.0";
  generatedAt: string;
  converter: {
    engine: string;
    pbirSchemas: {
      page: string;
      visualContainer: string;
      pagesMetadata: string;
      bookmark: string;
    };
  };
  report: {
    id: string;
    name: string;
    activePageName?: string;
    pageOrder: string[];
    themeName?: string;
    defaultCanvas: {
      width: number;
      height: number;
    };
  };
  pages: LayoutPageNode[];
  bookmarks: LayoutBookmarkNode[];
  semanticModel?: SemanticModelSummary;
  governanceIndex: {
    tableUsage: Record<
      string,
      { pageCount: number; visualCount: number; pages: string[] }
    >;
    measureUsage: Record<
      string,
      { pageCount: number; visualCount: number; pages: string[] }
    >;
    unreferencedMeasures: string[];
  };
  diagnostics?: LayoutDiagnostic[];
}

interface ValidationResponse {
  valid: boolean;
  mode: PbirSourceMode;
  pageCount: number;
  visualCount: number;
  tmdlFileCount: number;
  issues: LayoutDiagnostic[];
}

interface CachedLayoutResponse {
  available?: boolean;
  layout?: ReportLayoutJson;
  message?: string;
}

const DEFAULT_SAMPLE_INLINE_PAYLOAD = {
  definitionPbir: {
    version: "4.0",
    datasetReference: {
      byPath: {
        path: "../CommercialModel.SemanticModel",
      },
    },
  },
  reportJson: {
    width: 1280,
    height: 720,
    themeCollection: {
      customTheme: { name: "ExecutiveClean" },
    },
  },
  pagesMetadata: {
    activePageName: "OverviewPage",
    pageOrder: ["OverviewPage", "RegionalPage"],
  },
  pages: {
    OverviewPage: {
      pageJson: {
        name: "OverviewPage",
        displayName: "Executive Overview",
        ordinal: 0,
        width: 1280,
        height: 720,
      },
      visuals: {
        kpi_revenue: {
          name: "kpi_revenue",
          visualName: "Net Revenue KPI",
          position: { x: 24, y: 24, z: 0, width: 320, height: 150 },
          visual: {
            visualType: "card",
            query: {
              Values: [
                {
                  Measure: {
                    Expression: { SourceRef: { Entity: "Sales" } },
                    Property: "Net Revenue",
                  },
                },
              ],
            },
          },
        },
        chart_by_region: {
          name: "chart_by_region",
          visualName: "Revenue by Region",
          position: { x: 368, y: 24, z: 1, width: 880, height: 420 },
          visual: {
            visualType: "clusteredBarChart",
            query: {
              Category: {
                Column: {
                  Expression: { SourceRef: { Entity: "Geography" } },
                  Property: "Region",
                },
              },
              Values: [
                {
                  Measure: {
                    Expression: { SourceRef: { Entity: "Sales" } },
                    Property: "Net Revenue",
                  },
                },
              ],
            },
          },
        },
      },
    },
    RegionalPage: {
      pageJson: {
        name: "RegionalPage",
        displayName: "Regional Deep Dive",
        ordinal: 1,
        width: 1280,
        height: 720,
      },
      visuals: {},
    },
  },
  tmdlFiles: [
    {
      fileName: "tables/Sales.tmdl",
      content: [
        "table Sales",
        "\tcolumn NetRevenueValue",
        "\t\tdataType: double",
        "\t\tsourceColumn: net_revenue_value",
        "\tcolumn GeographyKey",
        "\t\tdataType: int64",
        "\t\tsourceColumn: geography_key",
        "\tmeasure 'Net Revenue' = SUM(Sales[NetRevenueValue])",
        "\t\tformatString: $#,0.00",
        "\tmeasure 'Gross Margin %' = DIVIDE(SUM(Sales[NetRevenueValue]) - 500, SUM(Sales[NetRevenueValue]))",
        "\t\tformatString: 0.0%",
      ].join("\n"),
    },
    {
      fileName: "tables/Geography.tmdl",
      content: [
        "table Geography",
        "\tcolumn GeographyKey",
        "\t\tdataType: int64",
        "\t\tsourceColumn: geography_key",
        "\tcolumn Region",
        "\t\tdataType: string",
        "\t\tsourceColumn: region",
      ].join("\n"),
    },
  ],
};

const MAX_INLINE_JSON_BYTES = 2 * 1024 * 1024;

function diagnosticTone(
  severity: LayoutDiagnostic["severity"],
): "info" | "error" | "success" {
  if (severity === "error") return "error";
  if (severity === "warning") return "info";
  return "success";
}

function normalizeLayout(raw: ReportLayoutJson): ReportLayoutJson {
  const pages = Array.isArray(raw.pages) ? raw.pages : [];
  const bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks : [];
  const diagnostics = Array.isArray(raw.diagnostics) ? raw.diagnostics : [];
  const tableUsage = raw.governanceIndex?.tableUsage ?? {};
  const measureUsage = raw.governanceIndex?.measureUsage ?? {};
  const unreferencedMeasures = Array.isArray(
    raw.governanceIndex?.unreferencedMeasures,
  )
    ? raw.governanceIndex.unreferencedMeasures
    : [];

  return {
    ...raw,
    pages: pages.map((page, idx) => ({
      ...page,
      ordinal: Number.isFinite(page.ordinal) ? page.ordinal : idx,
      width: Number.isFinite(page.width) && page.width > 0 ? page.width : 1280,
      height:
        Number.isFinite(page.height) && page.height > 0 ? page.height : 720,
      visuals: Array.isArray(page.visuals) ? page.visuals : [],
    })),
    bookmarks,
    diagnostics,
    semanticModel: raw.semanticModel
      ? {
          ...raw.semanticModel,
          tables: Array.isArray(raw.semanticModel.tables)
            ? raw.semanticModel.tables
            : [],
          relationships: Array.isArray(raw.semanticModel.relationships)
            ? raw.semanticModel.relationships
            : [],
          totalTables: Number(raw.semanticModel.totalTables ?? 0),
          totalColumns: Number(raw.semanticModel.totalColumns ?? 0),
          totalMeasures: Number(raw.semanticModel.totalMeasures ?? 0),
          totalRelationships: Number(raw.semanticModel.totalRelationships ?? 0),
        }
      : undefined,
    governanceIndex: {
      tableUsage,
      measureUsage,
      unreferencedMeasures,
    },
  };
}

interface SafeSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

// Web-safe Sheet that avoids Reanimated's useAnimatedKeyboard on Expo Web.
function SafeSheet({
  visible,
  title,
  onClose,
  footer,
  children,
}: SafeSheetProps) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isTabletOrWide = width >= 640;

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === "web" ? "fade" : "slide"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className={cn(
          "flex-1 bg-black/50",
          isTabletOrWide ? "items-center justify-center p-6" : "justify-end",
        )}
      >
        {!isTabletOrWide ? (
          <Pressable className="flex-1" onPress={onClose} />
        ) : null}
        <View
          className={cn(
            "w-full border-border bg-background p-4",
            isTabletOrWide
              ? "max-h-[85%] max-w-[780px] rounded-2xl border p-6"
              : "max-h-[88%] rounded-t-2xl border-t",
          )}
        >
          <View className="mb-3 flex-row items-center justify-between gap-2">
            <Text className="flex-1 font-body-semibold text-[16px] text-foreground">
              {title}
            </Text>
            <Btn small variant="ghost" label={t("Close")} onPress={onClose} />
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
          >
            {children}
          </ScrollView>

          {footer ? (
            <View className="mt-2 border-t border-border pt-3">{footer}</View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function PbirScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { orgId } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const pbirBase = useMemo(
    () => (orgId ? `/organizations/${enc(orgId)}/pbir` : ""),
    [orgId],
  );

  const [mode, setMode] = useState<PbirSourceMode>("inline");
  const [reportPath, setReportPath] = useState("");
  const [semanticModelPath, setSemanticModelPath] = useState("");
  const [reportId, setReportId] = useState("");
  const [reportName, setReportName] = useState("");
  const [includeSemanticDetails, setIncludeSemanticDetails] = useState(true);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [inlineJsonText, setInlineJsonText] = useState(() =>
    JSON.stringify(DEFAULT_SAMPLE_INLINE_PAYLOAD, null, 2),
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedPageName, setSelectedPageName] = useState("");
  const [selectedVisualId, setSelectedVisualId] = useState("");
  const [layout, setLayout] = useState<ReportLayoutJson | null>(null);
  const [validation, setValidation] = useState<ValidationResponse | null>(null);
  const [configSheetOpen, setConfigSheetOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    setLayout(null);
    setValidation(null);
    setSelectedPageName("");
    setSelectedVisualId("");
    setActiveTab("overview");
    setStatusMessage(null);
    setErrorBanner(null);
  }, [orgId]);

  const activePage: LayoutPageNode | undefined = useMemo(() => {
    if (!layout || layout.pages.length === 0) return undefined;
    return (
      layout.pages.find((p) => p.name === selectedPageName) ?? layout.pages[0]
    );
  }, [layout, selectedPageName]);

  useEffect(() => {
    if (!activePage || activePage.visuals.length === 0) {
      setSelectedVisualId("");
      return;
    }
    const exists = activePage.visuals.some((v) => v.id === selectedVisualId);
    if (!exists) {
      setSelectedVisualId(activePage.visuals[0].id);
    }
  }, [activePage, selectedVisualId]);

  const selectedVisual: LayoutVisualNode | undefined = useMemo(() => {
    if (!activePage) return undefined;
    return (
      activePage.visuals.find((v) => v.id === selectedVisualId) ??
      activePage.visuals[0]
    );
  }, [activePage, selectedVisualId]);

  const totalVisuals = useMemo(
    () => layout?.pages.reduce((sum, p) => sum + p.visuals.length, 0) ?? 0,
    [layout],
  );

  const buildRequestPayload = (): Record<string, unknown> => {
    const base: Record<string, unknown> = {
      mode,
      includeSemanticDetails,
      includeDiagnostics,
    };

    if (reportId.trim()) base.reportId = reportId.trim();
    if (reportName.trim()) base.reportName = reportName.trim();

    if (mode === "filesystem") {
      if (!reportPath.trim()) {
        throw new Error(
          t(
            "Please provide a PBIR report path (.Report folder or PBIP directory).",
          ),
        );
      }
      base.reportPath = reportPath.trim();
      if (semanticModelPath.trim()) {
        base.semanticModelPath = semanticModelPath.trim();
      }
    } else {
      if (inlineJsonText.length > MAX_INLINE_JSON_BYTES) {
        throw new Error(
          t("Inline PBIR + TMDL payload exceeds the maximum allowed size."),
        );
      }
      let parsedInline: unknown;
      try {
        parsedInline = JSON.parse(inlineJsonText);
      } catch {
        throw new Error(t("Inline PBIR + TMDL payload must be valid JSON."));
      }
      if (!parsedInline || typeof parsedInline !== "object") {
        throw new Error(t("Inline PBIR + TMDL payload must be a JSON object."));
      }
      base.inline = parsedInline;
    }

    return base;
  };

  const applyLoadedLayout = (loaded: ReportLayoutJson, message: string) => {
    const normalized = normalizeLayout(loaded);
    setLayout(normalized);
    const firstPage = normalized.pages[0];
    setSelectedPageName(firstPage?.name ?? "");
    setSelectedVisualId(firstPage?.visuals[0]?.id ?? "");
    setActiveTab("overview");
    setErrorBanner(null);
    setStatusMessage(message);
    toast.show({ message });
  };

  const convertMutation = useMutation({
    mutationFn: async () => {
      if (!pbirBase) throw new Error(t("Missing organization id in route."));
      const payload = buildRequestPayload();
      return http<ReportLayoutJson>("POST", `${pbirBase}/convert`, payload);
    },
    onSuccess: (converted) => {
      applyLoadedLayout(
        converted,
        t("Converted PBIR + TMDL into report-layout.json."),
      );
    },
    onError: (err) => {
      const msg = errorMessage(err, t("Failed to convert PBIR layout."));
      setErrorBanner(msg);
      toast.show({ message: msg });
    },
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!pbirBase) throw new Error(t("Missing organization id in route."));
      const payload = buildRequestPayload();
      return http<ValidationResponse>("POST", `${pbirBase}/validate`, payload);
    },
    onSuccess: (res) => {
      setValidation({
        ...res,
        issues: Array.isArray(res.issues) ? res.issues : [],
      });
      setErrorBanner(null);
      const msg = t("Source validation completed.");
      setStatusMessage(msg);
      toast.show({ message: msg });
    },
    onError: (err) => {
      const msg = errorMessage(err, t("Failed to validate PBIR source."));
      setErrorBanner(msg);
      toast.show({ message: msg });
    },
  });

  const loadCachedMutation = useMutation({
    mutationFn: async () => {
      if (!pbirBase) throw new Error(t("Missing organization id in route."));
      const data = await http<CachedLayoutResponse>(
        "GET",
        `${pbirBase}/layout`,
      );
      if (!data?.available || !data?.layout) {
        throw new Error(
          data?.message ?? t("No cached report-layout.json is available yet."),
        );
      }
      return data.layout;
    },
    onSuccess: (loaded) => {
      applyLoadedLayout(
        loaded,
        t("Loaded latest report-layout.json from server cache."),
      );
    },
    onError: (err) => {
      const msg = errorMessage(err, t("Failed to load cached layout."));
      setErrorBanner(msg);
      toast.show({ message: msg });
    },
  });

  const handleCopyJson = async () => {
    if (!layout) return;
    const serialized = JSON.stringify(layout, null, 2);
    try {
      await Clipboard.setStringAsync(serialized);
      const msg = t("Copied report-layout.json to clipboard.");
      setStatusMessage(msg);
      toast.show({ message: msg });
    } catch {
      const msg = t(
        "Unable to access clipboard automatically; copy from the JSON tab.",
      );
      setErrorBanner(msg);
      toast.show({ message: msg });
    }
  };

  const isBusy =
    convertMutation.isPending ||
    validateMutation.isPending ||
    loadCachedMutation.isPending;

  const pageVisuals: LayoutVisualNode[] =
    activeTab === "pages" && activePage ? activePage.visuals : [];

  const renderVisualCard = (visual: LayoutVisualNode) => {
    const isSelected = selectedVisual?.id === visual.id;
    const bindings: VisualBindingSummary[] = Array.isArray(visual.bindings)
      ? visual.bindings
      : [];
    return (
      <Card>
        <Pressable onPress={() => setSelectedVisualId(visual.id)}>
          <View className="flex-row items-start justify-between gap-2">
            <View className="min-w-0 flex-1">
              <Text
                numberOfLines={1}
                className="font-body-semibold text-[15px] text-foreground"
              >
                {visual.name}
              </Text>
              <Text
                numberOfLines={1}
                className="font-mono text-[12px] text-muted-foreground"
              >
                {visual.visualType}
              </Text>
            </View>
            <StatusBadge
              status={isSelected ? "SELECTED" : "VISUAL"}
              label={isSelected ? t("Selected") : t("Visual")}
            />
          </View>

          <Text className="mt-1.5 font-mono text-[11px] text-muted-foreground">
            ({visual.position.x}, {visual.position.y}) · {visual.position.width}
            ×{visual.position.height} · z:{visual.position.z}
          </Text>

          {bindings.length > 0 ? (
            <View className="mt-2 flex-row flex-wrap gap-1.5">
              {bindings.map((b: VisualBindingSummary, bIdx: number) => (
                <View
                  key={`${b.role}-${b.property ?? "none"}-${bIdx}`}
                  className={cn(
                    "rounded border px-2 py-0.5",
                    b.resolvedInModel
                      ? "border-emerald-700/60 bg-emerald-950/60"
                      : "border-amber-700/60 bg-amber-950/60",
                  )}
                >
                  <Text
                    className={cn(
                      "font-mono text-[11px]",
                      b.resolvedInModel ? "text-emerald-200" : "text-amber-200",
                    )}
                  >
                    {b.role}: {b.entity ? `${b.entity}.` : ""}
                    {b.property ?? t("unknown")} ({b.fieldType})
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </Pressable>
      </Card>
    );
  };

  return (
    <>
      <Screen<LayoutVisualNode>
        title={t("PBIR + TMDL Layout Converter")}
        description={t(
          "Transform Power BI PBIR definitions and TMDL semantic models into a structured report-layout.json with binding resolution and governance insights.",
        )}
        actions={[
          {
            icon: icons.upload,
            label: t("Source"),
            onPress: () => setConfigSheetOpen(true),
          },
        ]}
        refreshing={loadCachedMutation.isPending}
        onRefresh={() => {
          if (orgId) loadCachedMutation.mutate();
        }}
        list={
          isWide || activeTab !== "pages" || !activePage
            ? undefined
            : {
                data: pageVisuals,
                keyExtractor: (visual) => visual.id,
                renderItem: renderVisualCard,
                empty: (
                  <EmptyState
                    icon={icons.database}
                    title={t("No visuals defined on this page.")}
                    hint={t("Select another page or inspect the JSON tab.")}
                  />
                ),
              }
        }
      >
        {errorBanner ? (
          <Banner tone="error">{`${t("Error")}: ${errorBanner}`}</Banner>
        ) : null}

        {statusMessage && !errorBanner ? (
          <Banner tone="success">{statusMessage}</Banner>
        ) : null}

        {/* Source & Actions Card */}
        <Card>
          <View
            className={cn(
              "gap-item",
              isTabletOrWide
                ? "flex-row flex-wrap items-center justify-between"
                : "flex-col",
            )}
          >
            <KeyValue label={t("Organization")} value={orgId || "—"} mono />

            <Chips
              label={t("Source Configuration")}
              options={[
                { value: "inline" as PbirSourceMode, label: t("Inline") },
                {
                  value: "filesystem" as PbirSourceMode,
                  label: t("Filesystem"),
                },
              ]}
              value={mode}
              onChange={(next) => setMode(next as PbirSourceMode)}
            />
          </View>

          <View className="flex-row flex-wrap gap-stack">
            <Btn
              small
              variant="secondary"
              label={t("Configure source")}
              onPress={() => setConfigSheetOpen(true)}
            />
            <Btn
              small
              variant="secondary"
              label={
                loadCachedMutation.isPending
                  ? t("Loading...")
                  : t("Load Cached Layout")
              }
              disabled={!orgId || isBusy}
              onPress={() => loadCachedMutation.mutate()}
            />
            <Btn
              small
              variant="secondary"
              label={
                validateMutation.isPending
                  ? t("Validating...")
                  : t("Validate Source")
              }
              disabled={!orgId || isBusy}
              onPress={() => validateMutation.mutate()}
            />
            <Btn
              small
              label={
                convertMutation.isPending
                  ? t("Converting...")
                  : t("Convert to report-layout.json")
              }
              disabled={!orgId || isBusy}
              onPress={() => convertMutation.mutate()}
            />
          </View>
        </Card>

        {/* Validation Summary */}
        {validation ? (
          <Card>
            <View className="flex-row items-center justify-between gap-2">
              <Text className="font-body-semibold text-[14px] text-foreground">
                {t("Source Validation")}
              </Text>
              <StatusBadge
                status={validation.valid ? "VALID" : "INVALID"}
                label={validation.valid ? t("VALID") : t("INVALID")}
              />
            </View>
            <Body muted>
              {`${t("Mode")}: ${validation.mode} · ${t("Pages")}: ${validation.pageCount} · ${t("Visuals")}: ${validation.visualCount} · ${t("TMDL Files")}: ${validation.tmdlFileCount}`}
            </Body>
            {validation.issues.map((issue, idx) => (
              <Banner
                key={`${issue.code}-${idx}`}
                tone={diagnosticTone(issue.severity)}
              >
                {`[${issue.severity.toUpperCase()}] ${issue.code}: ${issue.message}`}
              </Banner>
            ))}
          </Card>
        ) : null}

        {/* Converted Layout Inspector */}
        {!layout ? (
          <EmptyState
            icon={icons.key}
            title={t("Ready to generate report-layout.json")}
            hint={t(
              "Run Convert to report-layout.json using your inline PBIR + TMDL definition or filesystem path, or load the latest layout from cache.",
            )}
            action={
              <Btn
                label={t("Convert to report-layout.json")}
                disabled={!orgId || isBusy}
                onPress={() => convertMutation.mutate()}
              />
            }
          />
        ) : (
          <>
            {/* KPI Strip */}
            <Card>
              <View className="flex-row flex-wrap gap-3">
                <View
                  className={cn(
                    "rounded-lg bg-muted p-3",
                    isWide
                      ? "min-w-[180px] flex-1 basis-[23%]"
                      : isTabletOrWide
                        ? "min-w-[220px] flex-1 basis-[48%]"
                        : "min-w-[45%] flex-1",
                  )}
                >
                  <Text className="text-[11px] uppercase text-muted-foreground">
                    {t("Pages")}
                  </Text>
                  <Text className="font-body-semibold text-[20px] text-foreground">
                    {layout.pages.length}
                  </Text>
                </View>
                <View
                  className={cn(
                    "rounded-lg bg-muted p-3",
                    isWide
                      ? "min-w-[180px] flex-1 basis-[23%]"
                      : isTabletOrWide
                        ? "min-w-[220px] flex-1 basis-[48%]"
                        : "min-w-[45%] flex-1",
                  )}
                >
                  <Text className="text-[11px] uppercase text-muted-foreground">
                    {t("Visuals")}
                  </Text>
                  <Text className="font-body-semibold text-[20px] text-foreground">
                    {totalVisuals}
                  </Text>
                </View>
                <View
                  className={cn(
                    "rounded-lg bg-muted p-3",
                    isWide
                      ? "min-w-[180px] flex-1 basis-[23%]"
                      : isTabletOrWide
                        ? "min-w-[220px] flex-1 basis-[48%]"
                        : "min-w-[45%] flex-1",
                  )}
                >
                  <Text className="text-[11px] uppercase text-muted-foreground">
                    {t("TMDL Measures")}
                  </Text>
                  <Text className="font-body-semibold text-[20px] text-foreground">
                    {layout.semanticModel?.totalMeasures ?? 0}
                  </Text>
                </View>
                <View
                  className={cn(
                    "rounded-lg bg-muted p-3",
                    isWide
                      ? "min-w-[180px] flex-1 basis-[23%]"
                      : isTabletOrWide
                        ? "min-w-[220px] flex-1 basis-[48%]"
                        : "min-w-[45%] flex-1",
                  )}
                >
                  <Text className="text-[11px] uppercase text-muted-foreground">
                    {t("Diagnostics")}
                  </Text>
                  <Text className="font-body-semibold text-[20px] text-foreground">
                    {layout.diagnostics?.length ?? 0}
                  </Text>
                </View>
              </View>

              <View
                className={cn(
                  "gap-stack",
                  isTabletOrWide
                    ? "flex-row flex-wrap items-center justify-between"
                    : "flex-col",
                )}
              >
                <Chips
                  label={t("Inspector view")}
                  options={[
                    { value: "overview" as ActiveTab, label: t("Overview") },
                    {
                      value: "pages" as ActiveTab,
                      label: `${t("Pages")} (${layout.pages.length})`,
                    },
                    {
                      value: "semantic" as ActiveTab,
                      label: `${t("Semantic")} (${layout.semanticModel?.tables.length ?? 0})`,
                    },
                    {
                      value: "governance" as ActiveTab,
                      label: t("Governance"),
                    },
                    { value: "json" as ActiveTab, label: t("JSON") },
                  ]}
                  value={activeTab}
                  onChange={(next) => setActiveTab(next as ActiveTab)}
                />

                <Btn
                  small
                  variant="secondary"
                  label={t("Copy JSON")}
                  onPress={() => void handleCopyJson()}
                />
              </View>
            </Card>

            {/* Overview Tab */}
            {activeTab === "overview" ? (
              <Card>
                <Text className="font-body-semibold text-[15px] text-foreground">
                  {t("Report Summary")}
                </Text>
                <KeyValue
                  label={t("Report ID")}
                  value={layout.report.id}
                  mono
                />
                <KeyValue label={t("Report Name")} value={layout.report.name} />
                <KeyValue
                  label={t("Active Page")}
                  value={layout.report.activePageName ?? t("Default")}
                />
                <KeyValue
                  label={t("Default Canvas")}
                  value={`${layout.report.defaultCanvas.width} × ${layout.report.defaultCanvas.height}`}
                  mono
                />
                <KeyValue
                  label={t("Theme")}
                  value={layout.report.themeName ?? t("Standard")}
                />
                <KeyValue
                  label={t("Bookmarks")}
                  value={String(layout.bookmarks.length)}
                />

                {layout.diagnostics && layout.diagnostics.length > 0 ? (
                  <View className="mt-2 gap-2">
                    <Text className="font-body-semibold text-[13px] text-foreground">
                      {`${t("Layout & Binding Diagnostics")} (${layout.diagnostics.length})`}
                    </Text>
                    {layout.diagnostics.map((d, i) => (
                      <Banner
                        key={`${d.code}-${i}`}
                        tone={diagnosticTone(d.severity)}
                      >
                        {`[${d.code}] ${d.message}`}
                      </Banner>
                    ))}
                  </View>
                ) : null}
              </Card>
            ) : null}

            {/* Pages & Spatial Wireframe Tab */}
            {activeTab === "pages" ? (
              <>
                <Card>
                  <Chips
                    label={t("Pages")}
                    options={layout.pages.map((p) => ({
                      value: p.name,
                      label: `${p.ordinal + 1}. ${p.displayName} (${p.visuals.length})`,
                    }))}
                    value={activePage?.name ?? ""}
                    onChange={setSelectedPageName}
                  />

                  {activePage ? (
                    <View className="gap-2">
                      <View className="flex-row items-center justify-between">
                        <Text className="font-body-semibold text-[13px] text-foreground">
                          {`${t("Canvas Wireframe")}: ${activePage.displayName}`}
                        </Text>
                        <Text className="font-mono text-[11px] text-muted-foreground">
                          {`${activePage.width} × ${activePage.height} ${t("px")}`}
                        </Text>
                      </View>

                      <View
                        className="relative w-full overflow-hidden rounded-lg border border-border bg-muted"
                        style={{
                          aspectRatio: Math.max(
                            activePage.width / Math.max(activePage.height, 1),
                            1.2,
                          ),
                        }}
                      >
                        {activePage.visuals.map((v) => {
                          const pageW = Math.max(activePage.width, 1);
                          const pageH = Math.max(activePage.height, 1);
                          const leftPct = Math.max(
                            0,
                            Math.min(100, (v.position.x / pageW) * 100),
                          );
                          const topPct = Math.max(
                            0,
                            Math.min(100, (v.position.y / pageH) * 100),
                          );
                          const widthPct = Math.max(
                            4,
                            Math.min(
                              100 - leftPct,
                              (v.position.width / pageW) * 100,
                            ),
                          );
                          const heightPct = Math.max(
                            6,
                            Math.min(
                              100 - topPct,
                              (v.position.height / pageH) * 100,
                            ),
                          );
                          const isSelected = selectedVisual?.id === v.id;

                          return (
                            <Pressable
                              key={v.id}
                              onPress={() => setSelectedVisualId(v.id)}
                              style={{
                                position: "absolute",
                                left: `${leftPct}%`,
                                top: `${topPct}%`,
                                width: `${widthPct}%`,
                                height: `${heightPct}%`,
                                zIndex: (v.position.z ?? 0) + 1,
                              }}
                              className={cn(
                                "overflow-hidden rounded border p-1",
                                isSelected
                                  ? "border-primary bg-primary/25"
                                  : "border-border bg-background/90",
                              )}
                            >
                              <Text
                                numberOfLines={1}
                                className="font-body-semibold text-[10px] text-foreground"
                              >
                                {v.name}
                              </Text>
                              <Text
                                numberOfLines={1}
                                className="font-mono text-[9px] text-muted-foreground"
                              >
                                {v.visualType}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </Card>
                {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
                {isWide && activePage ? (
                  pageVisuals.length === 0 ? (
                    <EmptyState
                      icon={icons.database}
                      title={t("No visuals defined on this page.")}
                      hint={t("Select another page or inspect the JSON tab.")}
                    />
                  ) : (
                    <View className="flex-row flex-wrap gap-item">
                      {pageVisuals.map((visual) => (
                        <View
                          key={visual.id}
                          className="min-w-[340px] flex-1 basis-[48%]"
                        >
                          {renderVisualCard(visual)}
                        </View>
                      ))}
                    </View>
                  )
                ) : null}
              </>
            ) : null}

            {/* Semantic Model Tab */}
            {activeTab === "semantic" ? (
              !layout.semanticModel ? (
                <Card>
                  <Body muted>
                    {t(
                      "Semantic model summary was omitted from the conversion output.",
                    )}
                  </Body>
                </Card>
              ) : (
                <View
                  className={cn(
                    "gap-item",
                    isWide ? "flex-row flex-wrap" : "flex-col",
                  )}
                >
                  {layout.semanticModel.tables.map((tbl) => (
                    <View
                      key={tbl.name}
                      className={cn(
                        isWide && "min-w-[360px] flex-1 basis-[48%]",
                      )}
                    >
                      <Card>
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="font-body-semibold text-[15px] text-foreground">
                            {tbl.name}
                          </Text>
                          <Text className="text-[12px] text-muted-foreground">
                            {`${tbl.columns.length} ${t("columns")} · ${tbl.measures.length} ${t("measures")}`}
                          </Text>
                        </View>

                        {tbl.columns.length > 0 ? (
                          <View className="mt-2 flex-row flex-wrap gap-1.5">
                            {tbl.columns.map((c) => (
                              <View
                                key={c.name}
                                className="rounded border border-border bg-muted px-2 py-0.5"
                              >
                                <Text className="font-mono text-[11px] text-foreground">
                                  {c.dataType
                                    ? `${c.name}: ${c.dataType}`
                                    : c.name}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}

                        {tbl.measures.map((m) => (
                          <View
                            key={m.name}
                            className="mt-2 rounded-lg border border-border bg-muted p-2.5"
                          >
                            <Text className="font-mono text-[12px] font-semibold text-foreground">
                              {m.formatString
                                ? `[${m.name}] (${m.formatString})`
                                : `[${m.name}]`}
                            </Text>
                            <ScrollView horizontal className="mt-1">
                              <Text className="font-mono text-[11px] text-muted-foreground">
                                {m.expression}
                              </Text>
                            </ScrollView>
                          </View>
                        ))}
                      </Card>
                    </View>
                  ))}
                </View>
              )
            ) : null}

            {/* Governance Tab */}
            {activeTab === "governance" ? (
              <View
                className={cn(
                  "w-full gap-item",
                  isWide ? "flex-row items-start" : "flex-col",
                )}
              >
                <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
                  <Card>
                    <Text className="font-body-semibold text-[15px] text-foreground">
                      {t("Table Usage")}
                    </Text>
                    {Object.keys(layout.governanceIndex.tableUsage).length ===
                    0 ? (
                      <Body muted>{t("No table references detected.")}</Body>
                    ) : (
                      Object.entries(layout.governanceIndex.tableUsage).map(
                        ([tbl, info]) => (
                          <KeyValue
                            key={tbl}
                            label={tbl}
                            value={`${info.visualCount} ${t("visuals across")} ${info.pageCount} ${t("page(s)")}`}
                            mono
                          />
                        ),
                      )
                    )}
                  </Card>
                </View>

                <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
                  <Card>
                    <Text className="font-body-semibold text-[15px] text-foreground">
                      {`${t("Unreferenced TMDL Measures")} (${layout.governanceIndex.unreferencedMeasures.length})`}
                    </Text>
                    {layout.governanceIndex.unreferencedMeasures.length ===
                    0 ? (
                      <Body muted>
                        {t(
                          "All parsed measures are referenced by at least one visual.",
                        )}
                      </Body>
                    ) : (
                      <View className="flex-row flex-wrap gap-1.5">
                        {layout.governanceIndex.unreferencedMeasures.map(
                          (m) => (
                            <View
                              key={m}
                              className="rounded-lg border border-amber-700/60 bg-amber-950/60 px-2.5 py-1"
                            >
                              <Text className="font-mono text-[11px] text-amber-200">
                                {m}
                              </Text>
                            </View>
                          ),
                        )}
                      </View>
                    )}
                  </Card>
                </View>
              </View>
            ) : null}

            {/* JSON Tab */}
            {activeTab === "json" ? (
              <Card>
                <ScrollView
                  horizontal
                  className="max-h-96 rounded-md bg-muted p-3"
                >
                  <Text className="font-mono text-[11px] leading-[16px] text-foreground">
                    {JSON.stringify(layout, null, 2)}
                  </Text>
                </ScrollView>
              </Card>
            ) : null}
          </>
        )}
      </Screen>

      {/* Source Configuration Sheet */}
      <SafeSheet
        visible={configSheetOpen}
        title={t("Source Configuration")}
        onClose={() => setConfigSheetOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              variant="secondary"
              label={t("Validate Source")}
              loading={validateMutation.isPending}
              disabled={!orgId || isBusy}
              onPress={() => {
                setConfigSheetOpen(false);
                validateMutation.mutate();
              }}
            />
            <Btn
              label={t("Convert to report-layout.json")}
              loading={convertMutation.isPending}
              disabled={!orgId || isBusy}
              onPress={() => {
                setConfigSheetOpen(false);
                convertMutation.mutate();
              }}
            />
          </View>
        }
      >
        <Chips
          label={t("Mode")}
          options={[
            { value: "inline" as PbirSourceMode, label: t("Inline") },
            { value: "filesystem" as PbirSourceMode, label: t("Filesystem") },
          ]}
          value={mode}
          onChange={(next) => setMode(next as PbirSourceMode)}
        />

        {mode === "filesystem" ? (
          <View
            className={cn(
              "gap-item",
              isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
            )}
          >
            <View className={cn(isTabletOrWide && "min-w-[240px] flex-1")}>
              <Field
                label={t("PBIR Report Path (.Report or PBIP directory) *")}
                value={reportPath}
                onChangeText={setReportPath}
                placeholder={t("projects/Sales.Report")}
                mono
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View className={cn(isTabletOrWide && "min-w-[240px] flex-1")}>
              <Field
                label={t("Semantic Model / TMDL Path (optional)")}
                value={semanticModelPath}
                onChangeText={setSemanticModelPath}
                placeholder={t("/projects/Sales.SemanticModel/definition")}
                mono
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>
        ) : (
          <>
            <Btn
              small
              variant="secondary"
              label={t("Reset Sample")}
              onPress={() =>
                setInlineJsonText(
                  JSON.stringify(DEFAULT_SAMPLE_INLINE_PAYLOAD, null, 2),
                )
              }
            />
            <Field
              label={t("Inline PBIR + TMDL Payload (JSON)")}
              value={inlineJsonText}
              onChangeText={setInlineJsonText}
              multiline
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </>
        )}

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Report ID Override")}
              value={reportId}
              onChangeText={setReportId}
              placeholder={t("Sales-exec-report")}
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Report Name Override")}
              value={reportName}
              onChangeText={setReportName}
              placeholder={t("Executive Sales Layout")}
            />
          </View>
        </View>

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Toggle
              label={t("Include Semantic Model")}
              value={includeSemanticDetails}
              onChange={setIncludeSemanticDetails}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Toggle
              label={t("Include Diagnostics")}
              value={includeDiagnostics}
              onChange={setIncludeDiagnostics}
            />
          </View>
        </View>
      </SafeSheet>
    </>
  );
}
