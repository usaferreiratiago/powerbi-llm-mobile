// Report Viewer: render a Fabric report layout JSON as a canvas wireframe with its pages, bookmarks and bindings.
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  type StyleProp,
  Text,
  type TextStyle,
  useWindowDimensions,
  View,
} from "react-native";

import { useToast } from "@/components/ui/Toast";
import { VIEWER_SAMPLE_LAYOUT_JSON } from "@/features/samples";
import {
  Badge,
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  Field,
  icons,
  KeyValue,
  Screen,
  SectionTitle,
} from "@/features/ui";
import { pickTextFile } from "@/lib/files";
import { errorMessage, http } from "@/lib/http";
import { cn } from "@/lib/utils";

interface Binding {
  table: string;
  field: string;
  role: string;
}

interface RenderedVisual {
  name: string;
  title: string;
  subtitle: string | null;
  visualType: string;
  howCreated: string | null;
  visibility: "visible" | "hidden";
  position: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    tabOrder: number;
  };
  normalizedBounds: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
  };
  measures: Binding[];
  categories: Binding[];
}

interface RenderedPage {
  name: string;
  displayName: string;
  width: number;
  height: number;
  displayOption: string;
  visualCount: number;
  visibleVisualCount: number;
  visuals: RenderedVisual[];
}

interface RenderedLayout {
  viewedAt: string;
  reportName: string;
  artifactType: "dashboard" | "report";
  semanticModelId: string | null;
  aiUsed: boolean;
  summary: string;
  activePageName: string;
  activeBookmarkName: string | null;
  availablePages: { name: string; displayName: string; visualCount: number }[];
  availableBookmarks: {
    name: string;
    displayName: string;
    activeSection: string;
  }[];
  semanticBindings: {
    tables: string[];
    measures: {
      name: string;
      table: string;
      expression: string | null;
      description: string | null;
    }[];
    columns: {
      name: string;
      table: string;
      dataType: string | null;
      description: string | null;
    }[];
  };
  activePage: RenderedPage;
}

const MAX_LAYOUT_JSON_CHARS = 2 * 1024 * 1024;

const bindingText = (items: Binding[]) =>
  items.map((item) => `${item.table}[${item.field}] · ${item.role}`).join("\n");

function clampPct(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, num));
}

function normalizeRenderedLayout(raw: RenderedLayout): RenderedLayout {
  const activePage = raw.activePage;
  const visuals = Array.isArray(activePage?.visuals) ? activePage.visuals : [];
  return {
    ...raw,
    availablePages: Array.isArray(raw.availablePages) ? raw.availablePages : [],
    availableBookmarks: Array.isArray(raw.availableBookmarks)
      ? raw.availableBookmarks
      : [],
    semanticBindings: {
      tables: Array.isArray(raw.semanticBindings?.tables)
        ? raw.semanticBindings.tables
        : [],
      measures: Array.isArray(raw.semanticBindings?.measures)
        ? raw.semanticBindings.measures
        : [],
      columns: Array.isArray(raw.semanticBindings?.columns)
        ? raw.semanticBindings.columns
        : [],
    },
    activePage: activePage
      ? {
          ...activePage,
          width:
            Number.isFinite(activePage.width) && activePage.width > 0
              ? activePage.width
              : 1280,
          height:
            Number.isFinite(activePage.height) && activePage.height > 0
              ? activePage.height
              : 720,
          visualCount: Number(activePage.visualCount ?? visuals.length),
          visibleVisualCount: Number(
            activePage.visibleVisualCount ??
              visuals.filter((v) => v.visibility === "visible").length,
          ),
          visuals: visuals.map((v) => ({
            ...v,
            measures: Array.isArray(v.measures) ? v.measures : [],
            categories: Array.isArray(v.categories) ? v.categories : [],
            normalizedBounds: {
              leftPct: clampPct(v.normalizedBounds?.leftPct, 0),
              topPct: clampPct(v.normalizedBounds?.topPct, 0),
              widthPct: clampPct(v.normalizedBounds?.widthPct, 10),
              heightPct: clampPct(v.normalizedBounds?.heightPct, 10),
            },
          })),
        }
      : activePage,
  };
}

const wrapTextStyle: StyleProp<TextStyle> = Platform.select({
  web: {
    overflowWrap: "anywhere",
    wordBreak: "break-word",
  } as TextStyle,
  default: undefined,
});

