// Okta: per-organization OIDC single sign-on settings and the sign-in / account-linking flow.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Body,
  Btn,
  Card,
  CodeBlock,
  ErrorBox,
  Field,
  formatDate,
  icons,
  KeyValue,
  pretty,
  Screen,
  SectionTitle,
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { enc, errorMessage, http, orgPath } from "@/lib/http";
import { session, useSession } from "@/lib/session";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

interface OktaConfig {
  organizationId: string;
  configured: boolean;
  source: "database" | "environment";
  issuer: string | null;
  clientId: string | null;
  hasClientSecret: boolean;
  clientSecretHint: string | null;
  redirectUri: string | null;
  scopes: string;
  isActive: boolean;
  updatedAt: string | null;
}

interface OktaCallback {
  accessToken?: string;
  tokenType?: string;
  organizationId?: string | null;
  linked?: boolean;
  message?: string;
  user?: { id: string; email: string; name: string };
}

type FlowMode = "login" | "link";
type Notice = { tone: "info" | "success" | "error"; text: string };

const EMPTY = {
  issuer: "",
  clientId: "",
  clientSecret: "",
  redirectUri: "",
  scopes: "openid profile email",
};

const CALLBACK_KEYS = ["code", "state", "error", "error_description"] as const;

function isValidHttpsOrHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeScopes(raw: string): string {
  const parts = raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(parts));
  if (!unique.includes("openid")) unique.unshift("openid");
  return unique.join(" ");
}

