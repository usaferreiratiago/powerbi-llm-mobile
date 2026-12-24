// TMDL Documents: upload, enrich with AI, sync terms to Glossary, inspect, and delete TMDL files.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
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

import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Body,
  Btn,
  Card,
  confirm,
  EmptyState,
  ErrorBox,
  Field,
  formatDate,
  icons,
  KeyValue,
  Screen,
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { qk, type GlossaryTerm } from "@/lib/api";
import { asList, enc, errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type TmdlStatus = "RAW" | "ENRICHED" | "FAILED";

interface TmdlDocument {
  id: string;
  organizationId: string;
  semanticModelId?: string | null;
  name: string;
  tableName?: string | null;
  status: TmdlStatus;
  rawContent: string;
  enrichedContent?: string | null;
  errorMessage?: string | null;
  createdGlossaryTermsCount?: number;
  createdAt: string;
  updatedAt?: string;
}

interface EnrichTmdlResponse {
  document?: TmdlDocument;
  syncedGlossaryTerms?: GlossaryTerm[];
  createdGlossaryTerms?: GlossaryTerm[];
  createdGlossaryTermsCount?: number;
}

const SAMPLE_TMDL = `table DimCustomer
\tdescription: Customer dimension table
\tcolumn CustomerKey
\t\tdataType: int64
\t\tisKey
\tmeasure TotalCustomers = DISTINCTCOUNT(DimCustomer[CustomerKey])`;

const INITIAL_FORM = {
  name: "DimCustomer.tmdl",
  tableName: "DimCustomer",
  rawContent: SAMPLE_TMDL,
};

const MAX_TMDL_CHARS = 512_000;

function isTmdlFileName(name: string): boolean {
  return name.trim().toLowerCase().endsWith(".tmdl");
}

function deriveTableName(fileName: string): string {
  return fileName
    .replace(/^.*[\\/]/, "")
    .replace(/\.tmdl$/i, "")
    .trim();
}

function normalizeEnrichResponse(
  raw: EnrichTmdlResponse | TmdlDocument,
  fallbackDoc: TmdlDocument,
): { document: TmdlDocument; syncedTerms: GlossaryTerm[] } {
  const doc =
    "document" in raw && raw.document ? raw.document : (raw as TmdlDocument);

  const mergedDoc: TmdlDocument = {
    ...fallbackDoc,
    ...doc,
    id: doc?.id || fallbackDoc.id,
    organizationId: doc?.organizationId || fallbackDoc.organizationId,
    name: doc?.name || fallbackDoc.name,
    rawContent: doc?.rawContent ?? fallbackDoc.rawContent,
    enrichedContent: doc?.enrichedContent ?? fallbackDoc.enrichedContent,
    status: doc?.status ?? fallbackDoc.status,
  };

  const terms =
    ("syncedGlossaryTerms" in raw && Array.isArray(raw.syncedGlossaryTerms)
      ? raw.syncedGlossaryTerms
      : undefined) ??
    ("createdGlossaryTerms" in raw && Array.isArray(raw.createdGlossaryTerms)
      ? raw.createdGlossaryTerms
      : undefined) ??
    [];

  return { document: mergedDoc, syncedTerms: terms };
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

export default function TmdlScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const docsQuery = useOrgQuery<TmdlDocument[]>(orgId, "/tmdl", {
    enabled: Boolean(orgId),
    select: (raw) => asList<TmdlDocument>(raw),
  });

  const docs = useMemo(
    () => (Array.isArray(docsQuery.data) ? docsQuery.data : []),
    [docsQuery.data],
  );

  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [inspectDoc, setInspectDoc] = useState<TmdlDocument | null>(null);
  const [lastSyncedTerms, setLastSyncedTerms] = useState<GlossaryTerm[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const form = useForm(INITIAL_FORM);
  const { setValues } = form;
  const v = form.values;

  useEffect(() => {
    setSearch("");
    setUploadOpen(false);
    setInspectDoc(null);
    setLastSyncedTerms([]);
    setUploadError(null);
  }, [orgId]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (doc) =>
        doc.name.toLowerCase().includes(q) ||
        (doc.tableName ?? "").toLowerCase().includes(q) ||
        doc.status.toLowerCase().includes(q),
    );
  }, [docs, search]);

  const refreshDocs = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/tmdl"),
    });
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/glossary"),
    });
  };

  const pickTmdlFile = async () => {
    setUploadError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const fileName = asset.name || "model.tmdl";

      if (!isTmdlFileName(fileName)) {
        setUploadError(t("Only .tmdl files are supported."));
        return;
      }

      const response = await fetch(asset.uri);
      if (!response.ok) {
        setUploadError(t("Unable to read selected file."));
        return;
      }
      const text = await response.text();
      if (!text.trim()) {
        setUploadError(t("Selected .tmdl file is empty."));
        return;
      }
      if (text.length > MAX_TMDL_CHARS) {
        setUploadError(
          t("Selected .tmdl file exceeds the maximum allowed size."),
        );
        return;
      }

      setValues({
        name: fileName,
        tableName: deriveTableName(fileName),
        rawContent: text,
      });
    } catch (err) {
      setUploadError(errorMessage(err, t("Unable to read selected file.")));
    }
  };

  const uploadDoc = useMutation({
    mutationFn: () => {
      if (!orgId) {
        throw new Error(t("Select an organization before uploading."));
      }
      const fileName = v.name.trim() || "model.tmdl";
      if (!isTmdlFileName(fileName)) {
        throw new Error(t("Only .tmdl files are supported."));
      }
      if (!v.rawContent.trim()) {
        throw new Error(t("TMDL content is required."));
      }
      if (v.rawContent.length > MAX_TMDL_CHARS) {
        throw new Error(t("TMDL content exceeds the maximum allowed size."));
      }

      return http<TmdlDocument>("POST", `/organizations/${enc(orgId)}/tmdl`, {
        organizationId: orgId,
        name: fileName,
        tableName: v.tableName.trim() || deriveTableName(fileName) || null,
        rawContent: v.rawContent,
      });
    },
    onSuccess: (created) => {
      refreshDocs();
      setUploadError(null);
      setUploadOpen(false);
      toast.show({
        message: t('Uploaded "{{name}}".', { name: created.name }),
      });
    },
    onError: (err) => {
      setUploadError(errorMessage(err, t("Failed to upload TMDL document.")));
    },
  });

  const enrichDoc = useMutation({
    mutationFn: async (doc: TmdlDocument) => {
      if (!orgId) {
        throw new Error(t("Select an organization before enriching."));
      }
      const raw = await http<EnrichTmdlResponse | TmdlDocument>(
        "POST",
        `/organizations/${enc(orgId)}/tmdl/${enc(doc.id)}/enrich`,
        {},
      );
      return normalizeEnrichResponse(raw, doc);
    },
    onSuccess: ({ document, syncedTerms }) => {
      refreshDocs();
      setLastSyncedTerms(syncedTerms);
      setInspectDoc((current) =>
        current?.id === document.id ? document : current,
      );
      toast.show({
        message:
          syncedTerms.length > 0
            ? t('Enriched "{{name}}" and synced {{count}} glossary term(s).', {
                name: document.name,
                count: syncedTerms.length,
              })
            : t('Enriched "{{name}}".', { name: document.name }),
      });
    },
    onError: (err) => {
      toast.show({
        message: errorMessage(err, t("Failed to enrich TMDL document.")),
      });
    },
  });

  const deleteDoc = useMutation({
    mutationFn: (doc: TmdlDocument) => {
      if (!orgId) {
        throw new Error(t("Select an organization before deleting."));
      }
      return http<void>(
        "DELETE",
        `/organizations/${enc(orgId)}/tmdl/${enc(doc.id)}`,
      );
    },
    onSuccess: (_data, doc) => {
      refreshDocs();
      setInspectDoc((current) => (current?.id === doc.id ? null : current));
      toast.show({
        message: t('Deleted "{{name}}".', { name: doc.name }),
      });
    },
    onError: (err) => {
      toast.show({
        message: errorMessage(err, t("Failed to delete TMDL document.")),
      });
    },
  });

  const askDelete = async (doc: TmdlDocument) => {
    const confirmed = await confirm({
      title: t("Delete TMDL Document"),
      message: t('Delete "{{name}}"? This action cannot be undone.', {
        name: doc.name,
      }),
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) {
      deleteDoc.mutate(doc);
    }
  };

  const openUploadSheet = () => {
    uploadDoc.reset();
    setUploadError(null);
    setUploadOpen(true);
  };

  const renderDocCard = (doc: TmdlDocument) => (
    <Card>
      <View className="flex-row items-start justify-between gap-item">
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className="font-body-semibold text-[16px] leading-[22px] text-foreground"
          >
            {doc.name}
          </Text>
          {doc.tableName ? (
            <Text
              numberOfLines={1}
              className="font-mono text-[12px] text-muted-foreground"
            >
              {doc.tableName}
            </Text>
          ) : null}
        </View>
        <StatusBadge status={doc.status} label={t(doc.status)} />
      </View>

      {doc.errorMessage ? (
        <Banner tone="error">{doc.errorMessage}</Banner>
      ) : null}

      <KeyValue
        label={t("Created")}
        value={formatDate(doc.createdAt, i18n.language)}
      />

      <View className="flex-row flex-wrap gap-stack">
        <Btn
          small
          variant="secondary"
          label={t("Inspect")}
          onPress={() => setInspectDoc(doc)}
        />
        <Btn
          small
          label={
            doc.status === "ENRICHED"
              ? t("Re-enrich with AI")
              : t("Enrich with AI")
          }
          loading={enrichDoc.isPending && enrichDoc.variables?.id === doc.id}
          disabled={enrichDoc.isPending}
          onPress={() => enrichDoc.mutate(doc)}
        />
        {canAdmin ? (
          <Btn
            small
            variant="ghost"
            label={t("Delete")}
            icon={icons.trash}
            loading={deleteDoc.isPending && deleteDoc.variables?.id === doc.id}
            disabled={deleteDoc.isPending}
            onPress={() => void askDelete(doc)}
          />
        ) : null}
      </View>
    </Card>
  );

  const emptyContent = docsQuery.isLoading ? (
    <SkeletonRows />
  ) : docsQuery.error ? undefined : (
    <EmptyState
      icon={icons.key}
      title={t("No TMDL documents yet")}
      hint={t(
        "Upload a .tmdl file to start AI enrichment and Glossary synchronization.",
      )}
      action={
        <Btn
          label={t("Upload .tmdl")}
          icon={icons.plus}
          onPress={openUploadSheet}
        />
      }
    />
  );

  return (
    <>
      <Screen<TmdlDocument>
        title={t("TMDL Documents")}
        description={t(
          "Upload .tmdl files, enrich descriptions and annotations with AI, and automatically sync new business terms to the Glossary.",
        )}
        actions={[
          {
            icon: icons.plus,
            label: t("Upload .tmdl"),
            onPress: openUploadSheet,
          },
        ]}
        refreshing={docsQuery.isRefetching}
        onRefresh={() => void docsQuery.refetch()}
        list={
          isWide
            ? undefined
            : {
                data: filteredDocs,
                keyExtractor: (doc) => doc.id,
                renderItem: renderDocCard,
                empty: emptyContent,
              }
        }
      >
        <Field
          label={t("Search")}
          value={search}
          onChangeText={setSearch}
          placeholder={t("Search by file name, table, or status...")}
          autoCapitalize="none"
          autoCorrect={false}
        />

        {docsQuery.error ? (
          <ErrorBox
            message={errorMessage(
              docsQuery.error,
              t("Failed to load TMDL documents."),
            )}
            retryLabel={t("Retry")}
            onRetry={() => void docsQuery.refetch()}
          />
        ) : null}

        {lastSyncedTerms.length > 0 ? (
          <Banner tone="success">
            {[
              t("Added {{count}} new term(s) to the organization Glossary:", {
                count: lastSyncedTerms.length,
              }),
              ...lastSyncedTerms.map(
                (term) => `• ${term.term}: ${term.definition}`,
              ),
            ].join("\n")}
          </Banner>
        ) : null}

        {isWide ? (
          filteredDocs.length === 0 ? (
            emptyContent
          ) : (
            <View className="flex-row flex-wrap gap-item">
              {filteredDocs.map((doc) => (
                <View key={doc.id} className="min-w-[340px] flex-1 basis-[48%]">
                  {renderDocCard(doc)}
                </View>
              ))}
            </View>
          )
        ) : null}
      </Screen>

      {/* Upload .tmdl Sheet */}
      <SafeSheet
        visible={uploadOpen}
        title={t("Upload TMDL Document")}
        onClose={() => setUploadOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Upload")}
              loading={uploadDoc.isPending}
              disabled={!orgId || !v.name.trim() || !v.rawContent.trim()}
              onPress={() => uploadDoc.mutate()}
            />
          </View>
        }
      >
        {uploadError ? <Banner tone="error">{uploadError}</Banner> : null}

        <View
          className={cn(
            "gap-stack",
            isTabletOrWide && "flex-row items-center justify-between",
          )}
        >
          <Btn
            small
            variant="secondary"
            label={t("Choose .tmdl file")}
            onPress={() => void pickTmdlFile()}
          />
          <Body muted>
            {t(
              "Only .tmdl files are accepted. After upload, run AI enrichment to generate descriptions and sync Glossary terms.",
            )}
          </Body>
        </View>
        {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("File Name (.tmdl)")}
              value={v.name}
              onChangeText={(text) => {
                setUploadError(null);
                form.set("name")(text);
              }}
              placeholder="DimCustomer.tmdl"
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Table Name (Optional)")}
              value={v.tableName}
              onChangeText={form.set("tableName")}
              placeholder="DimCustomer"
              mono
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>

        <Field
          label={t("TMDL Content")}
          value={v.rawContent}
          onChangeText={(text) => {
            setUploadError(null);
            form.set("rawContent")(text);
          }}
          multiline
          mono
          autoCapitalize="none"
          autoCorrect={false}
        />
      </SafeSheet>

      {/* Inspect TMDL Sheet */}
      <SafeSheet
        visible={inspectDoc !== null}
        title={inspectDoc ? inspectDoc.name : t("Inspect TMDL")}
        onClose={() => setInspectDoc(null)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            {inspectDoc ? (
              <Btn
                label={
                  inspectDoc.status === "ENRICHED"
                    ? t("Re-enrich with AI")
                    : t("Enrich with AI")
                }
                loading={
                  enrichDoc.isPending &&
                  enrichDoc.variables?.id === inspectDoc.id
                }
                disabled={enrichDoc.isPending}
                onPress={() => enrichDoc.mutate(inspectDoc)}
              />
            ) : null}
            <Btn
              variant="secondary"
              label={t("Close")}
              onPress={() => setInspectDoc(null)}
            />
          </View>
        }
      >
        {inspectDoc ? (
          <>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <KeyValue
                  label={t("Status")}
                  value={
                    <StatusBadge
                      status={inspectDoc.status}
                      label={t(inspectDoc.status)}
                    />
                  }
                />
              </View>
              {inspectDoc.tableName ? (
                <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                  <KeyValue
                    label={t("Table")}
                    value={inspectDoc.tableName}
                    mono
                  />
                </View>
              ) : null}
            </View>

            <View
              className={cn(
                "gap-item",
                isWide ? "flex-row items-start" : "flex-col",
              )}
            >
              <View
                className={cn(isWide ? "min-w-0 flex-1 gap-1.5" : "gap-1.5")}
              >
                <Text className="font-body-semibold text-[13px] text-foreground">
                  {t("Original TMDL")}
                </Text>
                <ScrollView
                  horizontal
                  className="max-h-60 rounded-md bg-muted p-3"
                >
                  <Text className="font-mono text-[12px] leading-[18px] text-foreground">
                    {inspectDoc.rawContent}
                  </Text>
                </ScrollView>
              </View>

              <View
                className={cn(isWide ? "min-w-0 flex-1 gap-1.5" : "gap-1.5")}
              >
                <Text className="font-body-semibold text-[13px] text-foreground">
                  {t("AI-Enriched TMDL")}
                </Text>
                <ScrollView
                  horizontal
                  className="max-h-60 rounded-md bg-muted p-3"
                >
                  <Text className="font-mono text-[12px] leading-[18px] text-foreground">
                    {inspectDoc.enrichedContent ??
                      t(
                        "Not enriched yet. Run AI enrichment to generate output.",
                      )}
                  </Text>
                </ScrollView>
              </View>
            </View>
          </>
        ) : null}
      </SafeSheet>
    </>
  );
}