function InspectorKeyValue({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View className="w-full min-w-0 gap-1 border-t-hairline border-border pt-2">
      <Text
        selectable
        style={wrapTextStyle}
        className="font-body text-[12px] leading-[16px] text-muted-foreground"
      >
        {label}
      </Text>
      <View className="w-full min-w-0 rounded-sm bg-muted/60 px-2 py-1.5">
        <Text
          selectable
          style={wrapTextStyle}
          className={cn(
            "w-full text-[12px] leading-[18px] text-foreground",
            mono ? "font-mono" : "font-body",
          )}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

export default function ReportViewerScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { width } = useWindowDimensions();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [rawJson, setRawJson] = useState(VIEWER_SAMPLE_LAYOUT_JSON);
  const [sourceFileName, setSourceFileName] = useState(
    "product-report-layout.json",
  );
  const [pageName, setPageName] = useState("");
  const [bookmarkName, setBookmarkName] = useState("");
  const [visualName, setVisualName] = useState("");
  const [showEditor, setShowEditor] = useState(false);

  const render = useMutation({
    mutationFn: (options: { pageName?: string; bookmarkName?: string }) => {
      if (rawJson.length > MAX_LAYOUT_JSON_CHARS) {
        throw new Error(t("Layout JSON exceeds the maximum allowed size."));
      }
      let layout: unknown;
      try {
        layout = JSON.parse(rawJson);
      } catch {
        throw new Error(t("Layout JSON is not valid JSON."));
      }
      if (!layout || typeof layout !== "object") {
        throw new Error(t("Layout JSON must be a JSON object."));
      }
      return http<RenderedLayout>("POST", "/report-viewer/render", {
        layout,
        ...(options.pageName ? { pageName: options.pageName } : {}),
        ...(options.bookmarkName ? { bookmarkName: options.bookmarkName } : {}),
      });
    },
    onSuccess: (rawResult) => {
      const result = normalizeRenderedLayout(rawResult);
      setPageName(result.activePageName ?? "");
      setBookmarkName(result.activeBookmarkName ?? "");
      const pageVisuals = result.activePage?.visuals ?? [];
      setVisualName((current) =>
        pageVisuals.some((visual) => visual.name === current)
          ? current
          : (pageVisuals[0]?.name ?? ""),
      );
    },
  });

  const upload = async () => {
    try {
      const file = await pickTextFile();
      if (!file) return;
      if (file.text.length > MAX_LAYOUT_JSON_CHARS) {
        toast.show({
          message: t("Selected layout JSON exceeds the maximum allowed size."),
        });
        return;
      }
      setRawJson(file.text);
      setSourceFileName(file.name);
      render.reset();
    } catch {
      toast.show({ message: t("That file could not be opened.") });
    }
  };

  const rendered = useMemo(
    () => (render.data ? normalizeRenderedLayout(render.data) : null),
    [render.data],
  );
  const page = rendered?.activePage;
  const pageVisuals = useMemo(
    () => (Array.isArray(page?.visuals) ? page.visuals : []),
    [page?.visuals],
  );
  const visibleVisuals = useMemo(
    () =>
      pageVisuals
        .filter((visual) => visual.visibility === "visible")
        .slice()
        .sort((a, b) => (a.position?.z ?? 0) - (b.position?.z ?? 0)),
    [pageVisuals],
  );
  const selected = useMemo(
    () => pageVisuals.find((visual) => visual.name === visualName),
    [pageVisuals, visualName],
  );

  useEffect(() => {
    if (!pageVisuals.length) {
      setVisualName("");
      return;
    }
    if (!pageVisuals.some((v) => v.name === visualName)) {
      setVisualName(pageVisuals[0].name);
    }
  }, [pageVisuals, visualName]);

  return (
    <Screen
      title={t("Report Viewer")}
      description={t("Microsoft Fabric Report Layout Viewer")}
    >
      <Card>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide
              ? "flex-row flex-wrap items-center justify-between"
              : "flex-col",
          )}
        >
          <View className="min-w-0 flex-1">
            <SectionTitle detail={sourceFileName}>
              {t("Report Layout JSON Source")}
            </SectionTitle>
          </View>
          <View className="flex-row flex-wrap gap-stack">
            <Btn
              small
              variant="secondary"
              label={t("Upload Layout JSON")}
              icon={icons.upload}
              disabled={render.isPending}
              onPress={() => void upload()}
            />
            <Btn
              small
              variant="ghost"
              label={showEditor ? t("Hide Layout JSON") : t("Edit Layout JSON")}
              icon={icons.edit}
              onPress={() => setShowEditor((prev) => !prev)}
            />
            <Btn
              small
              label={t("Render Layout")}
              icon={icons.play}
              loading={render.isPending}
              disabled={render.isPending || !rawJson.trim()}
              onPress={() =>
                render.mutate({
                  pageName: pageName || undefined,
                  bookmarkName: bookmarkName || undefined,
                })
              }
            />
          </View>
        </View>

        {showEditor ? (
          <Field
            label="JSON"
            value={rawJson}
            onChangeText={(text) => {
              setRawJson(text);
              if (render.error) render.reset();
            }}
            area
            mono
            autoCapitalize="none"
            autoCorrect={false}
            className="max-h-[320px]"
          />
        ) : null}

        {render.error ? (
          <Banner tone="error">{errorMessage(render.error)}</Banner>
        ) : null}

        {!isTabletOrWide ? (
          <Btn
            label={t("Render Layout")}
            icon={icons.play}
            loading={render.isPending}
            disabled={render.isPending || !rawJson.trim()}
            onPress={() =>
              render.mutate({
                pageName: pageName || undefined,
                bookmarkName: bookmarkName || undefined,
              })
            }
          />
        ) : null}
      </Card>
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      {rendered && page ? (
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
              <View className="min-w-0 flex-1 flex-row items-start gap-item">
                <View className="min-w-0 flex-1">
                  <SectionTitle detail={rendered.summary}>
                    {rendered.reportName}
                  </SectionTitle>
                </View>
                <Badge
                  label={
                    rendered.aiUsed ? t("AI Generated") : t("TMDL Heuristic")
                  }
                  tone={rendered.aiUsed ? "success" : "neutral"}
                />
              </View>
              <View
                className={cn(
                  "min-w-0 gap-item",
                  isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
                )}
              >
                <KeyValue
                  label={t("Type")}
                  value={t(
                    rendered.artifactType === "dashboard"
                      ? "Dashboard"
                      : "Report",
                  )}
                />
                <KeyValue
                  label={t("Model")}
                  value={rendered.semanticModelId ?? t("None")}
                  mono
                />
              </View>
            </View>
          </Card>

          {(rendered.availablePages.length > 1 ||
            rendered.availableBookmarks.length > 0) && (
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              {rendered.availablePages.length > 1 ? (
                <View className={cn(isTabletOrWide && "min-w-[260px] flex-1")}>
                  <Chips
                    label={t("Page")}
                    options={rendered.availablePages.map((item) => ({
                      value: item.name,
                      label: `${item.displayName || item.name} (${item.visualCount})`,
                    }))}
                    value={page.name}
                    onChange={(value) => {
                      setPageName(value);
                      render.mutate({
                        pageName: value,
                        bookmarkName: bookmarkName || undefined,
                      });
                    }}
                  />
                </View>
              ) : null}

              {rendered.availableBookmarks.length > 0 ? (
                <View className={cn(isTabletOrWide && "min-w-[260px] flex-1")}>
                  <Chips
                    label={t("Bookmark")}
                    options={[
                      { value: "", label: t("Default State") },
                      ...rendered.availableBookmarks.map((item) => ({
                        value: item.name,
                        label: item.displayName || item.name,
                      })),
                    ]}
                    value={bookmarkName}
                    onChange={(value) => {
                      setBookmarkName(value);
                      render.mutate({
                        pageName: pageName || undefined,
                        bookmarkName: value || undefined,
                      });
                    }}
                  />
                </View>
              ) : null}
            </View>
          )}

          <View
            className={cn(
              "w-full gap-item",
              isWide ? "flex-row items-start" : "flex-col",
            )}
          >
            <View className={cn(isWide ? "min-w-0 flex-[1.35]" : "w-full")}>
              <Card>
                <SectionTitle
                  detail={`${page.width} × ${page.height} · ${page.visibleVisualCount}/${page.visualCount} ${t("visible")}`}
                >
                  {t("Canvas")}
                </SectionTitle>
                <View
                  accessibilityLabel={t("Canvas")}
                  className="relative overflow-hidden rounded-control border-hairline border-border bg-muted"
                  style={{
                    aspectRatio:
                      page.width > 0 && page.height > 0
                        ? page.width / page.height
                        : 16 / 9,
                  }}
                >
                  {visibleVisuals.map((visual) => {
                    const isActive = visual.name === visualName;
                    return (
                      <Pressable
                        key={visual.name}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        accessibilityLabel={visual.title || visual.name}
                        onPress={() => setVisualName(visual.name)}
                        className={cn(
                          "absolute overflow-hidden rounded-sm border bg-card p-[2px]",
                          isActive ? "border-primary" : "border-border",
                        )}
                        style={{
                          left: `${visual.normalizedBounds.leftPct}%`,
                          top: `${visual.normalizedBounds.topPct}%`,
                          width: `${visual.normalizedBounds.widthPct}%`,
                          height: `${visual.normalizedBounds.heightPct}%`,
                          zIndex: (visual.position?.z ?? 0) + 1,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          className="font-body-medium text-[9px] leading-[12px] text-foreground"
                        >
                          {visual.title || visual.name}
                        </Text>
                        <Text
                          numberOfLines={1}
                          className="font-mono text-[8px] leading-[10px] text-muted-foreground"
                        >
                          {visual.visualType}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {pageVisuals.length === 0 ? (
                  <Body muted>{t("No visuals defined on this page.")}</Body>
                ) : null}
                <View
                  className={cn(
                    "gap-stack",
                    isTabletOrWide && !isWide
                      ? "flex-row flex-wrap"
                      : "flex-col",
                  )}
                >
                  {pageVisuals.map((visual) => {
                    const active = visual.name === visualName;
                    return (
                      <Pressable
                        key={visual.name}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={visual.title || visual.name}
                        onPress={() => setVisualName(visual.name)}
                        className={cn(
                          "min-h-[48px] flex-row items-center gap-item rounded-control border-hairline px-[12px] py-stack",
                          isTabletOrWide &&
                            !isWide &&
                            "min-w-[260px] flex-1 basis-[48%]",
                          active
                            ? "border-foreground bg-secondary"
                            : "border-border active:bg-secondary",
                        )}
                      >
                        <View className="min-w-0 flex-1">
                          <Text
                            numberOfLines={1}
                            className="font-body-medium text-[14px] leading-[20px] text-foreground"
                          >
                            {visual.title || visual.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            className="font-mono text-[12px] leading-[16px] text-muted-foreground"
                          >
                            {visual.visualType}
                          </Text>
                        </View>
                        {visual.visibility === "hidden" ? (
                          <Badge label={t("Hidden")} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            </View>

            <View
              className={cn(
                isWide ? "min-w-0 flex-[1.25] gap-item" : "w-full gap-item",
              )}
            >
              {selected ? (
                <Card>
                  <SectionTitle detail={selected.subtitle ?? undefined}>
                    {t("Selected Visual Container")}
                  </SectionTitle>
                  <KeyValue label={t("Item")} value={selected.name} mono />
                  <KeyValue
                    label={t("Type")}
                    value={selected.visualType}
                    mono
                  />
                  <KeyValue
                    label={t("Coords")}
                    value={`${selected.position.x}, ${selected.position.y}`}
                    mono
                  />
                  <KeyValue
                    label={t("Size")}
                    value={`${selected.position.width} × ${selected.position.height}`}
                    mono
                  />
                  <KeyValue
                    label={t("Generator")}
                    value={selected.howCreated ?? t("Manual")}
                  />
                  <InspectorKeyValue
                    label={t("Measures Bound")}
                    value={
                      selected.measures.length
                        ? bindingText(selected.measures)
                        : t("None")
                    }
                    mono
                  />
                  <InspectorKeyValue
                    label={t("Categories / Columns Bound")}
                    value={
                      selected.categories.length
                        ? bindingText(selected.categories)
                        : t("None")
                    }
                    mono
                  />
                </Card>
              ) : null}

              <Card>
                <SectionTitle
                  detail={
                    rendered.semanticBindings.tables.join(", ") || undefined
                  }
                >
                  {t("Semantic Model Metadata")}
                </SectionTitle>
                <Body muted>{t("Measures")}</Body>
                {rendered.semanticBindings.measures.length === 0 ? (
                  <Body muted>{t("None")}</Body>
                ) : null}
                {rendered.semanticBindings.measures.map((measure) => (
                  <InspectorKeyValue
                    key={`${measure.table}.${measure.name}`}
                    label={`${measure.table}[${measure.name}]`}
                    value={measure.expression ?? measure.description ?? "—"}
                    mono
                  />
                ))}
                <Body muted>{t("Columns")}</Body>
                {rendered.semanticBindings.columns.length === 0 ? (
                  <Body muted>{t("None")}</Body>
                ) : null}
                {rendered.semanticBindings.columns.map((column) => (
                  <InspectorKeyValue
                    key={`${column.table}.${column.name}`}
                    label={`${column.table}[${column.name}]`}
                    value={column.dataType ?? column.description ?? "—"}
                    mono
                  />
                ))}
              </Card>
            </View>
          </View>
        </>
      ) : null}
    </Screen>
  );
}
