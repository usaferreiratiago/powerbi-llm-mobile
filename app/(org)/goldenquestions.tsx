// Golden Questions: reference questions used to evaluate how well the AI answers from the semantic model.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
    Badge,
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
    Screen,
    SelectField,
    Sheet,
    SkeletonRows,
    StatusBadge,
} from "@/features/ui";
import { api, qk } from "@/lib/api";
import { pickTextFile, saveAndShare } from "@/lib/files";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import { splitList } from "@/lib/roles";
import { useOrg } from "@/lib/use-org";

type Priority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const PAGE_SIZES = ["5", "10", "20", "50"] as const;

interface GoldenQuestion {
  id: string;
  semanticModelId: string | null;
  category: string;
  question: string;
  expectedAnswerHint: string | null;
  targetTables: string[];
  targetMeasures: string[];
  tags: string[];
  priority: Priority;
  lastAiAnswer: string | null;
  lastAiProvider: string | null;
  lastAiEvaluatedAt: string | null;
  isActive: boolean;
}

const EMPTY = {
  category: "KPIs & Metrics",
  question: "",
  expectedAnswerHint: "",
  targetTables: "",
  targetMeasures: "",
  tags: "",
};

const SAMPLE_CSV = `category,question,expected_answer_hint,target_tables,target_measures,tags,priority
KPIs & Metrics,What is the year-over-year net revenue growth rate?,Compare current fiscal year net revenue against prior fiscal year,FactSales,NetRevenue,"kpi,revenue",HIGH
Operations & Trends,Which product categories have the highest return rate?,Rank categories by return ratio over total orders,FactOrders|DimProduct,ReturnRate,"operations,returns",MEDIUM
`;

