import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import {
    Badge,
    Banner,
    Body,
    Btn,
    Card,
    Chips,
    confirm,
    Field,
    Screen,
    SectionTitle,
    SelectField,
    SkeletonRows,
} from "@/features/ui";

import { enc, errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";

type ChatProvider = "auto" | "gemini" | "claude" | "openai";
type TmdlStatus = "all" | "RAW" | "ENRICHED";
type MessageRole = "user" | "assistant";

interface TmdlDocumentSummary {
  id: string;
  name: string;
  tableName: string | null;
  status: string;
  updatedAt: string;
}

interface TmdlSourceReference {
  documentId: string;
  documentName: string;
  tableName: string | null;
  status: string;
  relevanceScore: number;
  matchedObjects: string[];
}

interface ChatSessionSummary {
  id: string;
  organizationId: string;
  userId: string | null;
  semanticModelId: string | null;
  title: string;
  isPinned: boolean;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

interface StoredChatMessage {
  id: string;
  sessionId: string;
  organizationId: string;
  role: MessageRole | "system";
  content: string;
  providerUsed: string | null;
  modelUsed: string | null;
  sources: TmdlSourceReference[];
  createdAt: string;
}

interface ChatSessionDetail extends ChatSessionSummary {
  messages: StoredChatMessage[];
}

interface ConversationTurn {
  id: string;
  role: MessageRole;
  content: string;
  timestampUtc: string;
  providerUsed?: string | null;
  modelUsed?: string | null;
  sources?: TmdlSourceReference[];
}

interface TmdlChatResponse {
  sessionId: string | null;
  userMessageId: string | null;
  assistantMessageId: string | null;
  organizationId: string;
  question: string;
  providerUsed: string;
  modelUsed: string;
  answer: string;
  sources: TmdlSourceReference[];
  generatedAtUtc: string;
}

const STARTER_QUESTIONS = [
  "Which measures are defined across my TMDL files and what are their DAX expressions?",
  "Which tables or columns are missing business descriptions or synonyms?",
  "Explain the relationships and key columns used in the semantic model.",
  "How do the glossary terms map to the measures in my TMDL documents?",
];

const PROVIDER_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "gemini", label: "Gemini" },
  { value: "claude", label: "Claude" },
  { value: "openai", label: "OpenAI" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "All documents" },
  { value: "ENRICHED", label: "Enriched" },
  { value: "RAW", label: "Raw" },
];

const MAX_QUESTION_LENGTH = 4000;
const MAX_SESSION_TITLE_LENGTH = 200;

