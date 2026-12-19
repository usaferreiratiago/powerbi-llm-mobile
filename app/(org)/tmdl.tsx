// TMDL: store raw Power BI TMDL definitions, enrich with AI/glossary, and inspect versions.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
    Banner,
    Body,
    Btn,
    Card,
    Chips,
    confirm,
    EmptyState,
    ErrorBox,
    Field,
    formatDate,
    icons,
    KeyValue,
    Screen,
    Sheet,
    SkeletonRows,
    StatusBadge,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

type AiProviderOption = "" | "CLAUDE" | "GEMINI" | "OPENAI" | "DEEPSEEK";
type ContentTab = "enriched" | "raw";

interface CreatedGlossaryTermSummary {
  id: string;
  term: string;
  definition: string;
  synonyms: string[];
}

interface TmdlDocument {
  id: string;
  organizationId: string;
  semanticModelId: string | null;
  name: string;
  tableName: string | null;
  rawContent: string;
  enrichedContent: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  createdGlossaryTermsCount?: number;
  createdGlossaryTerms?: CreatedGlossaryTermSummary[];
}

interface GlossaryTerm {
  id: string;
  organizationId?: string;
  term: string;
  definition: string;
  synonyms: string[];
}

const LIMITS = {
  name: 200,
  rawContent: 250_000,
  enrichmentStatus: 120,
  instructions: 4000,
} as const;

const SAMPLE_TMDL = `table Product
\tlineageTag: 1ed64474-25aa-466b-9ede-68352ee31535

\tcolumn Product_cod
\t\tdataType: string
\t\tlineageTag: d6373dc1-e8e2-4586-b235-316816de138c
\t\tsummarizeBy: none
\t\tsourceColumn: Product_cod

\tcolumn Prodcut_ytd_cod
\t\tdataType: string
\t\tlineageTag: 2ea6e2a0-2311-4706-bc2f-6499a46ba740
\t\tsummarizeBy: none
\t\tsourceColumn: Prodcut_ytd_cod`;

const EMPTY_CREATE = {
  name: "",
  rawContent: "",
};

const EMPTY_ENRICH = {
  enrichmentStatus: "Enriched - AI + Glossary",
  instructions: "",
};

