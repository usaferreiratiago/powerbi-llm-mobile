// Chat: ask questions about the organization's TMDL documents, with saved conversations and cited sources.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  Banner,
  Body,
  Btn,
  Chips,
  confirm,
  EmptyState,
  Field,
  formatDate,
  Icon,
  icons,
  Screen,
  SelectField,
  Sheet,
  SkeletonRows,
} from "@/features/ui";
import { api, qk } from "@/lib/api";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import { useThemeColors } from "@/lib/theme";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

const CHAT_PROVIDERS = ["auto", "gemini", "claude", "openai"] as const;
type ChatProvider = (typeof CHAT_PROVIDERS)[number];
type StatusFilter = "all" | "RAW" | "ENRICHED";

const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

const STARTER_QUESTIONS = [
  "Which measures are defined across my TMDL files and what are their DAX expressions?",
  "Which tables or columns are missing business descriptions or synonyms?",
  "Explain the relationships and key columns used in the semantic model.",
  "How do the glossary terms map to the measures in my TMDL documents?",
];

interface SourceReference {
  documentId: string;
  documentName: string;
  tableName: string | null;
  status: string;
  relevanceScore: number;
  matchedObjects: string[];
}

interface ChatSessionSummary {
  id: string;
  title: string;
  isPinned: boolean;
  messageCount: number;
  semanticModelId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  providerUsed: string | null;
  modelUsed: string | null;
  sources: SourceReference[];
  createdAt: string;
}

interface ChatResponse {
  sessionId: string | null;
  assistantMessageId: string | null;
  providerUsed: string;
  modelUsed: string;
  answer: string;
  sources: SourceReference[];
  generatedAtUtc: string;
}

interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestampUtc: string;
  providerUsed?: string | null;
  modelUsed?: string | null;
  sources?: SourceReference[];
}

interface SessionDetailResponse extends ChatSessionSummary {
  messages?: StoredMessage[];
}

function normalizeModelOverride(
  provider: ChatProvider,
  rawModel: string,
): string | undefined {
  const trimmed = rawModel.trim().replace(/^models\//i, "");
  if (!trimmed) return undefined;
  if (provider === "gemini" && trimmed.toLowerCase() === "gemini-2.5-flash") {
    return GEMINI_DEFAULT_MODEL;
  }
  return trimmed;
}

function normalizeSessionList(raw: unknown): ChatSessionSummary[] {
  if (Array.isArray(raw)) return raw as ChatSessionSummary[];
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as ChatSessionSummary[];
    if (Array.isArray(obj.sessions))
      return obj.sessions as ChatSessionSummary[];
  }
  return asList<ChatSessionSummary>(raw);
}