export default function GoldenQuestionsScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canEdit } = useOrg();
  const base = `${orgPath(orgId)}/golden-questions`;

  const questions = useOrgQuery<GoldenQuestion[]>(orgId, "/golden-questions", {
    select: (raw) => asList<GoldenQuestion>(raw),
  });
  const models = useQuery({
    queryKey: qk.models(orgId, 1),
    queryFn: () => api.models(orgId, 1, 100),
    enabled: !!orgId,
  });

  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>("10");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<GoldenQuestion | null>(null);
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [semanticModelId, setSemanticModelId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [evalOpen, setEvalOpen] = useState(false);
  const [useAi, setUseAi] = useState(true);
  const [additionalContext, setAdditionalContext] = useState("");
  const form = useForm(EMPTY);
  const { setValues } = form;

  useEffect(() => {
    if (!open) return;
    setValues(
      editing
        ? {
            category: editing.category,
            question: editing.question,
            expectedAnswerHint: editing.expectedAnswerHint ?? "",
            targetTables: editing.targetTables.join(", "),
            targetMeasures: editing.targetMeasures.join(", "),
            tags: editing.tags.join(", "),
          }
        : EMPTY,
    );
    setPriority(editing?.priority ?? "MEDIUM");
    setSemanticModelId(editing?.semanticModelId ?? "");
    setIsActive(editing?.isActive ?? true);
  }, [open, editing, setValues]);

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/golden-questions"),
    });
  const v = form.values;

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        category: v.category.trim() || "General",
        question: v.question.trim(),
        expectedAnswerHint: v.expectedAnswerHint.trim() || null,
        targetTables: splitList(v.targetTables),
        targetMeasures: splitList(v.targetMeasures),
        tags: splitList(v.tags),
        priority,
        semanticModelId: semanticModelId || null,
        isActive,
      };
      return editing
        ? http<GoldenQuestion>("PATCH", `${base}/${enc(editing.id)}`, payload)
        : http<GoldenQuestion>("POST", base, payload);
    },
    onSuccess: () => {
      refresh();
      toast.show({
        message: editing
          ? t("Golden question updated.")
          : t("Golden question created."),
      });
      setOpen(false);
    },
  });

  const remove = useMutation({
    mutationFn: (item: GoldenQuestion) =>
      http<void>("DELETE", `${base}/${enc(item.id)}`),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Golden question deleted.") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const evaluate = useMutation({
    mutationFn: (item: GoldenQuestion) =>
      http<GoldenQuestion>("POST", `${base}/${enc(item.id)}/evaluate`, {
        useAi,
        ...(additionalContext.trim()
          ? { additionalContext: additionalContext.trim() }
          : {}),
      }),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Evaluation complete.") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const importCsv = useMutation({
    mutationFn: () =>
      http<{ importedCount: number }>("POST", `${base}/import-csv`, {
        csvContent: csvText,
      }),
    onSuccess: (result) => {
      refresh();
      toast.show({
        message: t("Imported {{count}} golden question(s) from CSV.", {
          count: result.importedCount,
        }),
      });
      setImportOpen(false);
      setCsvText("");
    },
  });

  const askRemove = async (item: GoldenQuestion) => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: item.question,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(item);
  };

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const items = questions.data ?? [];
    if (!needle) return items;
    return items.filter((item) =>
      [item.question, item.category, ...item.tags].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [questions.data, search]);

  const size = Number(pageSize);
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, pages);
  const visible = filtered.slice((safePage - 1) * size, safePage * size);
  const modelOptions = [
    { value: "", label: t("None") },
    ...(models.data?.items ?? []).map((model) => ({
      value: model.id,
      label: model.name,
    })),
  ];

  const startCreate = () => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <>
      <Screen<GoldenQuestion>
        title={t("Golden Questions")}
        description={t(
          "Reference questions used to check that AI answers stay accurate.",
        )}
        actions={
          canEdit
            ? [
                {
                  icon: { ios: "slider.horizontal.3", android: "tune" },
                  label: t("Evaluation settings"),
                  onPress: () => setEvalOpen(true),
                },
                {
                  icon: icons.upload,
                  label: t("Import CSV"),
                  onPress: () => setImportOpen(true),
                },
                {
                  icon: icons.plus,
                  label: t("New question"),
                  onPress: startCreate,
                },
              ]
            : []
        }
        refreshing={questions.isRefetching}
        onRefresh={() => void questions.refetch()}
        list={{
          data: visible,
          keyExtractor: (item) => item.id,
          renderItem: (item) => (
            <Card>
              <View className="flex-row flex-wrap items-center gap-stack">
                <Badge label={item.category} tone="info" />
                <StatusBadge status={item.priority} label={t(item.priority)} />
                {!item.isActive ? <Badge label={t("Inactive")} /> : null}
              </View>
              <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                {item.question}
              </Text>
              {item.expectedAnswerHint ? (
                <Body muted>{item.expectedAnswerHint}</Body>
              ) : null}
              {item.targetTables.length || item.targetMeasures.length ? (
                <Text className="font-mono text-[12px] leading-[18px] text-muted-foreground">
                  {[...item.targetTables, ...item.targetMeasures].join(" · ")}
                </Text>
              ) : null}
              {item.tags.length ? (
                <View className="flex-row flex-wrap gap-stack">
                  {item.tags.map((tag) => (
                    <Badge key={tag} label={tag} />
                  ))}
                </View>
              ) : null}
              {item.lastAiAnswer ? (
                <View className="gap-inline rounded-control bg-muted p-[12px]">
                  <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
                    {t("Last AI answer")}
                    {item.lastAiProvider
                      ? ` · ${item.lastAiProvider}`
                      : ""} ·{" "}
                    {formatDate(item.lastAiEvaluatedAt, i18n.language)}
                  </Text>
                  <Text
                    selectable
                    className="font-body text-[14px] leading-[20px] text-foreground"
                  >
                    {item.lastAiAnswer}
                  </Text>
                </View>
              ) : null}
              <View className="flex-row flex-wrap gap-stack">
                <Btn
                  small
                  variant="secondary"
                  label={t("Evaluate")}
                  icon={icons.play}
                  loading={
                    evaluate.isPending && evaluate.variables?.id === item.id
                  }
                  onPress={() => evaluate.mutate(item)}
                />
                {canEdit ? (
                  <Btn
                    small
                    variant="secondary"
                    label={t("Edit")}
                    icon={icons.edit}
                    onPress={() => {
                      setEditing(item);
                      setOpen(true);
                    }}
                  />
                ) : null}
                {canEdit ? (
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
          ),
          empty: questions.isLoading ? (
            <SkeletonRows />
          ) : questions.error ? undefined : (
            <EmptyState
              icon={icons.star}
              title={t("No golden questions")}
              hint={t(
                "Add the questions your business asks most, then evaluate the AI against them.",
              )}
              action={
                canEdit ? (
                  <Btn
                    label={t("New question")}
                    icon={icons.plus}
                    onPress={startCreate}
                  />
                ) : undefined
              }
            />
          ),
          footer:
            filtered.length > 0 ? (
              <View className="gap-item">
                <Chips
                  label={t("Per page:")}
                  options={PAGE_SIZES.map((value) => ({ value, label: value }))}
                  value={pageSize}
                  onChange={(value) => {
                    setPageSize(value);
                    setPage(1);
                  }}
                />
                {pages > 1 ? (
                  <View className="flex-row items-center justify-between gap-item">
                    <Btn
                      small
                      variant="secondary"
                      label={t("Previous")}
                      disabled={safePage <= 1}
                      onPress={() => setPage(safePage - 1)}
                    />
                    <Body muted>
                      {t("Page")} {safePage} / {pages}
                    </Body>
                    <Btn
                      small
                      variant="secondary"
                      label={t("Next")}
                      disabled={safePage >= pages}
                      onPress={() => setPage(safePage + 1)}
                    />
                  </View>
                ) : null}
              </View>
            ) : undefined,
        }}
      >
        {questions.error ? (
          <ErrorBox
            message={errorMessage(questions.error)}
            retryLabel={t("Retry")}
            onRetry={() => void questions.refetch()}
          />
        ) : null}
        <Field
          label={t("Search")}
          value={search}
          onChangeText={(value) => {
            setSearch(value);
            setPage(1);
          }}
          returnKeyType="search"
        />
      </Screen>

      <Sheet
        visible={open}
        title={editing ? t("Edit question") : t("New question")}
        onClose={() => setOpen(false)}
        footer={
          <Btn
            label={editing ? t("Save") : t("Create")}
            loading={save.isPending}
            disabled={!v.question.trim()}
            onPress={() => save.mutate()}
          />
        }
      >
        {save.error ? (
          <Banner tone="error">{errorMessage(save.error)}</Banner>
        ) : null}
        <Field
          label={t("Category")}
          value={v.category}
          onChangeText={form.set("category")}
          autoCapitalize="sentences"
        />
        <Field
          label={t("Question")}
          value={v.question}
          onChangeText={form.set("question")}
          area
          autoCapitalize="sentences"
        />
        <Field
          label={t("Expected answer hint")}
          value={v.expectedAnswerHint}
          onChangeText={form.set("expectedAnswerHint")}
          area
          autoCapitalize="sentences"
        />
        <Field
          label={t("Target tables")}
          value={v.targetTables}
          onChangeText={form.set("targetTables")}
          mono
          hint={t("Comma-separated")}
        />
        <Field
          label={t("Target measures")}
          value={v.targetMeasures}
          onChangeText={form.set("targetMeasures")}
          mono
          hint={t("Comma-separated")}
        />
        <Field
          label={t("Tags")}
          value={v.tags}
          onChangeText={form.set("tags")}
          hint={t("Comma-separated")}
        />
        <Chips
          label={t("Priority")}
          options={PRIORITIES.map((value) => ({ value, label: t(value) }))}
          value={priority}
          onChange={setPriority}
        />
        <SelectField
          label={t("Semantic model")}
          options={modelOptions}
          value={semanticModelId}
          onChange={setSemanticModelId}
          placeholder={t("None")}
        />
        <Toggle label={t("Active")} value={isActive} onChange={setIsActive} />
      </Sheet>

      <Sheet
        visible={importOpen}
        title={t("Import CSV")}
        onClose={() => setImportOpen(false)}
        footer={
          <Btn
            label={t("Import")}
            loading={importCsv.isPending}
            disabled={!csvText.trim()}
            onPress={() => importCsv.mutate()}
          />
        }
      >
        {importCsv.error ? (
          <Banner tone="error">{errorMessage(importCsv.error)}</Banner>
        ) : null}
        <Btn
          variant="secondary"
          label={t("Choose file")}
          icon={icons.upload}
          onPress={() =>
            void pickTextFile()
              .then((file) => file && setCsvText(file.text))
              .catch(() =>
                toast.show({ message: t("That file could not be read.") }),
              )
          }
        />
        <Btn
          variant="ghost"
          label={t("Download sample CSV")}
          icon={icons.share}
          onPress={() =>
            void saveAndShare(
              "golden-questions-sample.csv",
              SAMPLE_CSV,
              "text/csv",
            ).catch(() =>
              toast.show({ message: t("The file could not be shared.") }),
            )
          }
        />
        <Field
          label={t("CSV content")}
          value={csvText}
          onChangeText={setCsvText}
          area
          mono
          autoCorrect={false}
        />
      </Sheet>

      <Sheet
        visible={evalOpen}
        title={t("Evaluation settings")}
        onClose={() => setEvalOpen(false)}
      >
        <Toggle
          label={t("Use AI for evaluation")}
          value={useAi}
          onChange={setUseAi}
        />
        <Field
          label={t("Additional context")}
          value={additionalContext}
          onChangeText={setAdditionalContext}
          area
          autoCapitalize="sentences"
        />
      </Sheet>
    </>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
