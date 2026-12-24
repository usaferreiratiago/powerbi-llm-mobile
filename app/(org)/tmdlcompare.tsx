// TMDL Compare: compare original TMDL files against AI-enriched TMDL files and glossary terms.
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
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
  KeyValue,
  Screen,
  Sheet,
  StatusBadge,
} from "@/features/ui";
import { type GlossaryTerm } from "@/lib/api";
import { asList, errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type TmdlDocumentInput = {
  fileName: string;
  content: string;
};

type GlossaryTermInput = {
  id?: string;
  term: string;
  definition: string;
  synonyms?: string[];
};

type TmdlObjectKind =
  | "model"
  | "table"
  | "column"
  | "measure"
  | "hierarchy"
  | "partition"
  | "relationship"
  | "role"
  | "other";

type GlossaryAlignmentItem = {
  termId: string | null;
  term: string;
  matchedAliases: string[];
  presentInOriginal: boolean;
  presentInEnriched: boolean;
  newlyCoveredByEnrichment: boolean;
  definitionSnippet: string;
};

type TmdlObjectImprovement = {
  key: string;
  kind: TmdlObjectKind;
  name: string;
  parentTable?: string;
  status: "added" | "improved" | "removed" | "unchanged";
  originalDescription: string | null;
  enrichedDescription: string | null;
  descriptionImproved: boolean;
  expressionChanged: boolean;
  addedAnnotations: Record<string, string>;
  updatedAnnotations: Record<string, string>;
  addedProperties: Record<string, string>;
  updatedProperties: Record<string, string>;
  matchedGlossaryTerms: string[];
  highlights: string[];
};

type TmdlFileComparison = {
  fileName: string;
  matchedOriginalFileName: string | null;
  status: "added" | "removed" | "compared";
  summary: {
    totalObjects: number;
    addedObjects: number;
    improvedObjects: number;
    removedObjects: number;
    unchangedObjects: number;
    objectsWithNewDescription: number;
    objectsWithExpandedDescription: number;
    glossaryTermsMatched: number;
    glossaryTermsNewlyCovered: number;
  };
  objects: TmdlObjectImprovement[];
  glossaryAlignments: GlossaryAlignmentItem[];
  unifiedDiff: string;
  improvementsSummary: string[];
};

type TmdlCompareResponse = {
  comparedAt: string;
  organizationId: string | null;
  semanticModelId: string | null;
  totals: {
    filesCompared: number;
    objectsEvaluated: number;
    objectsAdded: number;
    objectsImproved: number;
    objectsRemoved: number;
    objectsUnchanged: number;
    descriptionsAddedOrImproved: number;
    glossaryTermsEvaluated: number;
    glossaryTermsMatched: number;
    glossaryTermsNewlyCovered: number;
  };
  overallHighlights: string[];
  glossarySummary: GlossaryAlignmentItem[];
  files: TmdlFileComparison[];
};

type TmdlDocRecord = {
  id: string;
  name: string;
  tableName?: string | null;
  rawContent?: string | null;
  enrichedContent?: string | null;
  status?: string | null;
};

const SAMPLE_ORIGINAL_TMDL = `table FactOrders
\tcolumn OrderAmount
\t\tdataType: double
\tmeasure OrderSum = SUM(FactOrders[OrderAmount])
\t\tformatString: #,0.00`;

const SAMPLE_ENRICHED_TMDL = `table FactOrders
\tdescription: "Fact table containing completed customer sales transactions and net revenue."
\tannotation GovernanceTier = "Certified"
\tcolumn OrderAmount
\t\tdataType: double
\t\tdescription: "Gross transaction amount in reporting currency before discounts."
\tmeasure OrderSum = SUM(FactOrders[OrderAmount])
\t\tdescription: "Total recognized Net Revenue across active orders."
\t\tformatString: #,0.00
\t\tannotation GlossaryTerm = "Net Revenue"`;

const SAMPLE_GLOSSARY_TEXT = `Net Revenue | Total revenue after returns, allowances, and discounts. | Net Sales, Total Revenue
Customer Churn | Percentage of customers lost over a given period. | Churn Rate`;

const MAX_TMDL_CHARS = 512_000;

function parseGlossaryText(raw: string): GlossaryTermInput[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [termPart, defPart, synPart] = line
        .split("|")
        .map((s) => s?.trim() ?? "");
      const term = termPart || `Term ${index + 1}`;
      const definition = defPart || `Business definition for ${term}.`;
      const synonyms = synPart
        ? Array.from(
            new Set(
              synPart
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          )
        : [];
      return {
        id: `glossary-${index + 1}`,
        term,
        definition,
        synonyms,
      };
    });
}