export default function OktaScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, organization, canAdmin } = useOrg();
  const { token } = useSession();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const configQueryKey = useMemo(
    () => qk.feature(orgId, "/okta/config"),
    [orgId],
  );

  const config = useOrgQuery<OktaConfig>(orgId, "/okta/config");
  const form = useForm(EMPTY);
  const { setValues } = form;

  const [isActive, setIsActive] = useState(true);
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [callbackResult, setCallbackResult] = useState<OktaCallback | null>(
    null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setAuthorizationUrl(null);
    setCallbackResult(null);
    setNotice(null);
  }, [orgId]);

  useEffect(() => {
    const data = config.data;
    if (!data) return;
    setValues({
      issuer: data.issuer ?? "",
      clientId: data.clientId ?? "",
      clientSecret: "",
      redirectUri: data.redirectUri ?? "",
      scopes: data.scopes || "openid profile email",
    });
    setIsActive(Boolean(data.isActive));
  }, [config.data, setValues]);

  const v = form.values;
  const issuerValid = isValidHttpsOrHttpUrl(v.issuer);
  const redirectValid =
    !v.redirectUri.trim() || isValidHttpsOrHttpUrl(v.redirectUri);
  const canSave =
    Boolean(canAdmin) &&
    issuerValid &&
    Boolean(v.clientId.trim()) &&
    redirectValid;

  const save = useMutation({
    mutationFn: () => {
      if (!issuerValid) {
        throw new Error(t("Enter a valid Okta Issuer URL."));
      }
      if (!redirectValid) {
        throw new Error(t("Enter a valid Redirect URI."));
      }
      const normalizedScopes = normalizeScopes(v.scopes);
      return http<OktaConfig>("PUT", `${orgPath(orgId)}/okta/config`, {
        issuer: v.issuer.trim().replace(/\/+$/, ""),
        clientId: v.clientId.trim(),
        ...(v.clientSecret.trim()
          ? { clientSecret: v.clientSecret.trim() }
          : {}),
        redirectUri: v.redirectUri.trim() || null,
        scopes: normalizedScopes,
        isActive,
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(configQueryKey, updated);
      setValues({
        issuer: updated.issuer ?? "",
        clientId: updated.clientId ?? "",
        clientSecret: "",
        redirectUri: updated.redirectUri ?? "",
        scopes: updated.scopes || "openid profile email",
      });
      setNotice({
        tone: "success",
        text: t("Organization Okta configuration saved."),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(
          error,
          t("Unable to save organization Okta settings."),
        ),
      }),
  });

  const flow = useMutation({
    mutationFn: async ({ mode, open }: { mode: FlowMode; open: boolean }) => {
      setNotice(null);
      if (mode === "link" && !token) {
        throw new Error(t("Sign in first to link an Okta account."));
      }

      const params = new URLSearchParams();
      params.set("mode", mode);
      params.set("organizationId", orgId);
      if (v.issuer.trim()) {
        params.set("issuer", v.issuer.trim().replace(/\/+$/, ""));
      }

      const data = await http<{ authorizationUrl: string }>(
        "GET",
        `/auth/okta/${mode}?${params.toString()}`,
        undefined,
        { auth: mode === "link" },
      );

      if (
        !data?.authorizationUrl ||
        !isValidHttpsOrHttpUrl(data.authorizationUrl)
      ) {
        throw new Error(
          t("Invalid Okta authorization URL returned by server."),
        );
      }

      setAuthorizationUrl(data.authorizationUrl);
      if (!open) {
        setNotice({
          tone: "info",
          text: t("Okta authorization URL generated."),
        });
        return;
      }

      const redirectUrl = Linking.createURL("/");
      const result = await WebBrowser.openAuthSessionAsync(
        data.authorizationUrl,
        redirectUrl,
      );

      if (result.type === "cancel" || result.type === "dismiss") {
        setNotice({
          tone: "info",
          text: t("Okta sign-in was cancelled."),
        });
        return;
      }
      if (result.type !== "success" || !result.url) {
        throw new Error(t("Okta authentication did not complete."));
      }

      const query = Linking.parse(result.url).queryParams ?? {};
      const oauthError =
        typeof query.error === "string" && query.error ? query.error : null;
      if (oauthError) {
        const desc =
          typeof query.error_description === "string" && query.error_description
            ? `: ${query.error_description}`
            : "";
        throw new Error(`${oauthError}${desc}`);
      }

      const parts = CALLBACK_KEYS.flatMap((key) => {
        const value = query[key];
        return typeof value === "string" && value
          ? [`${key}=${enc(value)}`]
          : [];
      });
      if (parts.length === 0) {
        throw new Error(
          t("Okta callback returned no authorization parameters."),
        );
      }

      const callback = await http<OktaCallback>(
        "GET",
        `/auth/okta/callback?${parts.join("&")}`,
      );
      setCallbackResult(callback);

      if (callback.accessToken) {
        session.setToken(callback.accessToken);
        void queryClient.invalidateQueries({ queryKey: qk.me });
      }

      setNotice({
        tone: "success",
        text: callback.linked
          ? callback.message || t("Okta account linked successfully.")
          : t("Signed in with Okta successfully."),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(error, t("Unable to initiate Okta authentication.")),
      }),
  });

  const busy = (mode: FlowMode, open: boolean) =>
    flow.isPending &&
    flow.variables?.mode === mode &&
    flow.variables.open === open;

  const data = config.data;

  return (
    <Screen
      title={t("Okta")}
      description={t("Multi-Tenant Okta Single Sign-On (OIDC)")}
      refreshing={config.isRefetching}
      onRefresh={() => void config.refetch()}
    >
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      {config.isLoading ? <SkeletonRows rows={2} /> : null}
      {config.error ? (
        <ErrorBox
          message={errorMessage(config.error)}
          retryLabel={t("Retry")}
          onRetry={() => void config.refetch()}
        />
      ) : null}

      <View
        className={cn(
          "w-full gap-item",
          isWide ? "flex-row items-start" : "flex-col",
        )}
      >
        <View className={cn(isWide ? "min-w-0 flex-1" : "w-full gap-item")}>
          <Card>
            <KeyValue
              label={t("Organization")}
              value={organization?.name ?? orgId}
            />
            <KeyValue
              label={t("Session Token")}
              value={token ? t("Present") : t("Not signed in")}
            />
            <KeyValue
              label={t("Configured")}
              value={
                <StatusBadge
                  status={data?.configured ? "ACTIVE" : "INACTIVE"}
                  label={data?.configured ? t("Configured") : t("Not set")}
                />
              }
            />
            {data ? (
              <KeyValue label={t("Source")} value={t(data.source)} />
            ) : null}
            {data?.clientSecretHint ? (
              <KeyValue
                label={t("Secret")}
                value={data.clientSecretHint}
                mono
              />
            ) : null}
            {data?.updatedAt ? (
              <KeyValue
                label={t("Updated")}
                value={formatDate(data.updatedAt, i18n.language)}
              />
            ) : null}
          </Card>
          {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
          <Card>
            <SectionTitle>{t("Okta Authorization Flow")}</SectionTitle>
            <View
              className={cn(
                "gap-stack",
                isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
                <Btn
                  label={t("Sign in with Okta")}
                  icon={icons.lock}
                  loading={busy("login", true)}
                  disabled={flow.isPending}
                  onPress={() => flow.mutate({ mode: "login", open: true })}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
                <Btn
                  variant="secondary"
                  label={t("Link Okta to Current User")}
                  loading={busy("link", true)}
                  disabled={flow.isPending || !token}
                  onPress={() => flow.mutate({ mode: "link", open: true })}
                />
              </View>
              <Btn
                variant="ghost"
                label={t("Preview Login URL")}
                icon={icons.eye}
                loading={busy("login", false)}
                disabled={flow.isPending}
                onPress={() => flow.mutate({ mode: "login", open: false })}
              />
            </View>
            {authorizationUrl ? (
              <>
                <Body muted>{t("Generated Authorization URL")}</Body>
                <CodeBlock maxHeight={160}>{authorizationUrl}</CodeBlock>
                <Btn
                  small
                  variant="secondary"
                  label={t("Copy")}
                  icon={icons.copy}
                  onPress={() =>
                    void Clipboard.setStringAsync(authorizationUrl)
                      .then(() => toast.show({ message: t("Copied") }))
                      .catch(() =>
                        toast.show({ message: t("Unable to copy URL.") }),
                      )
                  }
                />
              </>
            ) : null}
          </Card>

          {callbackResult ? (
            <Card>
              <SectionTitle>{t("Latest Okta Callback Result")}</SectionTitle>
              <CodeBlock>
                {pretty({
                  ...callbackResult,
                  accessToken: callbackResult.accessToken ? "••••" : undefined,
                })}
              </CodeBlock>
            </Card>
          ) : null}
        </View>

        <View className={cn(isWide ? "min-w-0 flex-[1.35]" : "w-full")}>
          <Card>
            <SectionTitle>{t("Organization Okta Configuration")}</SectionTitle>
            {!canAdmin ? (
              <Banner tone="info">
                {t("Only admins and owners can modify Okta SSO settings.")}
              </Banner>
            ) : null}
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[240px] flex-1")}>
                <Field
                  label={t("Okta Issuer URL")}
                  value={v.issuer}
                  onChangeText={(text) => {
                    setNotice(null);
                    form.set("issuer")(text);
                  }}
                  editable={Boolean(canAdmin)}
                  placeholder="https://your-org.okta.com/oauth2/default"
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Okta Client ID")}
                  value={v.clientId}
                  onChangeText={(text) => {
                    setNotice(null);
                    form.set("clientId")(text);
                  }}
                  editable={Boolean(canAdmin)}
                  placeholder="0oa1234567890abcdef"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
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
                <Field
                  label={t("Okta Client Secret")}
                  value={v.clientSecret}
                  onChangeText={form.set("clientSecret")}
                  editable={Boolean(canAdmin)}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                  placeholder={
                    data?.hasClientSecret
                      ? t("Saved (enter a new value to replace)")
                      : t("Enter Okta client secret")
                  }
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("OIDC Scopes")}
                  value={v.scopes}
                  onChangeText={form.set("scopes")}
                  editable={Boolean(canAdmin)}
                  placeholder="openid profile email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <Field
              label={t("Redirect URI")}
              value={v.redirectUri}
              onChangeText={(text) => {
                setNotice(null);
                form.set("redirectUri")(text);
              }}
              editable={Boolean(canAdmin)}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              mono
            />
            <Toggle
              label={t("Okta SSO active for this organization")}
              value={isActive}
              onChange={canAdmin ? setIsActive : () => undefined}
            />
            {canAdmin ? (
              <View
                className={cn(
                  "gap-stack",
                  isTabletOrWide && "flex-row justify-end",
                )}
              >
                <Btn
                  label={t("Save Okta Configuration")}
                  loading={save.isPending}
                  disabled={!canSave}
                  onPress={() => save.mutate()}
                />
              </View>
            ) : null}
          </Card>
        </View>
      </View>
    </Screen>
  );
}
