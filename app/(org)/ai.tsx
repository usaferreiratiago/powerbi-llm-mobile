// AI: which model providers the organization uses, their keys and a prompt to try them.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";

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
  ErrorBox,
  Field,
  icons,
  KeyValue,
  Screen,
  SectionTitle,
  SelectField,
  SkeletonRows,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type AiProvider = "CLAUDE" | "GEMINI" | "OPENAI" | "DEEPSEEK";

interface AiModelOption {
  id: string;
  label: string;
  recommended?: boolean;
}

interface ProviderCatalogItem {
  provider: AiProvider;
  name: string;
  defaultModel: string;
  defaultBaseUrl?: string;
  models: AiModelOption[];
}

interface AiProviderConfig {
  id: string | null;
  provider: AiProvider;
  providerName: string;
  model: string;
  availableModels: AiModelOption[];
  hasApiKey: boolean;
  hasSavedApiKey: boolean;
  maskedApiKey: string | null;
  usingEnvFallback?: boolean;
  baseUrl?: string | null;
  systemPrompt: string | null;
  temperature: number;
  maxTokens: number;
  isActive: boolean;
}

const PROVIDER_ORDER: AiProvider[] = ["CLAUDE", "GEMINI", "OPENAI", "DEEPSEEK"];

const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

const FALLBACK_CATALOG: Record<AiProvider, ProviderCatalogItem> = {
  CLAUDE: {
    provider: "CLAUDE",
    name: "Claude (Anthropic)",
    defaultModel: "claude-sonnet-4-5",
    defaultBaseUrl: "https://api.anthropic.com/v1/messages",
    models: [
      {
        id: "claude-sonnet-4-5",
        label: "Claude Sonnet 4.5",
        recommended: true,
      },
      { id: "claude-opus-4-5", label: "Claude Opus 4.5" },
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
    ],
  },
  GEMINI: {
    provider: "GEMINI",
    name: "Gemini (Google)",
    defaultModel: GEMINI_DEFAULT_MODEL,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: [
      {
        id: GEMINI_DEFAULT_MODEL,
        label: "Gemini 3.5 Flash-Lite",
        recommended: true,
      },
      { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
      { id: "gemini-3.5-pro", label: "Gemini 3.5 Pro" },
    ],
  },
  OPENAI: {
    provider: "OPENAI",
    name: "OpenAI",
    defaultModel: "gpt-4.1",
    defaultBaseUrl: "https://api.openai.com/v1/chat/completions",
    models: [
      { id: "gpt-4.1", label: "GPT-4.1", recommended: true },
      { id: "gpt-4.1-mini", label: "GPT-4.1 Mini" },
      { id: "o3-mini", label: "o3-mini" },
    ],
  },
  DEEPSEEK: {
    provider: "DEEPSEEK",
    name: "DeepSeek",
    defaultModel: "deepseek-chat",
    defaultBaseUrl: "https://api.deepseek.com/chat/completions",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat (V3)", recommended: true },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner (R1)" },
    ],
  },
};

const EMPTY = {
  model: "",
  apiKey: "",
  baseUrl: "",
  systemPrompt: "",
  temperature: "0.2",
  maxTokens: "2048",
};