function formatGlossaryTerms(terms: GlossaryTerm[]): string {
  return terms
    .map((term) => {
      const syns = Array.isArray(term.synonyms) ? term.synonyms.join(", ") : "";
      return syns
        ? `${term.term} | ${term.definition} | ${syns}`
        : `${term.term} | ${term.definition}`;
    })
    .join("\n");
}

function normalizeCompareResponse(
  raw: TmdlCompareResponse,
): TmdlCompareResponse {
  const files = Array.isArray(raw.files) ? raw.files : [];
  return {
    ...raw,
    overallHighlights: Array.isArray(raw.overallHighlights)
      ? raw.overallHighlights
      : [],
    glossarySummary: Array.isArray(raw.glossarySummary)
      ? raw.glossarySummary
      : [],
    files: files.map((file) => ({
      ...file,
      objects: Array.isArray(file.objects) ? file.objects : [],
      glossaryAlignments: Array.isArray(file.glossaryAlignments)
        ? file.glossaryAlignments
        : [],
      improvementsSummary: Array.isArray(file.improvementsSummary)
        ? file.improvementsSummary
        : [],
      unifiedDiff: file.unifiedDiff ?? "",
    })),
    totals: {
      filesCompared: Number(raw.totals?.filesCompared ?? files.length),
      objectsEvaluated: Number(raw.totals?.objectsEvaluated ?? 0),
      objectsAdded: Number(raw.totals?.objectsAdded ?? 0),
      objectsImproved: Number(raw.totals?.objectsImproved ?? 0),
      objectsRemoved: Number(raw.totals?.objectsRemoved ?? 0),
      objectsUnchanged: Number(raw.totals?.objectsUnchanged ?? 0),
      descriptionsAddedOrImproved: Number(
        raw.totals?.descriptionsAddedOrImproved ?? 0,
      ),
      glossaryTermsEvaluated: Number(raw.totals?.glossaryTermsEvaluated ?? 0),
      glossaryTermsMatched: Number(raw.totals?.glossaryTermsMatched ?? 0),
      glossaryTermsNewlyCovered: Number(
        raw.totals?.glossaryTermsNewlyCovered ?? 0,
      ),
    },
  };
}

const INITIAL_FORM = {
  fileName: "tables/FactOrders.tmdl",
  semanticModelId: "",
  originalContent: SAMPLE_ORIGINAL_TMDL,
  enrichedContent: SAMPLE_ENRICHED_TMDL,
  glossaryText: SAMPLE_GLOSSARY_TEXT,
};