export default function TmdlScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/tmdl`;

  const docsQuery = useOrgQuery<TmdlDocument[]>(orgId, "/tmdl", {
    select: (raw) => asList<TmdlDocument>(raw),
  });

  const glossaryQuery = useOrgQuery<GlossaryTerm[]>(orgId, "/glossary", {
    select: (raw) => asList<GlossaryTerm>(raw),
  });

  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ContentTab>("enriched");
  const [lastSyncedTerms, setLastSyncedTerms] = useState<
    CreatedGlossaryTermSummary[]
  >([]);

  // Create / store raw TMDL sheet
  const [createOpen, setCreateOpen] = useState(false);
  const createForm = useForm(EMPTY_CREATE);
  const { setValues: setCreateValues } = createForm;
  const cv = createForm.values;

  // Enrich TMDL sheet
  const [enrichOpen, setEnrichOpen] = useState(false);
  const [providerOverride, setProviderOverride] =
    useState<AiProviderOption>("");
  const [useAi, setUseAi] = useState(true);
  const [syncToGlossary, setSyncToGlossary] = useState(true);
  const enrichForm = useForm(EMPTY_ENRICH);
  const { setValues: setEnrichValues } = enrichForm;
  const ev = enrichForm.values;

  const documents = docsQuery.data ?? [];
  const glossaryCount = glossaryQuery.data?.length ?? 0;

  useEffect(() => {
    if (documents.length === 0) {
      setSelectedDocId(null);
      return;
    }
    setSelectedDocId((prev) =>
      prev && documents.some((d) => d.id === prev) ? prev : documents[0].id,
    );
  }, [documents]);

  useEffect(() => {
    if (!createOpen) return;
    setCreateValues(EMPTY_CREATE);
  }, [createOpen, setCreateValues]);

  useEffect(() => {
    if (!enrichOpen) return;
    setProviderOverride("");
    setUseAi(true);
    setSyncToGlossary(true);
    setEnrichValues({
      enrichmentStatus: t("Enriched - AI + Glossary"),
      instructions: "",
    });
  }, [enrichOpen, setEnrichValues, t]);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId],
  );

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/tmdl"),
    });
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/glossary"),
    });
  };

  const storeRaw = useMutation({
    mutationFn: () =>
      http<TmdlDocument>("POST", base, {
        name: cv.name.trim(),
        rawContent: cv.rawContent.trim(),
      }),
    onSuccess: (created) => {
      refresh();
      setSelectedDocId(created.id);
      setActiveTab("raw");
      setLastSyncedTerms([]);
      setCreateOpen(false);
      toast.show({
        message: t('Stored original TMDL "{{name}}".', { name: created.name }),
      });
    },
  });

  const enrich = useMutation({
    mutationFn: () => {
      if (!selectedDoc) {
        throw new Error(t("Select a TMDL document to enrich."));
      }
      return http<TmdlDocument>(
        "POST",
        `${base}/${enc(selectedDoc.id)}/enrich`,
        {
          ...(providerOverride ? { provider: providerOverride } : {}),
          useAi,
          syncToGlossary: useAi ? syncToGlossary : false,
          enrichmentStatus:
            ev.enrichmentStatus.trim() || t("Enriched - AI + Glossary"),
          ...(ev.instructions.trim()
            ? { instructions: ev.instructions.trim() }
            : {}),
        },
      );
    },
    onSuccess: (updated) => {
      refresh();
      const newlyCreated = Array.isArray(updated.createdGlossaryTerms)
        ? updated.createdGlossaryTerms
        : [];
      setLastSyncedTerms(newlyCreated);
      setActiveTab("enriched");
      setEnrichOpen(false);
      toast.show({
        message:
          newlyCreated.length > 0
            ? t(
                'Enriched "{{name}}" and added {{count}} new term(s) to Glossary.',
                { name: updated.name, count: newlyCreated.length },
              )
            : t('Enriched "{{name}}" with AI & Glossary.', {
                name: updated.name,
              }),
      });
    },
  });

  const remove = useMutation({
    mutationFn: (doc: TmdlDocument) =>
      http<void>("DELETE", `${base}/${enc(doc.id)}`),
    onSuccess: (_data, doc) => {
      refresh();
      if (selectedDocId === doc.id) {
        setSelectedDocId(null);
        setLastSyncedTerms([]);
      }
      toast.show({ message: t('Deleted "{{name}}".', { name: doc.name }) });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const askRemove = async (doc: TmdlDocument) => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: doc.name,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(doc);
  };

  const previewContent =
    activeTab === "enriched"
      ? (selectedDoc?.enrichedContent ?? null)
      : (selectedDoc?.rawContent ?? null);

  return (
    <>
      <Screen<TmdlDocument>
        title={t("Power BI TMDL Storage & Enrichment")}
        description={t(
          "Store original unannotated Power BI TMDL definitions, enrich them using your organization glossary and AI, and automatically register newly discovered terms into the Glossary database.",
        )}
        actions={[
          {
            icon: icons.plus,
            label: t("Store original TMDL"),
            onPress: () => setCreateOpen(true),
          },
        ]}
        refreshing={docsQuery.isRefetching || glossaryQuery.isRefetching}
        onRefresh={() => {
          void docsQuery.refetch();
          void glossaryQuery.refetch();
        }}
        list={{
          data: documents,
          keyExtractor: (item) => item.id,
          renderItem: (item) => {
            const isSelected = item.id === selectedDoc?.id;
            return (
              <Card>
                <View className="flex-row items-start gap-item">
                  <View className="flex-1">
                    <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                      {item.name}
                    </Text>
                    {item.tableName ? (
                      <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
                        {t("table {{tableName}}", {
                          tableName: item.tableName,
                        })}
                      </Text>
                    ) : null}
                  </View>
                  <StatusBadge status={item.status} label={t(item.status)} />
                </View>

                {item.updatedAt ? (
                  <KeyValue
                    label={t("Updated")}
                    value={formatDate(item.updatedAt, i18n.language)}
                  />
                ) : null}

                <View className="flex-row flex-wrap gap-stack">
                  <Btn
                    small
                    variant={isSelected ? "primary" : "secondary"}
                    label={isSelected ? t("Selected") : t("Inspect")}
                    onPress={() => {
                      setSelectedDocId(item.id);
                      setLastSyncedTerms([]);
                    }}
                  />
                  <Btn
                    small
                    variant="secondary"
                    label={t("Enrich TMDL")}
                    icon={icons.play}
                    onPress={() => {
                      setSelectedDocId(item.id);
                      setEnrichOpen(true);
                    }}
                  />
                  {canAdmin ? (
                    <Btn
                      small
                      variant="ghost"
                      label={t("Delete")}
                      icon={icons.trash}
                      onPress={() => void askRemove(item)}
                    />
                  ) : null}
                </View>
              </Card>
            );
          },
          empty: docsQuery.isLoading ? (
            <SkeletonRows />
          ) : docsQuery.error ? undefined : (
            <EmptyState
              icon={icons.layers ?? icons.key}
              title={t("No TMDL documents stored yet.")}
              hint={t(
                "Saved unmodified as the source of truth before applying glossary and AI annotations.",
              )}
              action={
                <Btn
                  label={t("Store original TMDL")}
                  icon={icons.plus}
                  onPress={() => setCreateOpen(true)}
                />
              }
            />
          ),
        }}
      >
        <Card>
          <KeyValue
            label={t("Glossary Terms Loaded")}
            value={String(glossaryCount)}
          />
        </Card>

        {docsQuery.error ? (
          <ErrorBox
            message={errorMessage(docsQuery.error)}
            retryLabel={t("Try again")}
            onRetry={() => void docsQuery.refetch()}
          />
        ) : null}

        {lastSyncedTerms.length > 0 ? (
          <Banner tone="success">
            {t("Added {{count}} new term(s) to the organization Glossary:", {
              count: lastSyncedTerms.length,
            })}
            {"\n"}
            {lastSyncedTerms
              .map((term) => `• ${term.term}: ${term.definition}`)
              .join("\n")}
          </Banner>
        ) : null}

        {selectedDoc ? (
          <Card>
            <View className="flex-row items-start justify-between gap-item">
              <View className="flex-1">
                <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                  {t("Enrich: {{name}}", { name: selectedDoc.name })}
                </Text>
                <Body muted>
                  {t(
                    "Merges glossary terms, definitions, and synonyms with AI annotations and persists new terms into the Glossary.",
                  )}
                </Body>
              </View>
              <Btn
                small
                label={t("Enrich TMDL")}
                icon={icons.play}
                onPress={() => setEnrichOpen(true)}
              />
            </View>

            <Chips
              label={t("Content view")}
              options={[
                { value: "enriched" as ContentTab, label: t("Enriched TMDL") },
                { value: "raw" as ContentTab, label: t("Original Raw TMDL") },
              ]}
              value={activeTab}
              onChange={setActiveTab}
            />

            {previewContent ? (
              <ScrollView
                horizontal
                className="max-h-96 rounded-md bg-muted p-3"
              >
                <Text className="font-mono text-[12px] leading-[18px] text-foreground">
                  {previewContent}
                </Text>
              </ScrollView>
            ) : (
              <Body muted>
                {t(
                  "This TMDL document has not been enriched yet. Click Enrich TMDL above to generate annotations from your glossary and AI provider.",
                )}
              </Body>
            )}
          </Card>
        ) : null}
      </Screen>

      {/* Store Original Raw TMDL Sheet */}
      <Sheet
        visible={createOpen}
        title={t("Store Original Raw TMDL (Power BI Export)")}
        onClose={() => setCreateOpen(false)}
        footer={
          <Btn
            label={t("Store original TMDL")}
            loading={storeRaw.isPending}
            disabled={!cv.name.trim() || !cv.rawContent.trim()}
            onPress={() => storeRaw.mutate()}
          />
        }
      >
        {storeRaw.error ? (
          <Banner tone="error">
            {errorMessage(
              storeRaw.error,
              t("An unexpected error occurred while storing TMDL."),
            )}
          </Banner>
        ) : null}

        <Btn
          small
          variant="secondary"
          label={t("Load sample TMDL")}
          onPress={() => {
            setCreateValues({
              name: "Product.tmdl",
              rawContent: SAMPLE_TMDL,
            });
          }}
        />

        <Field
          label={t("Document Name *")}
          value={cv.name}
          onChangeText={createForm.set("name")}
          placeholder={t("e.g. Product.tmdl")}
          maxLength={LIMITS.name}
          autoCorrect={false}
        />

        <Field
          label={t("Original Raw TMDL Content *")}
          value={cv.rawContent}
          onChangeText={createForm.set("rawContent")}
          placeholder={t(
            "Paste unannotated Power BI TMDL table/measure/column definition...",
          )}
          multiline
          mono
          maxLength={LIMITS.rawContent}
        />

        <Body muted>
          {t(
            "Saved unmodified as the source of truth before applying glossary and AI annotations.",
          )}
        </Body>
      </Sheet>

      {/* Enrich TMDL Sheet */}
      <Sheet
        visible={enrichOpen}
        title={
          selectedDoc
            ? t("Enrich: {{name}}", { name: selectedDoc.name })
            : t("Enrich TMDL")
        }
        onClose={() => setEnrichOpen(false)}
        footer={
          <Btn
            label={t("Enrich TMDL")}
            loading={enrich.isPending}
            disabled={!selectedDoc}
            onPress={() => enrich.mutate()}
          />
        }
      >
        {enrich.error ? (
          <Banner tone="error">
            {errorMessage(
              enrich.error,
              t("An unexpected error occurred during TMDL enrichment."),
            )}
          </Banner>
        ) : null}

        <Chips
          label={t("AI Provider Override")}
          options={[
            { value: "" as AiProviderOption, label: t("Active Org Default") },
            {
              value: "CLAUDE" as AiProviderOption,
              label: t("Claude (Anthropic)"),
            },
            {
              value: "GEMINI" as AiProviderOption,
              label: t("Gemini (Google)"),
            },
            { value: "OPENAI" as AiProviderOption, label: t("OpenAI") },
            { value: "DEEPSEEK" as AiProviderOption, label: t("DeepSeek") },
          ]}
          value={providerOverride}
          onChange={setProviderOverride}
        />

        <Field
          label={t("Enrichment Status Label")}
          value={ev.enrichmentStatus}
          onChangeText={enrichForm.set("enrichmentStatus")}
          maxLength={LIMITS.enrichmentStatus}
        />

        <Toggle
          label={t("Include AI model annotations")}
          value={useAi}
          onChange={(next) => {
            setUseAi(next);
            if (!next) setSyncToGlossary(false);
          }}
        />

        <Toggle
          label={t("Save new AI terms to Glossary")}
          value={useAi && syncToGlossary}
          onChange={setSyncToGlossary}
        />

        <Field
          label={t("Optional Enrichment Instructions")}
          value={ev.instructions}
          onChangeText={enrichForm.set("instructions")}
          placeholder={t(
            "e.g. Mark internal keys as restricted and keep descriptions concise.",
          )}
          multiline
          maxLength={LIMITS.instructions}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
