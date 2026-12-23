// Glossary: business terms, definitions and synonyms that feed the LLM context.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  confirm,
  EmptyState,
  ErrorBox,
  Field,
  icons,
  Screen,
  Sheet,
  SkeletonRows,
} from "@/features/ui";
import { api, qk, type GlossaryTerm } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { splitList } from "@/lib/roles";
import { useOrg } from "@/lib/use-org";

function normalizeSynonyms(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return splitList(raw);
  }
  return [];
}

export default function GlossaryScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canEdit } = useOrg();

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<GlossaryTerm | null>(null);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [definition, setDefinition] = useState("");
  const [synonyms, setSynonyms] = useState("");

  const glossary = useQuery({
    queryKey: qk.glossary(orgId),
    queryFn: () => api.glossary(orgId),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    retry: 1,
  });

  useEffect(() => {
    if (!open) return;
    setTerm(editing?.term ?? "");
    setDefinition(editing?.definition ?? "");
    setSynonyms(normalizeSynonyms(editing?.synonyms).join(", "));
  }, [open, editing]);

  const normalizedSearch = search.trim().toLowerCase();

  const filtered = useMemo(() => {
    const items = Array.isArray(glossary.data) ? glossary.data : [];
    if (!normalizedSearch) return items;
    return items.filter((item) => {
      const syns = normalizeSynonyms(item.synonyms);
      return (
        item.term.toLowerCase().includes(normalizedSearch) ||
        item.definition.toLowerCase().includes(normalizedSearch) ||
        syns.some((synonym) => synonym.toLowerCase().includes(normalizedSearch))
      );
    });
  }, [glossary.data, normalizedSearch]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: qk.glossary(orgId) });
  };

  const save = useMutation({
    mutationFn: () => {
      const body = {
        term: term.trim(),
        definition: definition.trim(),
        synonyms: splitList(synonyms),
      };
      return editing
        ? api.updateTerm(orgId, editing.id, body)
        : api.createTerm(orgId, body);
    },
    onSuccess: () => {
      refresh();
      toast.show({ message: editing ? t("Term updated") : t("Term added") });
      setOpen(false);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteTerm(orgId, id),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Term deleted") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const askDelete = async (item: GlossaryTerm) => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: item.term,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(item.id);
  };

  const startCreate = () => {
    setEditing(null);
    save.reset();
    setOpen(true);
  };

  const startEdit = (item: GlossaryTerm) => {
    setEditing(item);
    save.reset();
    setOpen(true);
  };

  const totalCount = Array.isArray(glossary.data) ? glossary.data.length : 0;

  return (
    <>
      <Screen<GlossaryTerm>
        title={t("Glossary")}
        description={t(
          "Business vocabulary the LLM uses to interpret questions.",
        )}
        actions={
          canEdit
            ? [{ icon: icons.plus, label: t("Add term"), onPress: startCreate }]
            : []
        }
        refreshing={glossary.isRefetching}
        onRefresh={() => void glossary.refetch()}
        list={{
          data: filtered,
          keyExtractor: (item) => item.id,
          renderItem: (item) => {
            const syns = normalizeSynonyms(item.synonyms);
            return (
              <Card>
                <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                  {item.term}
                </Text>
                <Body>{item.definition}</Body>
                {syns.length ? (
                  <View className="flex-row flex-wrap gap-stack">
                    {syns.map((synonym) => (
                      <Badge key={synonym} label={synonym} />
                    ))}
                  </View>
                ) : null}
                {canEdit ? (
                  <View className="flex-row flex-wrap gap-stack">
                    <Btn
                      small
                      variant="secondary"
                      label={t("Edit")}
                      icon={icons.edit}
                      onPress={() => startEdit(item)}
                    />
                    <Btn
                      small
                      variant="ghost"
                      label={t("Delete")}
                      icon={icons.trash}
                      loading={remove.isPending && remove.variables === item.id}
                      onPress={() => void askDelete(item)}
                    />
                  </View>
                ) : null}
              </Card>
            );
          },
          empty: glossary.isLoading ? (
            <SkeletonRows />
          ) : glossary.error ? undefined : totalCount > 0 &&
            filtered.length === 0 ? (
            <EmptyState
              icon={icons.book}
              title={t("No matching terms")}
              hint={t(
                'No glossary terms matched "{{query}}". Try another search term.',
                { query: search.trim() },
              )}
              action={
                <Btn
                  variant="secondary"
                  label={t("Clear search")}
                  onPress={() => setSearch("")}
                />
              }
            />
          ) : (
            <EmptyState
              icon={icons.book}
              title={t("No glossary terms")}
              hint={t(
                "Define the business terms your teams use so answers stay consistent.",
              )}
              action={
                canEdit ? (
                  <Btn
                    label={t("Add term")}
                    icon={icons.plus}
                    onPress={startCreate}
                  />
                ) : undefined
              }
            />
          ),
        }}
      >
        {glossary.error ? (
          <ErrorBox
            message={errorMessage(glossary.error)}
            retryLabel={t("Retry")}
            onRetry={() => void glossary.refetch()}
          />
        ) : null}
        <Field
          label={t("Search")}
          value={search}
          onChangeText={setSearch}
          placeholder={t("Search terms, definitions or synonyms")}
          returnKeyType="search"
          autoCorrect={false}
        />
        {glossary.data ? (
          <Body muted>
            {filtered.length}
            {normalizedSearch ? `/${totalCount}` : ""} {t("terms")}
          </Body>
        ) : null}
      </Screen>

      <Sheet
        visible={open}
        title={editing ? t("Edit term") : t("Add term")}
        onClose={() => setOpen(false)}
        footer={
          <Btn
            label={editing ? t("Save") : t("Create")}
            loading={save.isPending}
            disabled={!term.trim() || !definition.trim()}
            onPress={() => save.mutate()}
          />
        }
      >
        {save.error ? (
          <Banner tone="error">{errorMessage(save.error)}</Banner>
        ) : null}
        <Field
          label={t("Term")}
          value={term}
          onChangeText={setTerm}
          autoCapitalize="sentences"
        />
        <Field
          label={t("Definition")}
          value={definition}
          onChangeText={setDefinition}
          area
          autoCapitalize="sentences"
        />
        <Field
          label={t("Synonyms")}
          value={synonyms}
          onChangeText={setSynonyms}
          hint={t("Comma-separated")}
        />
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