function normalizeGeminiModel(rawModel: string): string {
  const trimmed = rawModel.trim().replace(/^models\//i, "");
  if (!trimmed || trimmed.toLowerCase() === "gemini-2.5-flash") {
    return GEMINI_DEFAULT_MODEL;
  }
  return trimmed;
}

function normalizeProviderModels(
  provider: AiProvider,
  models: AiModelOption[] | undefined,
): AiModelOption[] {
  const fallback = FALLBACK_CATALOG[provider].models;
  if (!Array.isArray(models) || models.length === 0) {
    return fallback;
  }
  if (provider !== "GEMINI") {
    return models;
  }

  const normalized = models.map((item) => {
    const id = normalizeGeminiModel(item.id);
    const label =
      item.id === "gemini-2.5-flash" || id === GEMINI_DEFAULT_MODEL
        ? "Gemini 3.5 Flash-Lite"
        : item.label;
    return { ...item, id, label };
  });

  const deduped = new Map<string, AiModelOption>();
  for (const item of normalized) {
    if (!deduped.has(item.id)) {
      deduped.set(item.id, item);
    }
  }
  return Array.from(deduped.values());
}

function mergeCatalog(
  apiProviders: ProviderCatalogItem[] | undefined,
): ProviderCatalogItem[] {
  const map = new Map<AiProvider, ProviderCatalogItem>();
  for (const p of PROVIDER_ORDER) {
    map.set(p, FALLBACK_CATALOG[p]);
  }
  if (Array.isArray(apiProviders)) {
    for (const item of apiProviders) {
      const base = FALLBACK_CATALOG[item.provider];
      const defaultModel =
        item.provider === "GEMINI"
          ? normalizeGeminiModel(item.defaultModel || GEMINI_DEFAULT_MODEL)
          : item.defaultModel || base.defaultModel;
      map.set(item.provider, {
        ...base,
        ...item,
        name: item.name || base.name,
        defaultModel,
        defaultBaseUrl: item.defaultBaseUrl ?? base.defaultBaseUrl,
        models: normalizeProviderModels(item.provider, item.models),
      });
    }
  }
  return PROVIDER_ORDER.map((p) => map.get(p)!);
}

export default function AiScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/ai`;

  const isWide = width >= 960;
  const isTabletOrWide = width >= 640;

  const providers = useOrgQuery<ProviderCatalogItem[]>(orgId, "/ai/providers", {
    select: (raw) => asList<ProviderCatalogItem>(raw),
  });
  const configs = useOrgQuery<AiProviderConfig[]>(orgId, "/ai/configs", {
    select: (raw) => asList<AiProviderConfig>(raw),
  });

  const catalogList = useMemo(
    () => mergeCatalog(providers.data),
    [providers.data],
  );

  const [provider, setProvider] = useState<AiProvider>("CLAUDE");
  const [isActive, setIsActive] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState<{ model: string; text: string } | null>(
    null,
  );
  const form = useForm(EMPTY);
  const { setValues } = form;

  const hasInitializedProvider = useRef(false);

  useEffect(() => {
    hasInitializedProvider.current = false;
  }, [orgId]);

  useEffect(() => {
    if (hasInitializedProvider.current) return;
    if (!configs.data?.length) return;
    const active = configs.data.find((c) => c.isActive);
    if (active) {
      setProvider(active.provider);
      hasInitializedProvider.current = true;
    }
  }, [configs.data]);

  const catalog = useMemo(
    () => catalogList.find((item) => item.provider === provider),
    [catalogList, provider],
  );

  const config = useMemo(() => {
    const found = configs.data?.find((item) => item.provider === provider);
    if (!found) return undefined;
    return {
      ...found,
      model:
        found.provider === "GEMINI"
          ? normalizeGeminiModel(found.model)
          : found.model,
      availableModels: normalizeProviderModels(
        found.provider,
        found.availableModels,
      ),
    };
  }, [configs.data, provider]);

  useEffect(() => {
    const resolvedModel =
      provider === "GEMINI"
        ? normalizeGeminiModel(
            config?.model ?? catalog?.defaultModel ?? GEMINI_DEFAULT_MODEL,
          )
        : (config?.model ?? catalog?.defaultModel ?? "");

    setValues({
      model: resolvedModel,
      apiKey: "",
      baseUrl: config?.baseUrl ?? catalog?.defaultBaseUrl ?? "",
      systemPrompt: config?.systemPrompt ?? "",
      temperature: String(config?.temperature ?? 0.2),
      maxTokens: String(config?.maxTokens ?? 2048),
    });
    setIsActive(config?.isActive ?? true);
    setOutput(null);
  }, [provider, config, catalog, setValues]);

  const modelOptions = useMemo(() => {
    const list = config?.availableModels?.length
      ? config.availableModels
      : (catalog?.models ?? []);
    return list.map((item) => ({
      value: item.id,
      label: item.recommended
        ? `${item.label} · ${t("Recommended")}`
        : item.label,
    }));
  }, [config, catalog, t]);

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/ai/configs"),
    });
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/ai/providers"),
    });
  };

  const v = form.values;
  const temperature = Number(v.temperature.replace(",", "."));
  const maxTokens = Number(v.maxTokens);
  const numbersValid =
    Number.isFinite(temperature) &&
    temperature >= 0 &&
    temperature <= 2 &&
    Number.isInteger(maxTokens) &&
    maxTokens > 0 &&
    maxTokens <= 128000;

  const resolvedSaveModel =
    provider === "GEMINI"
      ? normalizeGeminiModel(v.model.trim())
      : v.model.trim();
  {
    /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
  }
  const save = useMutation({
    mutationFn: () =>
      http<AiProviderConfig>("PUT", `${base}/config`, {
        provider,
        model: resolvedSaveModel,
        ...(v.apiKey.trim() ? { apiKey: v.apiKey.trim() } : {}),
        baseUrl: v.baseUrl.trim() || null,
        systemPrompt: v.systemPrompt.trim() || null,
        temperature,
        maxTokens,
        isActive,
      }),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("AI configuration saved") });
    },
  });

  const remove = useMutation({
    mutationFn: () => http<void>("DELETE", `${base}/configs/${enc(provider)}`),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("AI configuration removed") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const generate = useMutation({
    mutationFn: () => {
      const rawModel = v.model.trim();
      const resolvedModel = rawModel
        ? provider === "GEMINI"
          ? normalizeGeminiModel(rawModel)
          : rawModel
        : undefined;

      return http<{ provider: AiProvider; model: string; output: string }>(
        "POST",
        `${base}/generate`,
        {
          provider,
          ...(resolvedModel ? { model: resolvedModel } : {}),
          prompt: prompt.trim(),
        },
      );
    },
    onSuccess: (result) =>
      setOutput({
        model:
          result.provider === "GEMINI"
            ? normalizeGeminiModel(result.model)
            : result.model,
        text: result.output,
      }),
  });

  const askRemove = async () => {
    const confirmed = await confirm({
      title: t("Remove configuration"),
      message: catalog?.name ?? provider,
      confirmLabel: t("Remove"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate();
  };

  const providerOptions = catalogList.map((item) => ({
    value: item.provider,
    label: item.name,
  }));

  const isModelInOptions = modelOptions.some((opt) => opt.value === v.model);

  return (
    <Screen
      title={t("AI")}
      description={t(
        "Configure the model providers used for enrichment, chat and evaluation.",
      )}
      refreshing={configs.isRefetching || providers.isRefetching}
      onRefresh={() => {
        void providers.refetch();
        void configs.refetch();
      }}
    >
      {providers.isLoading || configs.isLoading ? <SkeletonRows /> : null}
      {providers.error ? (
        <ErrorBox
          message={errorMessage(providers.error)}
          retryLabel={t("Retry")}
          onRetry={() => void providers.refetch()}
        />
      ) : null}
      {configs.error ? (
        <ErrorBox
          message={errorMessage(configs.error)}
          retryLabel={t("Retry")}
          onRetry={() => void configs.refetch()}
        />
      ) : null}

      <Chips
        label={t("Provider")}
        options={providerOptions}
        value={provider}
        onChange={(next) => {
          hasInitializedProvider.current = true;
          setProvider(next as AiProvider);
        }}
      />

      {catalog ? (
        <View
          className={cn(
            "w-full gap-item",
            isWide ? "flex-row items-start" : "flex-col",
          )}
        >
          <View className={cn(isWide ? "min-w-0 flex-[1.35]" : "w-full")}>
            <Card>
              <View className="flex-row flex-wrap items-center justify-between gap-item">
                <SectionTitle>{catalog.name}</SectionTitle>
                <Badge
                  label={
                    config?.id
                      ? config.isActive
                        ? t("Active")
                        : t("Inactive")
                      : t("Not configured")
                  }
                  tone={config?.id && config.isActive ? "success" : "neutral"}
                />
              </View>
              <KeyValue
                label={t("API key")}
                value={
                  config?.maskedApiKey ??
                  (config?.hasApiKey || config?.usingEnvFallback
                    ? t("Using server environment key")
                    : t("Not set"))
                }
                mono
              />
              {!canAdmin ? (
                <Banner tone="info">
                  {t("Only admins and owners can change AI settings.")}
                </Banner>
              ) : null}
              {save.error ? (
                <Banner tone="error">{errorMessage(save.error)}</Banner>
              ) : null}

              <View
                className={cn(
                  "gap-item",
                  isTabletOrWide ? "flex-row items-start" : "flex-col",
                )}
              >
                <View className={cn(isTabletOrWide && "min-w-0 flex-1")}>
                  {modelOptions.length && isModelInOptions ? (
                    <SelectField
                      label={t("Model")}
                      options={modelOptions}
                      value={v.model}
                      onChange={form.set("model")}
                      placeholder={v.model || t("Select a model")}
                    />
                  ) : (
                    <Field
                      label={t("Model")}
                      value={v.model}
                      onChangeText={form.set("model")}
                      mono
                      editable={canAdmin}
                    />
                  )}
                </View>
                <View className={cn(isTabletOrWide && "min-w-0 flex-1")}>
                  <Field
                    label={t("API key")}
                    value={v.apiKey}
                    onChangeText={form.set("apiKey")}
                    secureTextEntry
                    mono
                    editable={canAdmin}
                    autoCorrect={false}
                    hint={
                      config?.hasSavedApiKey
                        ? t("Leave blank to keep the saved key.")
                        : undefined
                    }
                  />
                </View>
              </View>

              <Field
                label={t("Base URL")}
                value={v.baseUrl}
                onChangeText={form.set("baseUrl")}
                mono
                keyboardType="url"
                editable={canAdmin}
              />
              <Field
                label={t("System prompt")}
                value={v.systemPrompt}
                onChangeText={form.set("systemPrompt")}
                area
                editable={canAdmin}
                autoCapitalize="sentences"
              />
              <View className="flex-row flex-wrap gap-item">
                <View className="min-w-[140px] flex-1">
                  <Field
                    label={t("Temperature")}
                    value={v.temperature}
                    onChangeText={form.set("temperature")}
                    keyboardType="decimal-pad"
                    editable={canAdmin}
                  />
                </View>
                <View className="min-w-[140px] flex-1">
                  <Field
                    label={t("Max tokens")}
                    value={v.maxTokens}
                    onChangeText={form.set("maxTokens")}
                    keyboardType="number-pad"
                    editable={canAdmin}
                  />
                </View>
              </View>
              {!numbersValid ? (
                <Body muted>
                  {t(
                    "Temperature must be between 0 and 2, and max tokens a whole number between 1 and 128000.",
                  )}
                </Body>
              ) : null}
              <Toggle
                label={t("Active")}
                value={isActive}
                onChange={setIsActive}
                disabled={!canAdmin}
              />
              {canAdmin ? (
                <View
                  className={cn(
                    "gap-stack",
                    isTabletOrWide ? "flex-row flex-wrap items-center" : "",
                  )}
                >
                  <View className={cn(isTabletOrWide && "flex-1")}>
                    <Btn
                      label={t("Save")}
                      loading={save.isPending}
                      disabled={!resolvedSaveModel || !numbersValid}
                      onPress={() => save.mutate()}
                    />
                  </View>
                  {config?.id ? (
                    <Btn
                      variant="ghost"
                      label={t("Remove configuration")}
                      icon={icons.trash}
                      loading={remove.isPending}
                      onPress={() => void askRemove()}
                    />
                  ) : null}
                </View>
              ) : null}
            </Card>
          </View>

          <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
            <Card>
              <SectionTitle
                detail={t("Send a prompt to check the provider responds.")}
              >
                {t("Test prompt")}
              </SectionTitle>
              <Field
                label={t("Prompt")}
                value={prompt}
                onChangeText={setPrompt}
                area
                autoCapitalize="sentences"
              />
              {generate.error ? (
                <Banner tone="error">{errorMessage(generate.error)}</Banner>
              ) : null}
              <Btn
                variant="secondary"
                label={t("Generate")}
                icon={icons.sparkles}
                loading={generate.isPending}
                disabled={!prompt.trim()}
                onPress={() => generate.mutate()}
              />
              {output ? (
                <View className="gap-stack">
                  <Badge label={output.model} />
                  <Body>{output.text}</Body>
                </View>
              ) : null}
            </Card>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