export default function ChatScreen() {
  const { t, i18n } = useTranslation();
  const c = useThemeColors();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId } = useOrg();
  const base = `${orgPath(orgId)}/chat`;

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [messages, setMessages] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [provider, setProvider] = useState<ChatProvider>("auto");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [maxContextDocs, setMaxContextDocs] = useState("8");
  const [modelOverride, setModelOverride] = useState("");
  const [semanticModelId, setSemanticModelId] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [onlyMine, setOnlyMine] = useState(true);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renaming, setRenaming] = useState<ChatSessionSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveSessionId(null);
    setMessages([]);
    setSemanticModelId("");
    setSelectedDocIds([]);
    setRenaming(null);
    setRenameValue("");
    setError(null);
  }, [orgId]);

  const documents = useQuery({
    queryKey: qk.tmdl(orgId),
    queryFn: () => api.tmdlDocuments(orgId),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    retry: 1,
  });

  const models = useQuery({
    queryKey: qk.models(orgId, 1),
    queryFn: () => api.models(orgId, 1, 100),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    retry: 1,
  });

  const sessionsKey = useMemo(
    () => qk.feature(orgId, "chat-sessions", onlyMine, semanticModelId),
    [orgId, onlyMine, semanticModelId],
  );

  const sessions = useQuery({
    queryKey: sessionsKey,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("limit", "50");
      if (onlyMine) params.set("mine", "true");
      if (semanticModelId) params.set("semanticModelId", semanticModelId);
      const raw = await http<unknown>(
        "GET",
        `${base}/sessions?${params.toString()}`,
      );
      return normalizeSessionList(raw);
    },
    enabled: Boolean(orgId),
    staleTime: 15_000,
    retry: 1,
  });

  const visibleDocs = useMemo(
    () =>
      (documents.data ?? []).filter(
        (doc) => statusFilter === "all" || doc.status === statusFilter,
      ),
    [documents.data, statusFilter],
  );

  const startNew = () => {
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
  };

  const openSession = useMutation({
    mutationFn: (id: string) =>
      http<SessionDetailResponse>("GET", `${base}/sessions/${enc(id)}`),
    onSuccess: (detail) => {
      setActiveSessionId(detail.id);
      const stored = Array.isArray(detail.messages) ? detail.messages : [];
      setMessages(
        stored
          .filter(
            (message) =>
              message.role === "user" || message.role === "assistant",
          )
          .map((message) => ({
            id: message.id,
            role: message.role as "user" | "assistant",
            content: message.content,
            timestampUtc: message.createdAt,
            providerUsed: message.providerUsed,
            modelUsed: message.modelUsed,
            sources: Array.isArray(message.sources) ? message.sources : [],
          })),
      );
      setSessionsOpen(false);
      setError(null);
    },
    onError: (failure) =>
      toast.show({
        message: errorMessage(failure, t("Unable to load conversation.")),
      }),
  });

  const patchSession = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: { isPinned?: boolean; title?: string };
    }) =>
      http<ChatSessionSummary>("PATCH", `${base}/sessions/${enc(id)}`, body),
    onSuccess: (_data, { body }) => {
      void queryClient.invalidateQueries({ queryKey: sessionsKey });
      if (body.title) {
        setRenaming(null);
        toast.show({ message: t("Conversation renamed.") });
      }
    },
    onError: (failure) =>
      toast.show({
        message: errorMessage(failure, t("Unable to rename conversation.")),
      }),
  });

  const deleteSession = useMutation({
    mutationFn: (id: string) =>
      http<void>("DELETE", `${base}/sessions/${enc(id)}`),
    onSuccess: (_data, id) => {
      void queryClient.invalidateQueries({ queryKey: sessionsKey });
      if (activeSessionId === id) startNew();
      toast.show({ message: t("Conversation deleted.") });
    },
    onError: (failure) =>
      toast.show({
        message: errorMessage(failure, t("Unable to delete conversation.")),
      }),
  });

  const ask = useMutation({
    mutationFn: ({
      text,
      history,
    }: {
      text: string;
      history: { role: string; content: string }[];
    }) => {
      const parsedMaxDocs = Number(maxContextDocs);
      const clampedMaxDocs = Number.isFinite(parsedMaxDocs)
        ? Math.max(1, Math.min(50, Math.floor(parsedMaxDocs)))
        : 8;
      const resolvedModel = normalizeModelOverride(provider, modelOverride);

      return http<ChatResponse>("POST", `${base}/ask`, {
        question: text,
        provider,
        status: statusFilter,
        maxContextDocs: clampedMaxDocs,
        persist: true,
        ...(activeSessionId ? { sessionId: activeSessionId } : {}),
        ...(resolvedModel ? { model: resolvedModel } : {}),
        ...(semanticModelId ? { semanticModelId } : {}),
        ...(selectedDocIds.length ? { documentIds: selectedDocIds } : {}),
        ...(history.length ? { history } : {}),
      });
    },
    onSuccess: (response) => {
      if (response.sessionId) setActiveSessionId(response.sessionId);
      setMessages((current) => [
        ...current,
        {
          id: response.assistantMessageId ?? `assistant-${Date.now()}`,
          role: "assistant",
          content: response.answer,
          timestampUtc: response.generatedAtUtc || new Date().toISOString(),
          providerUsed: response.providerUsed,
          modelUsed: response.modelUsed,
          sources: Array.isArray(response.sources) ? response.sources : [],
        },
      ]);
      void queryClient.invalidateQueries({ queryKey: sessionsKey });
    },
    onError: (failure) =>
      setError(errorMessage(failure, t("Unable to get an answer."))),
  });

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || ask.isPending) return;
    const history = messages
      .slice(-6)
      .map((message) => ({ role: message.role, content: message.content }));
    setMessages((current) => [
      ...current,
      {
        id: `user-${Date.now()}`,
        role: "user",
        content: text,
        timestampUtc: new Date().toISOString(),
      },
    ]);
    setQuestion("");
    setError(null);
    ask.mutate({ text, history });
  };

  const askDelete = async (item: ChatSessionSummary) => {
    const confirmed = await confirm({
      title: t("Delete conversation"),
      message: item.title,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) deleteSession.mutate(item.id);
  };

  const sortedSessions = useMemo(
    () =>
      [...(sessions.data ?? [])].sort((a, b) =>
        a.isPinned !== b.isPinned
          ? a.isPinned
            ? -1
            : 1
          : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      ),
    [sessions.data],
  );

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

  const bubbleMaxWidth = isWide ? "72%" : isTabletOrWide ? "82%" : undefined;

  return (
    <>
      <Screen<Turn>
        title={t("Chat")}
        description={
          messages.length
            ? undefined
            : t(
                "Ask questions about your TMDL documents, measures and glossary.",
              )
        }
        actions={[
          {
            icon: icons.history,
            label: t("Conversations"),
            onPress: () => setSessionsOpen(true),
          },
          {
            icon: { ios: "slider.horizontal.3", android: "tune" },
            label: t("Settings"),
            onPress: () => setSettingsOpen(true),
          },
          { icon: icons.plus, label: t("New conversation"), onPress: startNew },
        ]}
        list={{
          data: messages,
          keyExtractor: (turn) => turn.id,
          renderItem: (turn) => (
            <View
              style={bubbleMaxWidth ? { maxWidth: bubbleMaxWidth } : undefined}
              className={cn(
                "gap-stack rounded-card p-inset",
                turn.role === "user"
                  ? isTabletOrWide
                    ? "self-end bg-secondary"
                    : "ml-group bg-secondary"
                  : isTabletOrWide
                    ? "self-start border-hairline border-border bg-card"
                    : "mr-inline border-hairline border-border bg-card",
              )}
            >
              <Text className="font-mono text-[11px] uppercase leading-[16px] text-muted-foreground">
                {turn.role === "user" ? t("You") : t("Assistant")} ·{" "}
                {formatDate(turn.timestampUtc, i18n.language)}
              </Text>
              <Text
                selectable
                className="font-body text-[15px] leading-[22px] text-foreground"
              >
                {turn.content}
              </Text>
              {turn.providerUsed ? (
                <View className="flex-row flex-wrap gap-stack">
                  <Badge label={turn.providerUsed} tone="info" />
                  {turn.modelUsed ? <Badge label={turn.modelUsed} /> : null}
                </View>
              ) : null}
              {turn.sources?.length ? (
                <View className="gap-inline">
                  <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
                    {t("Sources")}
                  </Text>
                  {turn.sources.map((source, idx) => (
                    <Text
                      key={`${source.documentId}-${idx}`}
                      className="font-body text-[13px] leading-[18px] text-muted-foreground"
                    >
                      {source.documentName}
                      {source.tableName ? ` · ${source.tableName}` : ""} ·{" "}
                      {Math.round((source.relevanceScore ?? 0) * 100) / 100}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ),
          empty: (
            <EmptyState
              icon={icons.chat}
              title={t("Start a conversation")}
              hint={t("Pick a starter question or type your own below.")}
              action={
                <View
                  className={cn(
                    "w-full gap-stack",
                    isTabletOrWide && "flex-row flex-wrap",
                  )}
                >
                  {STARTER_QUESTIONS.map((starter) => (
                    <Pressable
                      key={starter}
                      accessibilityRole="button"
                      onPress={() => send(t(starter))}
                      className={cn(
                        "min-h-[44px] justify-center rounded-control border-hairline border-border bg-card px-[12px] py-stack active:bg-secondary",
                        isTabletOrWide && "min-w-[260px] flex-1 basis-[47%]",
                      )}
                    >
                      <Text className="font-body text-[14px] leading-[20px] text-foreground">
                        {t(starter)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              }
            />
          ),
          footer: ask.isPending ? (
            <SkeletonRows rows={1} />
          ) : error ? (
            <Banner tone="error">{error}</Banner>
          ) : undefined,
        }}
        footer={
          <View className="flex-row items-end gap-stack">
            <TextInput
              accessibilityLabel={t("Question")}
              value={question}
              onChangeText={setQuestion}
              placeholder={t("Ask a question about your semantic model…")}
              placeholderTextColor={c.mutedForeground}
              multiline
              className="max-h-[140px] min-h-[44px] flex-1 rounded-control border-hairline border-border bg-card px-[12px] py-[10px] font-body text-[16px] text-foreground"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Send")}
              disabled={!question.trim() || ask.isPending}
              onPress={() => send(question)}
              className={cn(
                "min-h-[44px] min-w-[44px] items-center justify-center rounded-control bg-primary active:opacity-80",
                (!question.trim() || ask.isPending) && "opacity-50",
              )}
            >
              <Icon icon={icons.send} size={18} color={c.primaryForeground} />
            </Pressable>
          </View>
        }
      />

      <Sheet
        visible={sessionsOpen}
        title={t("Conversations")}
        onClose={() => setSessionsOpen(false)}
      >
        <Toggle
          label={t("Only my conversations")}
          value={onlyMine}
          onChange={setOnlyMine}
        />
        {sessions.isLoading ? <SkeletonRows rows={3} /> : null}
        {sessions.error ? (
          <Banner tone="error">{errorMessage(sessions.error)}</Banner>
        ) : null}
        {!sessions.isLoading && sortedSessions.length === 0 ? (
          <Body muted>{t("No saved conversations yet.")}</Body>
        ) : null}
        <View
          className={cn(
            "gap-stack",
            isTabletOrWide && "flex-row flex-wrap items-stretch",
          )}
        >
          {sortedSessions.map((item) => (
            <View
              key={item.id}
              className={cn(
                "gap-stack rounded-card border-hairline border-border bg-card p-inset",
                isTabletOrWide && "min-w-[260px] flex-1 basis-[47%]",
              )}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.title}
                onPress={() => openSession.mutate(item.id)}
                className="min-h-[44px] justify-center active:opacity-70"
              >
                <Text
                  numberOfLines={2}
                  className="font-body-semibold text-[15px] leading-[20px] text-foreground"
                >
                  {item.isPinned ? "• " : ""}
                  {item.title}
                </Text>
                <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
                  {item.messageCount} {t("messages")} ·{" "}
                  {formatDate(item.updatedAt, i18n.language)}
                </Text>
              </Pressable>
              <View className="flex-row flex-wrap gap-stack">
                <Btn
                  small
                  variant="secondary"
                  icon={icons.pin}
                  label={item.isPinned ? t("Unpin") : t("Pin")}
                  onPress={() =>
                    patchSession.mutate({
                      id: item.id,
                      body: { isPinned: !item.isPinned },
                    })
                  }
                />
                <Btn
                  small
                  variant="secondary"
                  icon={icons.edit}
                  label={t("Rename")}
                  onPress={() => {
                    setRenaming(item);
                    setRenameValue(item.title);
                  }}
                />
                <Btn
                  small
                  variant="ghost"
                  icon={icons.trash}
                  label={t("Delete")}
                  onPress={() => void askDelete(item)}
                />
              </View>
              {renaming?.id === item.id ? (
                <View className="gap-stack">
                  <Field
                    label={t("Title")}
                    value={renameValue}
                    onChangeText={setRenameValue}
                    autoCapitalize="sentences"
                  />
                  <Btn
                    small
                    label={t("Save")}
                    loading={patchSession.isPending}
                    disabled={!renameValue.trim()}
                    onPress={() =>
                      patchSession.mutate({
                        id: item.id,
                        body: { title: renameValue.trim() },
                      })
                    }
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </Sheet>
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      <Sheet
        visible={settingsOpen}
        title={t("Settings")}
        onClose={() => setSettingsOpen(false)}
      >
        <Chips
          label={t("Provider")}
          options={CHAT_PROVIDERS.map((value) => ({
            value,
            label: value === "auto" ? t("Auto") : value,
          }))}
          value={provider}
          onChange={(next) => setProvider(next as ChatProvider)}
        />
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <Field
              label={t("Model override")}
              value={modelOverride}
              onChangeText={setModelOverride}
              mono
              autoCorrect={false}
              hint={t("Optional")}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
            <SelectField
              label={t("Semantic model")}
              options={modelOptions}
              value={semanticModelId}
              onChange={setSemanticModelId}
              placeholder={t("All models")}
            />
          </View>
        </View>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Chips
              label={t("Document status")}
              options={[
                { value: "all", label: t("All") },
                { value: "ENRICHED", label: t("Enriched") },
                { value: "RAW", label: t("Raw") },
              ]}
              value={statusFilter}
              onChange={(next) => setStatusFilter(next as StatusFilter)}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
            <Field
              label={t("Max context documents")}
              value={maxContextDocs}
              onChangeText={setMaxContextDocs}
              keyboardType="number-pad"
            />
          </View>
        </View>
        <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
          {t("Documents")}
        </Text>
        <Body muted>
          {selectedDocIds.length
            ? t("{{count}} selected", { count: selectedDocIds.length })
            : t("All matching documents are used.")}
        </Body>
        <View
          className={cn("gap-stack", isTabletOrWide && "flex-row flex-wrap")}
        >
          {visibleDocs.map((doc) => {
            const selected = selectedDocIds.includes(doc.id);
            return (
              <Pressable
                key={doc.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() =>
                  setSelectedDocIds((current) =>
                    selected
                      ? current.filter((id) => id !== doc.id)
                      : [...current, doc.id],
                  )
                }
                className={cn(
                  "min-h-[48px] flex-row items-center gap-item rounded-control border-hairline border-border bg-card px-[12px] active:bg-secondary",
                  isTabletOrWide && "min-w-[240px] flex-1 basis-[47%]",
                )}
              >
                <View
                  className={cn(
                    "h-[22px] w-[22px] items-center justify-center rounded-[6px] border-hairline border-border",
                    selected && "bg-primary",
                  )}
                >
                  {selected ? (
                    <Icon
                      icon={icons.check}
                      size={14}
                      color={c.primaryForeground}
                    />
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  className="flex-1 font-body text-[14px] leading-[20px] text-foreground"
                >
                  {doc.name}
                </Text>
                <Badge label={doc.status} />
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