function normalizeList<T>(
  value: T[] | { items?: T[] } | null | undefined,
): T[] {
  if (Array.isArray(value)) return value;
  return Array.isArray(value?.items) ? value.items : [];
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ChatScreen() {
  const { t } = useTranslation();
  const { orgId } = useOrg();

  const base = orgPath(orgId);

  // AI configuration
  const [provider, setProvider] = useState<ChatProvider>("auto");
  const [modelOverride, setModelOverride] = useState("");
  const [statusFilter, setStatusFilter] = useState<TmdlStatus>("all");
  const [semanticModelId, setSemanticModelId] = useState("");
  const [maxContextDocs, setMaxContextDocs] = useState("8");

  // TMDL documents
  const [documents, setDocuments] = useState<TmdlDocumentSummary[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  // Conversation history
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [onlyMySessions, setOnlyMySessions] = useState(false);
  const [sessionSearch, setSessionSearch] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Conversation transcript
  const [messages, setMessages] = useState<ConversationTurn[]>([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);

  // Session editing
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [mutatingSessionId, setMutatingSessionId] = useState<string | null>(
    null,
  );

  // Feedback
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const activeSession = useMemo(
    () => sessions.find((item) => item.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const filteredSessions = useMemo(() => {
    const search = sessionSearch.trim().toLowerCase();

    return sessions.filter((item) => item.title.toLowerCase().includes(search));
  }, [sessions, sessionSearch]);

  const filteredDocuments = useMemo(() => {
    if (statusFilter === "all") return documents;

    return documents.filter((item) => item.status === statusFilter);
  }, [documents, statusFilter]);

  const sortedSessions = useMemo(
    () =>
      [...filteredSessions].sort((a, b) => {
        if (a.isPinned !== b.isPinned) {
          return a.isPinned ? -1 : 1;
        }

        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }),
    [filteredSessions],
  );

  // ---------------------------------------------------------------------------
  // TMDL documents
  // ---------------------------------------------------------------------------

  const fetchDocuments = useCallback(async () => {
    if (!orgId) return;

    setLoadingDocs(true);
    setDocsError(null);

    try {
      const response = await http<
        TmdlDocumentSummary[] | { items?: TmdlDocumentSummary[] }
      >("GET", `${base}/tmdl`);

      setDocuments(normalizeList(response));
    } catch (err) {
      setDocsError(errorMessage(err));
      setDocuments([]);
    } finally {
      setLoadingDocs(false);
    }
  }, [orgId, base]);

  // ---------------------------------------------------------------------------
  // Saved conversations
  // ---------------------------------------------------------------------------

  const fetchSessions = useCallback(async () => {
    if (!orgId) return;

    setLoadingSessions(true);
    setSessionsError(null);

    try {
      const params = new URLSearchParams();

      if (onlyMySessions) {
        params.set("mine", "true");
      }

      if (semanticModelId.trim()) {
        params.set("semanticModelId", semanticModelId.trim());
      }

      params.set("limit", "50");

      const query = params.toString();

      const response = await http<
        { items?: ChatSessionSummary[] } | ChatSessionSummary[]
      >("GET", `${base}/chat/sessions${query ? `?${query}` : ""}`);

      setSessions(normalizeList(response));
    } catch (err) {
      setSessionsError(errorMessage(err));
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, [orgId, base, onlyMySessions, semanticModelId]);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  // ---------------------------------------------------------------------------
  // Conversation history
  // ---------------------------------------------------------------------------

  const loadSession = async (sessionId: string) => {
    setLoadingTranscript(true);
    setError(null);
    setActiveSessionId(sessionId);
    setMessages([]);

    try {
      const detail = await http<ChatSessionDetail>(
        "GET",
        `${base}/chat/sessions/${enc(sessionId)}`,
      );

      const turns: ConversationTurn[] = (detail.messages ?? [])
        .filter(
          (message) => message.role === "user" || message.role === "assistant",
        )
        .map((message) => ({
          id: message.id,
          role: message.role as MessageRole,
          content: message.content,
          timestampUtc: message.createdAt,
          providerUsed: message.providerUsed,
          modelUsed: message.modelUsed,
          sources: message.sources,
        }));

      setMessages(turns);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoadingTranscript(false);
    }
  };

  const startNewConversation = () => {
    setActiveSessionId(null);
    setMessages([]);
    setQuestion("");
    setError(null);
    setStatusMessage(null);
    setEditingSessionId(null);
  };

  // ---------------------------------------------------------------------------
  // Session actions
  // ---------------------------------------------------------------------------

  const toggleDocument = (documentId: string) => {
    setSelectedDocIds((current) =>
      current.includes(documentId)
        ? current.filter((id) => id !== documentId)
        : [...current, documentId],
    );
  };

  const togglePin = async (item: ChatSessionSummary) => {
    if (mutatingSessionId) return;

    setMutatingSessionId(item.id);
    setError(null);

    try {
      const updated = await http<ChatSessionSummary>(
        "PATCH",
        `${base}/chat/sessions/${enc(item.id)}`,
        { isPinned: !item.isPinned },
      );

      setSessions((current) =>
        current.map((session) =>
          session.id === updated.id ? updated : session,
        ),
      );

      setStatusMessage(
        updated.isPinned
          ? t("Conversation pinned.")
          : t("Conversation unpinned."),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMutatingSessionId(null);
    }
  };

  const saveSessionTitle = async (sessionId: string) => {
    const title = editingTitle.trim();

    if (!title || mutatingSessionId) return;

    setMutatingSessionId(sessionId);
    setError(null);

    try {
      const updated = await http<ChatSessionSummary>(
        "PATCH",
        `${base}/chat/sessions/${enc(sessionId)}`,
        { title },
      );

      setSessions((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );

      setEditingSessionId(null);
      setStatusMessage(t("Conversation renamed."));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMutatingSessionId(null);
    }
  };

  const deleteSession = async (sessionId: string) => {
    const accepted = await confirm({
      title: t("Delete conversation"),
      message: t("This conversation will be permanently deleted."),
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });

    if (!accepted || mutatingSessionId) return;

    setMutatingSessionId(sessionId);
    setError(null);

    try {
      await http<void>("DELETE", `${base}/chat/sessions/${enc(sessionId)}`);

      setSessions((current) => current.filter((item) => item.id !== sessionId));

      if (activeSessionId === sessionId) {
        startNewConversation();
      }

      setStatusMessage(t("Conversation deleted."));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMutatingSessionId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Send message
  // ---------------------------------------------------------------------------

  const sendQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();

    if (!trimmed || sending || !orgId) return;

    if (trimmed.length > MAX_QUESTION_LENGTH) {
      setError(
        t("Your question exceeds the maximum length of {{count}} characters.", {
          count: MAX_QUESTION_LENGTH,
        }),
      );
      return;
    }

    const userTurn: ConversationTurn = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestampUtc: new Date().toISOString(),
    };

    const history = messages.slice(-6).map((message) => ({
      role: message.role,
      content: message.content,
    }));

    setMessages((current) => [...current, userTurn]);
    setQuestion("");
    setSending(true);
    setError(null);
    setStatusMessage(null);

    const parsedMaxDocs = Number(maxContextDocs);
    const safeMaxDocs =
      Number.isInteger(parsedMaxDocs) && parsedMaxDocs >= 1
        ? Math.min(parsedMaxDocs, 25)
        : 8;

    try {
      const response = await http<TmdlChatResponse>(
        "POST",
        `${base}/chat/ask`,
        {
          question: trimmed,
          provider,
          status: statusFilter,
          maxContextDocs: safeMaxDocs,
          persist: true,
          ...(activeSessionId ? { sessionId: activeSessionId } : {}),
          ...(modelOverride.trim() ? { model: modelOverride.trim() } : {}),
          ...(semanticModelId.trim()
            ? { semanticModelId: semanticModelId.trim() }
            : {}),
          ...(selectedDocIds.length > 0 ? { documentIds: selectedDocIds } : {}),
          ...(history.length > 0 ? { history } : {}),
        },
      );

      if (response.sessionId) {
        setActiveSessionId(response.sessionId);
      }

      const assistantTurn: ConversationTurn = {
        id: response.assistantMessageId ?? `assistant-${Date.now()}`,
        role: "assistant",
        content: response.answer,
        timestampUtc: response.generatedAtUtc,
        providerUsed: response.providerUsed,
        modelUsed: response.modelUsed,
        sources: response.sources ?? [],
      };

      setMessages((current) => {
        const updated = [...current];

        if (response.userMessageId && updated.length > 0) {
          const lastIndex = updated.length - 1;

          if (updated[lastIndex].id === userTurn.id) {
            updated[lastIndex] = {
              ...updated[lastIndex],
              id: response.userMessageId,
            };
          }
        }

        return [...updated, assistantTurn];
      });

      void fetchSessions();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  // ---------------------------------------------------------------------------
  // UI
  // ---------------------------------------------------------------------------

  return (
    <Screen
      title={t("AI Assistant")}
      description={t(
        "Ask questions about your semantic models, TMDL documents, DAX measures, tables and business glossary.",
      )}
      refreshing={loadingSessions || loadingDocs}
      onRefresh={() => {
        void fetchDocuments();
        void fetchSessions();
      }}
    >
      <View style={styles.headerActions}>
        <View style={styles.headerText}>
          <Body muted>{t("Your conversations are saved automatically.")}</Body>
        </View>

        <Btn
          label={t("+ New Chat")}
          onPress={startNewConversation}
          variant="secondary"
        />
      </View>

      {error ? <Banner tone="error">{error}</Banner> : null}

      {statusMessage ? <Banner tone="success">{statusMessage}</Banner> : null}

      {/* AI Provider and model configuration */}

      <Card>
        <SectionTitle
          detail={t("Choose the AI provider for your conversation.")}
        >
          {t("AI Provider & Model")}
        </SectionTitle>

        <Chips
          label={t("Provider")}
          options={PROVIDER_OPTIONS}
          value={provider}
          onChange={(value) => setProvider(value as ChatProvider)}
        />

        <Field
          label={t("Model Override (Optional)")}
          value={modelOverride}
          onChangeText={setModelOverride}
          placeholder={t("e.g. gemini-2.5-flash")}
          autoCapitalize="none"
          autoCorrect={false}
          mono
        />

        <SelectField
          label={t("TMDL Status")}
          options={STATUS_OPTIONS}
          value={statusFilter}
          onChange={(value) => setStatusFilter(value as TmdlStatus)}
        />

        <Field
          label={t("Max Context Documents")}
          value={maxContextDocs}
          onChangeText={setMaxContextDocs}
          keyboardType="number-pad"
          hint={t("Choose between 1 and 25 documents.")}
        />

        <Field
          label={t("Semantic Model ID (Optional)")}
          value={semanticModelId}
          onChangeText={setSemanticModelId}
          placeholder={t("Filter by semantic model ID")}
          autoCapitalize="none"
          autoCorrect={false}
          mono
        />

        <Btn
          label={t("Apply Context Filters")}
          variant="secondary"
          onPress={() => void fetchSessions()}
          disabled={loadingSessions}
        />
      </Card>

      {/* Saved conversations */}

      <Card>
        <View style={styles.sectionHeader}>
          <SectionTitle>
            {t("Saved Conversations ({{count}})", {
              count: sessions.length,
            })}
          </SectionTitle>

          <Pressable
            onPress={() => setOnlyMySessions((value) => !value)}
            style={styles.filterButton}
          >
            <Text style={styles.filterButtonText}>
              {onlyMySessions ? "✓ " : ""}
              {t("Mine only")}
            </Text>
          </Pressable>
        </View>

        <Field
          label={t("Search Conversations")}
          value={sessionSearch}
          onChangeText={setSessionSearch}
          placeholder={t("Search saved conversations...")}
        />

        {loadingSessions ? (
          <SkeletonRows />
        ) : sessionsError ? (
          <View style={styles.gap}>
            <Banner tone="error">{sessionsError}</Banner>
            <Btn
              label={t("Retry")}
              variant="secondary"
              onPress={() => void fetchSessions()}
            />
          </View>
        ) : sortedSessions.length === 0 ? (
          <Body muted>
            {sessions.length === 0
              ? t("No saved conversations yet. Start a new chat.")
              : t("No conversations match your search.")}
          </Body>
        ) : (
          <View style={styles.sessionList}>
            {sortedSessions.map((item) => {
              const isActive = item.id === activeSessionId;
              const isEditing = editingSessionId === item.id;
              const isBusy = mutatingSessionId === item.id;

              return (
                <View
                  key={item.id}
                  style={[
                    styles.sessionItem,
                    isActive && styles.sessionItemActive,
                  ]}
                >
                  {isEditing ? (
                    <View style={styles.gap}>
                      <TextInput
                        value={editingTitle}
                        onChangeText={setEditingTitle}
                        maxLength={MAX_SESSION_TITLE_LENGTH}
                        placeholder={t("Conversation title")}
                        style={styles.textInput}
                      />

                      <View style={styles.actionRow}>
                        <Btn
                          label={t("Cancel")}
                          variant="ghost"
                          onPress={() => setEditingSessionId(null)}
                        />

                        <Btn
                          label={t("Save")}
                          loading={isBusy}
                          disabled={!editingTitle.trim()}
                          onPress={() => void saveSessionTitle(item.id)}
                        />
                      </View>
                    </View>
                  ) : (
                    <>
                      <Pressable
                        onPress={() => void loadSession(item.id)}
                        style={styles.sessionMain}
                      >
                        <View style={styles.sessionTitleRow}>
                          <Text style={styles.sessionTitle} numberOfLines={2}>
                            {item.isPinned ? "📌 " : ""}
                            {item.title}
                          </Text>

                          {isActive ? (
                            <Badge label={t("Selected")} tone="success" />
                          ) : null}
                        </View>

                        <Text style={styles.sessionMeta}>
                          {t("{{count}} messages", {
                            count: item.messageCount,
                          })}
                          {" · "}
                          {formatDate(item.updatedAt)}
                        </Text>
                      </Pressable>

                      <View style={styles.sessionActions}>
                        <Pressable
                          disabled={isBusy}
                          onPress={() => void togglePin(item)}
                          style={styles.smallAction}
                        >
                          <Text style={styles.smallActionText}>
                            {item.isPinned ? t("Unpin") : t("Pin")}
                          </Text>
                        </Pressable>

                        <Pressable
                          disabled={isBusy}
                          onPress={() => {
                            setEditingSessionId(item.id);
                            setEditingTitle(item.title);
                          }}
                          style={styles.smallAction}
                        >
                          <Text style={styles.smallActionText}>
                            {t("Rename")}
                          </Text>
                        </Pressable>

                        <Pressable
                          disabled={isBusy}
                          onPress={() => void deleteSession(item.id)}
                          style={[styles.smallAction, styles.deleteAction]}
                        >
                          <Text style={styles.deleteActionText}>
                            {t("Delete")}
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              );
            })}
          </View>
        )}

        <Btn
          label={t("Refresh History")}
          variant="ghost"
          onPress={() => void fetchSessions()}
          loading={loadingSessions}
        />
      </Card>

      {/* TMDL document scope */}

      <Card>
        <View style={styles.sectionHeader}>
          <SectionTitle
            detail={t(
              "Select specific documents or use all available documents.",
            )}
          >
            {t("TMDL Document Scope")}
          </SectionTitle>

          <Badge
            label={
              selectedDocIds.length > 0
                ? String(selectedDocIds.length)
                : t("All")
            }
          />
        </View>

        {selectedDocIds.length > 0 ? (
          <Pressable onPress={() => setSelectedDocIds([])}>
            <Text style={styles.resetText}>{t("Reset selection")}</Text>
          </Pressable>
        ) : null}

        {loadingDocs ? (
          <SkeletonRows />
        ) : docsError ? (
          <View style={styles.gap}>
            <Banner tone="error">{docsError}</Banner>
            <Btn
              label={t("Retry")}
              variant="secondary"
              onPress={() => void fetchDocuments()}
            />
          </View>
        ) : filteredDocuments.length === 0 ? (
          <Body muted>{t("No TMDL documents found for this filter.")}</Body>
        ) : (
          <View style={styles.documentList}>
            {filteredDocuments.map((document) => {
              const checked = selectedDocIds.includes(document.id);

              return (
                <Pressable
                  key={document.id}
                  onPress={() => toggleDocument(document.id)}
                  style={[
                    styles.documentItem,
                    checked && styles.documentItemSelected,
                  ]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      checked && styles.checkboxSelected,
                    ]}
                  >
                    {checked ? (
                      <Text style={styles.checkboxCheck}>✓</Text>
                    ) : null}
                  </View>

                  <View style={styles.documentInfo}>
                    <Text style={styles.documentName} numberOfLines={1}>
                      {document.name}
                    </Text>

                    <Text style={styles.documentMeta}>
                      {document.status}
                      {document.tableName ? ` · ${document.tableName}` : ""}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      {/* Active conversation */}

      <Card>
        <View style={styles.chatHeader}>
          <View style={styles.flex}>
            <SectionTitle>
              {activeSession?.title ??
                (activeSessionId
                  ? t("Stored Conversation")
                  : t("New Conversation"))}
            </SectionTitle>

            <Body muted>
              {activeSessionId ? t("Saved conversation") : t("New thread")}
            </Body>
          </View>

          {activeSessionId ? (
            <Pressable onPress={startNewConversation}>
              <Text style={styles.resetText}>{t("Start Fresh")}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.transcriptContainer}>
          {loadingTranscript ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color="#9A7400" />
              <Body muted>{t("Loading conversation messages...")}</Body>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.assistantIcon}>✦</Text>

              <Text style={styles.emptyTitle}>
                {t("How can I help you today?")}
              </Text>

              <Text style={styles.emptyDescription}>
                {t(
                  "Ask questions about your TMDL documents, DAX measures, tables, columns and business glossary.",
                )}
              </Text>

              <View style={styles.starterList}>
                {STARTER_QUESTIONS.map((sample) => (
                  <Pressable
                    key={sample}
                    disabled={sending}
                    onPress={() => void sendQuestion(sample)}
                    style={styles.starterButton}
                  >
                    <Text style={styles.starterText}>{t(sample)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.messageList}
            >
              {messages.map((message) => {
                const isUser = message.role === "user";

                return (
                  <View
                    key={message.id}
                    style={[
                      styles.messageBubble,
                      isUser ? styles.userBubble : styles.assistantBubble,
                    ]}
                  >
                    <View style={styles.messageHeader}>
                      <Text style={styles.messageRole}>
                        {isUser ? t("You") : t("AI Assistant")}
                      </Text>

                      <Text style={styles.messageTime}>
                        {formatTime(message.timestampUtc)}
                      </Text>
                    </View>

                    {!isUser && message.providerUsed ? (
                      <Text style={styles.modelLabel}>
                        {message.providerUsed}
                        {message.modelUsed ? ` · ${message.modelUsed}` : ""}
                      </Text>
                    ) : null}

                    <Text style={styles.messageText}>{message.content}</Text>

                    {message.sources && message.sources.length > 0 ? (
                      <View style={styles.sourcesContainer}>
                        <Text style={styles.sourcesTitle}>
                          {t("TMDL Sources Referenced")}
                        </Text>

                        {message.sources.map((source) => (
                          <View
                            key={source.documentId}
                            style={styles.sourceItem}
                          >
                            <Text style={styles.sourceName}>
                              {source.documentName}
                            </Text>

                            {source.matchedObjects?.length > 0 ? (
                              <Text style={styles.sourceObjects}>
                                {source.matchedObjects.slice(0, 3).join(", ")}
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          )}

          {sending ? (
            <View style={styles.typingIndicator}>
              <ActivityIndicator size="small" color="#9A7400" />
              <Text style={styles.typingText}>
                {t("Analyzing TMDL context and generating response...")}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Message composer */}

        <View style={styles.composer}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder={t("Ask a question about your semantic model...")}
            placeholderTextColor="#8A8D96"
            multiline
            maxLength={MAX_QUESTION_LENGTH}
            editable={!sending}
            textAlignVertical="top"
            style={styles.composerInput}
            returnKeyType="default"
          />

          <View style={styles.composerFooter}>
            <Text style={styles.characterCount}>
              {question.length}/{MAX_QUESTION_LENGTH}
            </Text>

            <Btn
              label={sending ? t("Sending...") : t("Send")}
              loading={sending}
              disabled={!question.trim() || sending}
              onPress={() => void sendQuestion(question)}
            />
          </View>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
  },
  headerText: {
    flex: 1,
    minWidth: 150,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  filterButton: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#F3F1E9",
  },
  filterButtonText: {
    color: "#806000",
    fontSize: 11,
    fontWeight: "700",
  },
  sessionList: {
    gap: 9,
  },
  sessionItem: {
    borderWidth: 1,
    borderColor: "#E6E7EB",
    borderRadius: 11,
    padding: 11,
    gap: 9,
  },
  sessionItemActive: {
    borderColor: "#9A7400",
    backgroundColor: "#FBF8EF",
  },
  sessionMain: {
    gap: 5,
  },
  sessionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sessionTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#242631",
  },
  sessionMeta: {
    color: "#858994",
    fontSize: 10,
  },
  sessionActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: 7,
  },
  smallAction: {
    borderWidth: 1,
    borderColor: "#E1E2E6",
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 7,
  },
  smallActionText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#535663",
  },
  deleteAction: {
    borderColor: "#E7B6B6",
  },
  deleteActionText: {
    color: "#B42318",
    fontSize: 10,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  textInput: {
    borderWidth: 1,
    borderColor: "#D9DAE0",
    borderRadius: 9,
    padding: 11,
    color: "#242631",
    fontSize: 13,
    backgroundColor: "#FFFFFF",
  },
  documentList: {
    gap: 7,
  },
  documentItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E6E7EB",
    borderRadius: 9,
  },
  documentItemSelected: {
    borderColor: "#9A7400",
    backgroundColor: "#FBF8EF",
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderColor: "#B8BAC2",
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: {
    backgroundColor: "#9A7400",
    borderColor: "#9A7400",
  },
  checkboxCheck: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },
  documentInfo: {
    flex: 1,
    gap: 3,
  },
  documentName: {
    color: "#292B35",
    fontSize: 12,
    fontWeight: "700",
  },
  documentMeta: {
    color: "#858994",
    fontSize: 10,
  },
  resetText: {
    color: "#9A7400",
    fontSize: 11,
    fontWeight: "700",
  },
  chatHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#ECECEF",
    paddingBottom: 12,
  },
  flex: {
    flex: 1,
  },
  transcriptContainer: {
    minHeight: 240,
    maxHeight: 520,
    paddingVertical: 12,
  },
  loadingState: {
    minHeight: 220,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 18,
    gap: 10,
  },
  assistantIcon: {
    fontSize: 34,
    color: "#9A7400",
  },
  emptyTitle: {
    color: "#292B35",
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  emptyDescription: {
    color: "#858994",
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
    paddingHorizontal: 8,
  },
  starterList: {
    width: "100%",
    gap: 8,
    marginTop: 8,
  },
  starterButton: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#E6E7EB",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },
  starterText: {
    fontSize: 12,
    color: "#454854",
    lineHeight: 18,
  },
  messageList: {
    gap: 12,
    paddingVertical: 5,
  },
  messageBubble: {
    padding: 13,
    borderRadius: 13,
    gap: 8,
    borderWidth: 1,
  },
  userBubble: {
    alignSelf: "flex-end",
    width: "90%",
    backgroundColor: "#F6F0DE",
    borderColor: "#E8D9AE",
  },
  assistantBubble: {
    alignSelf: "flex-start",
    width: "96%",
    backgroundColor: "#F8F8FA",
    borderColor: "#E7E7EB",
  },
  messageHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  messageRole: {
    color: "#6C5A27",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  messageTime: {
    color: "#9699A2",
    fontSize: 9,
  },
  modelLabel: {
    color: "#858994",
    fontSize: 10,
    fontWeight: "600",
  },
  messageText: {
    color: "#292B35",
    fontSize: 13,
    lineHeight: 21,
  },
  sourcesContainer: {
    borderTopWidth: 1,
    borderTopColor: "#E3E4E8",
    paddingTop: 9,
    gap: 6,
  },
  sourcesTitle: {
    color: "#858994",
    fontSize: 9,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  sourceItem: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6E7EB",
    borderRadius: 7,
    padding: 8,
    gap: 3,
  },
  sourceName: {
    color: "#454854",
    fontSize: 10,
    fontWeight: "700",
  },
  sourceObjects: {
    color: "#858994",
    fontSize: 9,
  },
  typingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 9,
  },
  typingText: {
    color: "#858994",
    fontSize: 11,
    flex: 1,
  },
  composer: {
    borderTopWidth: 1,
    borderTopColor: "#ECECEF",
    paddingTop: 12,
    gap: 9,
  },
  composerInput: {
    minHeight: 76,
    maxHeight: 140,
    borderWidth: 1,
    borderColor: "#DCDDDF",
    borderRadius: 11,
    padding: 12,
    color: "#292B35",
    backgroundColor: "#FFFFFF",
    fontSize: 13,
    lineHeight: 19,
  },
  composerFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  characterCount: {
    color: "#9699A2",
    fontSize: 10,
  },
  gap: {
    gap: 10,
  },
});
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