export default function TmdlCompareScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { orgId } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const docsQuery = useOrgQuery<TmdlDocRecord[]>(orgId, "/tmdl", {
    enabled: Boolean(orgId),
    select: (raw) => asList<TmdlDocRecord>(raw),
  });

  const glossaryQuery = useOrgQuery<GlossaryTerm[]>(orgId, "/glossary", {
    enabled: Boolean(orgId),
    select: (raw) => asList<GlossaryTerm>(raw),
  });

  const form = useForm(INITIAL_FORM);
  const setValuesRef = useRef(form.setValues);
  setValuesRef.current = form.setValues;
  const v = form.values;

  const [selectedDocId, setSelectedDocId] = useState("");
  const [includeUnchanged, setIncludeUnchanged] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [result, setResult] = useState<TmdlCompareResponse | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [showUnifiedDiff, setShowUnifiedDiff] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seededGlossaryOrgRef = useRef<string | null>(null);

  const savedDocs = useMemo(
    () => (Array.isArray(docsQuery.data) ? docsQuery.data : []),
    [docsQuery.data],
  );

  useEffect(() => {
    setSelectedDocId("");
    setIncludeUnchanged(false);
    setSheetOpen(false);
    setResult(null);
    setSelectedFileIndex(0);
    setErrorMsg(null);
    seededGlossaryOrgRef.current = null;
  }, [orgId]);

  useEffect(() => {
    const terms = glossaryQuery.data ?? [];
    if (!orgId || terms.length === 0) return;
    if (seededGlossaryOrgRef.current === orgId) return;
    seededGlossaryOrgRef.current = orgId;
    const formatted = formatGlossaryTerms(terms);
    setValuesRef.current((prev) => ({
      ...prev,
      glossaryText: formatted,
    }));
  }, [orgId, glossaryQuery.data]);

  const parsedGlossary = useMemo(
    () => parseGlossaryText(v.glossaryText),
    [v.glossaryText],
  );

  const handleLoadSavedDocument = (docId: string) => {
    setSelectedDocId(docId);
    const doc = savedDocs.find((d) => d.id === docId);
    if (!doc) return;
    setValuesRef.current((prev) => ({
      ...prev,
      fileName: doc.name || "table.tmdl",
      originalContent: doc.rawContent ?? prev.originalContent,
      enrichedContent: doc.enrichedContent ?? prev.enrichedContent,
    }));
  };

  const compare = useMutation({
    mutationFn: () => {
      if (!orgId) {
        throw new Error(t("Select an organization before comparing."));
      }
      if (!v.originalContent.trim() && !v.enrichedContent.trim()) {
        throw new Error(
          t("Provide original or enriched TMDL content to compare."),
        );
      }
      if (
        v.originalContent.length > MAX_TMDL_CHARS ||
        v.enrichedContent.length > MAX_TMDL_CHARS
      ) {
        throw new Error(t("TMDL content exceeds the maximum allowed size."));
      }

      const normalizedName = v.fileName.trim() || "model.tmdl";
      const payload: {
        organizationId: string;
        semanticModelId?: string;
        originalFiles: TmdlDocumentInput[];
        enrichedFiles: TmdlDocumentInput[];
        glossaryTerms: GlossaryTermInput[];
        includeUnchanged: boolean;
      } = {
        organizationId: orgId,
        ...(v.semanticModelId.trim()
          ? { semanticModelId: v.semanticModelId.trim() }
          : {}),
        originalFiles: v.originalContent.trim()
          ? [{ fileName: normalizedName, content: v.originalContent }]
          : [],
        enrichedFiles: v.enrichedContent.trim()
          ? [{ fileName: normalizedName, content: v.enrichedContent }]
          : [],
        glossaryTerms: parsedGlossary,
        includeUnchanged,
      };

      return http<TmdlCompareResponse>("POST", "/tmdl-compare", payload);
    },
    onSuccess: (response) => {
      const normalized = normalizeCompareResponse(response);
      setErrorMsg(null);
      setSelectedFileIndex(0);
      setResult(normalized);
      setSheetOpen(false);
      toast.show({ message: t("Comparison completed") });
    },
    onError: (error) => {
      const msg = errorMessage(error, t("Failed to compare TMDL files."));
      setErrorMsg(msg);
      toast.show({ message: msg });
    },
  });

  const activeFile = useMemo(() => {
    if (!result?.files?.length) return null;
    const safeIdx = Math.min(
      Math.max(0, selectedFileIndex),
      result.files.length - 1,
    );
    return result.files[safeIdx] ?? null;
  }, [result, selectedFileIndex]);

  const docChipOptions = useMemo(
    () => [
      { value: "", label: t("— Custom / Sample —") },
      ...savedDocs.map((doc) => ({
        value: doc.id,
        label: `${doc.name} (${doc.status ?? t("RAW")})`,
      })),
    ],
    [savedDocs, t],
  );

  const renderObjectCard = (obj: TmdlObjectImprovement) => {
    const highlights = Array.isArray(obj.highlights) ? obj.highlights : [];
    return (
      <Card>
        <View className="flex-row items-start justify-between gap-item">
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="font-mono text-[11px] uppercase text-muted-foreground"
            >
              {t(obj.kind)}
              {obj.parentTable
                ? ` · ${t("in {{table}}", { table: obj.parentTable })}`
                : ""}
            </Text>
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[16px] leading-[22px] text-foreground"
            >
              {obj.name}
            </Text>
          </View>
          <StatusBadge
            status={String(obj.status ?? "").toUpperCase()}
            label={t(obj.status)}
          />
        </View>

        <KeyValue
          label={t("Original Description")}
          value={obj.originalDescription ?? t("None")}
        />
        <KeyValue
          label={t("Enriched Description")}
          value={obj.enrichedDescription ?? t("None")}
        />

        {highlights.length > 0 ? (
          <View className="gap-1">
            {highlights.map((highlight, idx) => (
              <Text
                key={`${obj.key}-h-${idx}`}
                className="text-[12px] leading-[18px] text-muted-foreground"
              >
                • {highlight}
              </Text>
            ))}
          </View>
        ) : null}
      </Card>
    );
  };

  const emptyObjectContent = result ? (
    <EmptyState
      icon={icons.key}
      title={t("No object changes to display with current filter.")}
      hint={t(
        "Toggle unchanged objects in the comparison sheet to inspect all TMDL objects.",
      )}
    />
  ) : (
    <EmptyState
      icon={icons.key}
      title={t("Compare TMDL & Glossary")}
      hint={t(
        "Open the comparison form to edit inputs, load a stored TMDL document, and run the diff.",
      )}
      action={
        <Btn
          label={t("Compare TMDL & Glossary")}
          icon={icons.play}
          disabled={!orgId || compare.isPending}
          onPress={() => {
            compare.reset();
            setSheetOpen(true);
          }}
        />
      }
    />
  );

  return (
    <>
      <Screen<TmdlObjectImprovement>
        title={t("TMDL Enrichment & Glossary Comparison")}
        description={t(
          "Compare original TMDL files against AI-enriched TMDL files and organization glossary terms to inspect added descriptions, annotations, and semantic coverage.",
        )}
        actions={[
          {
            icon: icons.play,
            label: t("Compare TMDL & Glossary"),
            onPress: () => {
              compare.reset();
              setSheetOpen(true);
            },
          },
        ]}
        refreshing={docsQuery.isRefetching || glossaryQuery.isRefetching}
        onRefresh={() => {
          void docsQuery.refetch();
          void glossaryQuery.refetch();
        }}
        list={
          isWide
            ? undefined
            : {
                data: activeFile?.objects ?? [],
                keyExtractor: (item) => item.key,
                renderItem: renderObjectCard,
                empty: emptyObjectContent,
              }
        }
      >
        {errorMsg ? (
          <ErrorBox
            message={errorMsg}
            retryLabel={t("Retry")}
            onRetry={() => compare.mutate()}
          />
        ) : null}

        <Card>
          <View
            className={cn(
              "gap-item",
              isTabletOrWide
                ? "flex-row flex-wrap items-center justify-between"
                : "flex-col",
            )}
          >
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
              )}
            >
              <KeyValue label={t("TMDL File Name")} value={v.fileName} mono />
              <KeyValue
                label={t("Glossary Terms ({{count}})", {
                  count: parsedGlossary.length,
                })}
                value={String(parsedGlossary.length)}
              />
            </View>
            <View className="flex-row flex-wrap gap-stack">
              <Btn
                small
                variant="secondary"
                label={t("Edit inputs")}
                icon={icons.edit}
                onPress={() => {
                  compare.reset();
                  setSheetOpen(true);
                }}
              />
              <Btn
                small
                label={t("Compare TMDL & Glossary")}
                icon={icons.play}
                loading={compare.isPending}
                disabled={!orgId || compare.isPending}
                onPress={() => compare.mutate()}
              />
            </View>
          </View>
        </Card>
        {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
        {result ? (
          <>
            <Card>
              <View
                className={cn(
                  "gap-item",
                  isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
                )}
              >
                <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                  <KeyValue
                    label={t("Objects Improved")}
                    value={String(result.totals.objectsImproved)}
                  />
                </View>
                <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                  <KeyValue
                    label={t("Descriptions Added / Refined")}
                    value={String(result.totals.descriptionsAddedOrImproved)}
                  />
                </View>
                <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                  <KeyValue
                    label={t("Glossary Terms Matched")}
                    value={`${result.totals.glossaryTermsMatched}/${result.totals.glossaryTermsEvaluated}`}
                  />
                </View>
                <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                  <KeyValue
                    label={t("Newly Covered Terms")}
                    value={String(result.totals.glossaryTermsNewlyCovered)}
                  />
                </View>
              </View>
            </Card>

            <View
              className={cn(
                "w-full gap-item",
                isWide ? "flex-row items-start" : "flex-col",
              )}
            >
              {result.overallHighlights.length > 0 ? (
                <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
                  <Card>
                    <Text className="font-body-semibold text-[14px] text-foreground">
                      {t("Key Improvements")}
                    </Text>
                    {result.overallHighlights.map((item, idx) => (
                      <Body key={`hl-${idx}`} muted>
                        • {item}
                      </Body>
                    ))}
                  </Card>
                </View>
              ) : null}

              {result.glossarySummary.length > 0 ? (
                <View className={cn(isWide ? "min-w-0 flex-[1.3]" : "w-full")}>
                  <Card>
                    <Text className="font-body-semibold text-[14px] text-foreground">
                      {t("Glossary Alignment Summary")}
                    </Text>
                    <View
                      className={cn(
                        "gap-stack",
                        isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
                      )}
                    >
                      {result.glossarySummary.map((g, idx) => (
                        <View
                          key={`${g.termId ?? g.term}-${idx}`}
                          className={cn(
                            "gap-1 border-t border-border pt-2",
                            isTabletOrWide &&
                              "min-w-[240px] flex-1 basis-[48%]",
                          )}
                        >
                          <Text className="font-body-semibold text-[13px] text-foreground">
                            {g.term}
                          </Text>
                          <KeyValue
                            label={t("Original")}
                            value={g.presentInOriginal ? t("Yes") : t("No")}
                          />
                          <KeyValue
                            label={t("Enriched")}
                            value={g.presentInEnriched ? t("Yes") : t("No")}
                          />
                          <KeyValue
                            label={t("New Coverage")}
                            value={
                              g.newlyCoveredByEnrichment ? t("Yes") : t("No")
                            }
                          />
                          <KeyValue
                            label={t("Matched Aliases")}
                            value={
                              g.matchedAliases?.length
                                ? g.matchedAliases.join(", ")
                                : "—"
                            }
                          />
                        </View>
                      ))}
                    </View>
                  </Card>
                </View>
              ) : null}
            </View>

            {result.files.length > 1 ? (
              <Chips
                label={t("Files")}
                options={result.files.map((f, idx) => ({
                  value: String(idx),
                  label: f.fileName,
                }))}
                value={String(selectedFileIndex)}
                onChange={(val) => setSelectedFileIndex(Number(val))}
              />
            ) : null}

            {activeFile ? (
              <Card>
                <View className="flex-row items-center justify-between gap-item">
                  <Text className="font-body-semibold text-[14px] text-foreground">
                    {t("Object-Level Improvements ({{count}})", {
                      count: activeFile.objects.length,
                    })}
                  </Text>
                  <Btn
                    small
                    variant="secondary"
                    label={
                      showUnifiedDiff
                        ? t("Hide Unified Diff")
                        : t("Show Unified Diff")
                    }
                    onPress={() => setShowUnifiedDiff((prev) => !prev)}
                  />
                </View>

                {showUnifiedDiff ? (
                  <ScrollView
                    horizontal
                    className="max-h-96 rounded-md bg-muted p-3"
                  >
                    <Text className="font-mono text-[12px] leading-[18px] text-foreground">
                      {activeFile.unifiedDiff}
                    </Text>
                  </ScrollView>
                ) : null}
              </Card>
            ) : null}

            {isWide ? (
              (activeFile?.objects.length ?? 0) === 0 ? (
                emptyObjectContent
              ) : (
                <View className="flex-row flex-wrap gap-item">
                  {activeFile!.objects.map((obj) => (
                    <View
                      key={obj.key}
                      className="min-w-[340px] flex-1 basis-[48%]"
                    >
                      {renderObjectCard(obj)}
                    </View>
                  ))}
                </View>
              )
            ) : null}
          </>
        ) : null}
      </Screen>

      <Sheet
        visible={sheetOpen}
        title={t("Compare TMDL & Glossary")}
        onClose={() => setSheetOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={
                compare.isPending
                  ? t("Comparing...")
                  : t("Compare TMDL & Glossary")
              }
              loading={compare.isPending}
              disabled={!orgId || compare.isPending}
              onPress={() => compare.mutate()}
            />
          </View>
        }
      >
        {compare.error ? (
          <Banner tone="error">
            {errorMessage(compare.error, t("Failed to compare TMDL files."))}
          </Banner>
        ) : null}

        {savedDocs.length > 0 ? (
          <Chips
            label={t("Load Stored TMDL Document")}
            options={docChipOptions}
            value={selectedDocId}
            onChange={handleLoadSavedDocument}
          />
        ) : null}

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("TMDL File Name")}
              value={v.fileName}
              onChangeText={form.set("fileName")}
              placeholder="tables/FactOrders.tmdl"
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Semantic Model ID (Optional)")}
              value={v.semanticModelId}
              onChangeText={form.set("semanticModelId")}
              placeholder={t("model-id")}
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>

        <View
          className={cn(
            "gap-item",
            isWide ? "flex-row items-start" : "flex-col",
          )}
        >
          <View className={cn(isWide && "min-w-0 flex-1")}>
            <Field
              label={t("Original TMDL")}
              value={v.originalContent}
              onChangeText={form.set("originalContent")}
              multiline
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isWide && "min-w-0 flex-1")}>
            <Field
              label={t("AI-Enriched TMDL")}
              value={v.enrichedContent}
              onChangeText={form.set("enrichedContent")}
              multiline
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>

        <Field
          label={t("Glossary Terms ({{count}})", {
            count: parsedGlossary.length,
          })}
          value={v.glossaryText}
          onChangeText={form.set("glossaryText")}
          multiline
          mono
          autoCapitalize="none"
          autoCorrect={false}
          hint={t("Term | Definition | Synonym 1, Synonym 2")}
        />

        <Toggle
          label={t("Include unchanged TMDL objects in comparison output")}
          value={includeUnchanged}
          onChange={setIncludeUnchanged}
        />
      </Sheet>
    </>
  );
}
