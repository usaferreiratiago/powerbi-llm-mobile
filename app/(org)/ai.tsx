// AI: which model providers the organization uses, their keys and a prompt to try them.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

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

const EMPTY = {
  model: "",
  apiKey: "",
  baseUrl: "",
  systemPrompt: "",
  temperature: "0.2",
  maxTokens: "2048",
};

export default function AiScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/ai`;

  const providers = useOrgQuery<ProviderCatalogItem[]>(orgId, "/ai/providers", {
    select: (raw) => asList<ProviderCatalogItem>(raw),
  });
  const configs = useOrgQuery<AiProviderConfig[]>(orgId, "/ai/configs", {
    select: (raw) => asList<AiProviderConfig>(raw),
  });

  const [provider, setProvider] = useState<AiProvider>("CLAUDE");
  const [isActive, setIsActive] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState<{ model: string; text: string } | null>(
    null,
  );
  const form = useForm(EMPTY);
  const { setValues } = form;

  const catalog = providers.data?.find((item) => item.provider === provider);
  const config = configs.data?.find((item) => item.provider === provider);

  useEffect(() => {
    if (
      providers.data?.length &&
      !providers.data.some((item) => item.provider === provider)
    )
      setProvider(providers.data[0].provider);
  }, [providers.data, provider]);

  useEffect(() => {
    setValues({
      model: config?.model ?? catalog?.defaultModel ?? "",
      apiKey: "",
      baseUrl: config?.baseUrl ?? catalog?.defaultBaseUrl ?? "",
      systemPrompt: config?.systemPrompt ?? "",
      temperature: String(config?.temperature ?? 0.2),
      maxTokens: String(config?.maxTokens ?? 2048),
    });
    setIsActive(config?.isActive ?? true);
    setOutput(null);
  }, [config, catalog, setValues]);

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

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/ai/configs"),
    });
  const v = form.values;
  const temperature = Number(v.temperature.replace(",", "."));
  const maxTokens = Number(v.maxTokens);
  const numbersValid =
    Number.isFinite(temperature) &&
    temperature >= 0 &&
    temperature <= 2 &&
    Number.isInteger(maxTokens) &&
    maxTokens > 0;

  const save = useMutation({
    mutationFn: () =>
      http<AiProviderConfig>("PUT", `${base}/config`, {
        provider,
        model: v.model.trim(),
        ...(v.apiKey.trim() ? { apiKey: v.apiKey.trim() } : {}),
        baseUrl: v.baseUrl.trim() || undefined,
        systemPrompt: v.systemPrompt.trim() || undefined,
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
    mutationFn: () =>
      http<{ provider: AiProvider; model: string; output: string }>(
        "POST",
        `${base}/generate`,
        {
          provider,
          model: v.model.trim() || undefined,
          ...(v.baseUrl.trim() ? { baseUrl: v.baseUrl.trim() } : {}),
          prompt: prompt.trim(),
        },
      ),
    onSuccess: (result) =>
      setOutput({ model: result.model, text: result.output }),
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

  const providerOptions = (providers.data ?? []).map((item) => ({
    value: item.provider,
    label: item.name,
  }));

  return (
    <Screen
      title={t("AI")}
      description={t(
        "Configure the model providers used for enrichment, chat and evaluation.",
      )}
      refreshing={configs.isRefetching}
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

      {providerOptions.length ? (
        <Chips
          label={t("Provider")}
          options={providerOptions}
          value={provider}
          onChange={setProvider}
        />
      ) : null}

      {catalog ? (
        <>
          <Card>
            <View className="flex-row items-center justify-between gap-item">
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
                (config?.usingEnvFallback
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
            {modelOptions.length ? (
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
            <View className="flex-row gap-item">
              <View className="flex-1">
                <Field
                  label={t("Temperature")}
                  value={v.temperature}
                  onChangeText={form.set("temperature")}
                  keyboardType="decimal-pad"
                  editable={canAdmin}
                />
              </View>
              <View className="flex-1">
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
                  "Temperature must be between 0 and 2, and max tokens a whole number.",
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
              <View className="gap-stack">
                <Btn
                  label={t("Save")}
                  loading={save.isPending}
                  disabled={!v.model.trim() || !numbersValid}
                  onPress={() => save.mutate()}
                />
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
        </>
      ) : null}
    </Screen>
  );
}

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
