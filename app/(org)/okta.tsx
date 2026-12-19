// Okta: per-organization OIDC single sign-on settings and the sign-in / account-linking flow.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
    Banner,
    Body,
    Btn,
    Card,
    CodeBlock,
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

export default function OktaScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, organization } = useOrg();
  const { token } = useSession();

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
    const data = config.data;
    if (!data) return;
    setValues({
      issuer: data.issuer ?? "",
      clientId: data.clientId ?? "",
      clientSecret: "",
      redirectUri: data.redirectUri ?? "",
      scopes: data.scopes || "openid profile email",
    });
    setIsActive(data.isActive);
  }, [config.data, setValues]);

  const v = form.values;

  const save = useMutation({
    mutationFn: () =>
      http<OktaConfig>("PUT", `${orgPath(orgId)}/okta/config`, {
        issuer: v.issuer.trim(),
        clientId: v.clientId.trim(),
        ...(v.clientSecret.trim()
          ? { clientSecret: v.clientSecret.trim() }
          : {}),
        redirectUri: v.redirectUri.trim(),
        scopes: v.scopes.trim(),
        isActive,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(qk.feature(orgId, "/okta/config"), updated);
      setNotice({
        tone: "success",
        text: t("Organization Okta configuration saved."),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(error, "Unable to save organization Okta settings."),
      }),
  });

  const flow = useMutation({
    mutationFn: async ({ mode, open }: { mode: FlowMode; open: boolean }) => {
      setNotice(null);
      const params = [
        `mode=${mode}`,
        `organizationId=${enc(orgId)}`,
        ...(v.issuer.trim() ? [`issuer=${enc(v.issuer.trim())}`] : []),
      ].join("&");
      const data = await http<{ authorizationUrl: string }>(
        "GET",
        `/auth/okta/${mode}?${params}`,
        undefined,
        { auth: mode === "link" },
      );
      setAuthorizationUrl(data.authorizationUrl);
      if (!open) {
        setNotice({
          tone: "info",
          text: t("Okta authorization URL generated."),
        });
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(
        data.authorizationUrl,
        Linking.createURL("/"),
      );
      if (result.type !== "success") return;
      const query = Linking.parse(result.url).queryParams ?? {};
      const parts = CALLBACK_KEYS.flatMap((key) => {
        const value = query[key];
        return typeof value === "string" && value
          ? [`${key}=${enc(value)}`]
          : [];
      });
      if (parts.length === 0) return;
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
        text: errorMessage(error, "Unable to initiate Okta authentication."),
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
        {data ? <KeyValue label={t("Source")} value={t(data.source)} /> : null}
        {data?.clientSecretHint ? (
          <KeyValue label={t("Secret")} value={data.clientSecretHint} mono />
        ) : null}
        {data?.updatedAt ? (
          <KeyValue
            label={t("Updated")}
            value={formatDate(data.updatedAt, i18n.language)}
          />
        ) : null}
      </Card>

      <Card>
        <SectionTitle>{t("Organization Okta Configuration")}</SectionTitle>
        <Field
          label={t("Okta Issuer URL")}
          value={v.issuer}
          onChangeText={form.set("issuer")}
          placeholder="https://your-org.okta.com/oauth2/default"
          keyboardType="url"
          autoCorrect={false}
          mono
        />
        <Field
          label={t("Okta Client ID")}
          value={v.clientId}
          onChangeText={form.set("clientId")}
          placeholder="0oa1234567890abcdef"
          autoCorrect={false}
          mono
        />
        <Field
          label={t("Okta Client Secret")}
          value={v.clientSecret}
          onChangeText={form.set("clientSecret")}
          secureTextEntry
          mono
          placeholder={
            data?.hasClientSecret
              ? t("Saved (enter a new value to replace)")
              : t("Enter Okta client secret")
          }
        />
        <Field
          label={t("Redirect URI")}
          value={v.redirectUri}
          onChangeText={form.set("redirectUri")}
          keyboardType="url"
          autoCorrect={false}
          mono
        />
        <Field
          label={t("OIDC Scopes")}
          value={v.scopes}
          onChangeText={form.set("scopes")}
          placeholder="openid profile email"
          autoCorrect={false}
          mono
        />
        <Toggle
          label={t("Okta SSO active for this organization")}
          value={isActive}
          onChange={setIsActive}
        />
        <Btn
          label={t("Save Okta Configuration")}
          loading={save.isPending}
          disabled={!v.issuer.trim() || !v.clientId.trim()}
          onPress={() => save.mutate()}
        />
      </Card>

      <Card>
        <SectionTitle>{t("Okta Authorization Flow")}</SectionTitle>
        <Btn
          label={t("Sign in with Okta")}
          icon={icons.lock}
          loading={busy("login", true)}
          disabled={flow.isPending}
          onPress={() => flow.mutate({ mode: "login", open: true })}
        />
        <Btn
          variant="secondary"
          label={t("Link Okta to Current User")}
          loading={busy("link", true)}
          disabled={flow.isPending || !token}
          onPress={() => flow.mutate({ mode: "link", open: true })}
        />
        <Btn
          variant="ghost"
          label={t("Preview Login URL")}
          icon={icons.eye}
          loading={busy("login", false)}
          disabled={flow.isPending}
          onPress={() => flow.mutate({ mode: "login", open: false })}
        />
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
                void Clipboard.setStringAsync(authorizationUrl).then(() =>
                  toast.show({ message: t("Copied") }),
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
    </Screen>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
