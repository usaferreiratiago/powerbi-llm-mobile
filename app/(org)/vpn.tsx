// VPN: per-organization VPN / Zero Trust gateway settings, connectivity test and session access check.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { trimmedOrUndefined, useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Btn,
  Card,
  ErrorBox,
  Field,
  formatDate,
  icons,
  KeyValue,
  Screen,
  SectionTitle,
  SelectField,
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { errorMessage, http, orgPath } from "@/lib/http";
import { useSession } from "@/lib/session";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

interface VpnProvider {
  code: string;
  label: string;
}

interface VpnConfig {
  organizationId: string;
  configured: boolean;
  source: "database" | "environment";
  provider: string;
  displayName: string | null;
  gatewayHost: string | null;
  gatewayPort: number;
  ztnaTelemetryUrl: string | null;
  profileName: string | null;
  realm: string | null;
  authMethod: string;
  clientId: string | null;
  hasClientSecret: boolean;
  clientSecretHint: string | null;
  hasApiToken: boolean;
  apiTokenHint: string | null;
  allowedCidrs: string[];
  requireZtnaPosture: boolean;
  healthCheckPath: string | null;
  isActive: boolean;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  lastTestLatencyMs: number | null;
  updatedAt: string | null;
}

interface VpnTest {
  healthy: boolean;
  status: string;
  gateway: string | null;
  cidrAllowed: boolean | null;
  ztnaPostureVerified: boolean | null;
  reachability: {
    reachable: boolean;
    latencyMs: number;
    error?: string;
  } | null;
  issues: string[];
}

interface VpnSessionCheck {
  allowed: boolean;
  isActive: boolean;
  clientIp: string;
  inAllowedCidr: boolean;
  ztnaCompliant: boolean;
  profileName: string | null;
}

type Notice = { tone: "info" | "success" | "error"; text: string };

const DEFAULT_PROVIDERS: VpnProvider[] = [
  {
    code: "FORTICLIENT_ZTNA",
    label: "FortiClient VPN & Zero Trust Fabric Agent",
  },
  { code: "FORTINET_EMS", label: "Fortinet FortiClient EMS" },
  { code: "CISCO_ANYCONNECT", label: "Cisco Secure Client / AnyConnect" },
  { code: "GLOBALPROTECT", label: "Palo Alto GlobalProtect" },
  { code: "ZSCALER_ZPA", label: "Zscaler Private Access (ZPA)" },
];

const EMPTY = {
  displayName: "",
  gatewayHost: "",
  gatewayPort: "443",
  ztnaTelemetryUrl: "",
  profileName: "",
  realm: "",
  authMethod: "SAML_SSO",
  clientId: "",
  clientSecret: "",
  apiToken: "",
  allowedCidrs: "",
  healthCheckPath: "",
  testClientIp: "",
  testZtnaTag: "",
  sessionClientIp: "",
  sessionZtnaTag: "",
};

const IPV4_OR_CIDR_REGEX =
  /^(\d{1,3}\.){3}\d{1,3}(\/([0-9]|[12][0-9]|3[0-2]))?$/;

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

function isValidIpOrCidr(entry: string): boolean {
  const trimmed = entry.trim();
  if (!trimmed) return false;
  if (IPV4_OR_CIDR_REGEX.test(trimmed)) {
    const [ipPart] = trimmed.split("/");
    const octets = ipPart.split(".").map(Number);
    return octets.every((o) => Number.isInteger(o) && o >= 0 && o <= 255);
  }
  return trimmed.includes(":");
}

const parseCidrs = (raw: string): string[] =>
  Array.from(
    new Set(
      raw
        .split(/[\n,]+/)
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  );

export default function VpnScreen() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, organization, canAdmin } = useOrg();
  const { token } = useSession();
  const base = useMemo(() => (orgId ? `${orgPath(orgId)}/vpn` : ""), [orgId]);

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const providersQuery = useOrgQuery<VpnProvider[]>(orgId, "/vpn/providers", {
    enabled: Boolean(orgId),
    select: (raw) => {
      const list = (raw as { providers?: VpnProvider[] } | null)?.providers;
      return Array.isArray(list) && list.length > 0 ? list : DEFAULT_PROVIDERS;
    },
  });

  const config = useOrgQuery<VpnConfig>(orgId, "/vpn/config", {
    enabled: Boolean(orgId),
  });

  const form = useForm(EMPTY);
  const setValuesRef = useRef(form.setValues);
  setValuesRef.current = form.setValues;

  const [provider, setProvider] = useState("FORTICLIENT_ZTNA");
  const [requireZtnaPosture, setRequireZtnaPosture] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [probeReachability, setProbeReachability] = useState(false);
  const [testResult, setTestResult] = useState<VpnTest | null>(null);
  const [sessionResult, setSessionResult] = useState<VpnSessionCheck | null>(
    null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setTestResult(null);
    setSessionResult(null);
    setNotice(null);
  }, [orgId]);

  useEffect(() => {
    const cfg = config.data;
    if (!cfg) return;
    setProvider(cfg.provider || "FORTICLIENT_ZTNA");
    setValuesRef.current((current) => ({
      ...current,
      displayName: cfg.displayName ?? "",
      gatewayHost: cfg.gatewayHost ?? "",
      gatewayPort: String(cfg.gatewayPort ?? 443),
      ztnaTelemetryUrl: cfg.ztnaTelemetryUrl ?? "",
      profileName: cfg.profileName ?? "",
      realm: cfg.realm ?? "",
      authMethod: cfg.authMethod || "SAML_SSO",
      clientId: cfg.clientId ?? "",
      clientSecret: "",
      apiToken: "",
      allowedCidrs: Array.isArray(cfg.allowedCidrs)
        ? cfg.allowedCidrs.join("\n")
        : "",
      healthCheckPath: cfg.healthCheckPath ?? "",
    }));
    setRequireZtnaPosture(Boolean(cfg.requireZtnaPosture));
    setIsActive(Boolean(cfg.isActive));
  }, [config.data]);

  const v = form.values;
  const providers = useMemo(
    () =>
      Array.isArray(providersQuery.data) && providersQuery.data.length > 0
        ? providersQuery.data
        : DEFAULT_PROVIDERS,
    [providersQuery.data],
  );

  const configQueryKey = useMemo(
    () => qk.feature(orgId, "/vpn/config"),
    [orgId],
  );

  const refreshConfig = () => {
    void queryClient.invalidateQueries({ queryKey: configQueryKey });
  };

  const save = useMutation({
    mutationFn: () => {
      if (!orgId || !base) {
        throw new Error(
          t("Select an organization before saving VPN settings."),
        );
      }

      const port = Number(v.gatewayPort);
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        throw new Error(t("Gateway port must be between 1 and 65535."));
      }

      const telemetryUrl = v.ztnaTelemetryUrl.trim();
      if (telemetryUrl && !isValidHttpsOrHttpUrl(telemetryUrl)) {
        throw new Error(
          t("Zero Trust telemetry URL must be a valid HTTP or HTTPS URL."),
        );
      }

      const cidrs = parseCidrs(v.allowedCidrs);
      const invalidCidr = cidrs.find((entry) => !isValidIpOrCidr(entry));
      if (invalidCidr) {
        throw new Error(
          t("Invalid CIDR or IP address: {{entry}}", { entry: invalidCidr }),
        );
      }

      const healthPath = v.healthCheckPath.trim();
      if (healthPath && !healthPath.startsWith("/")) {
        throw new Error(t("Health check path must start with '/'."));
      }

      return http<VpnConfig>("PUT", `${base}/config`, {
        provider,
        displayName: trimmedOrUndefined(v.displayName) ?? null,
        gatewayHost: trimmedOrUndefined(v.gatewayHost) ?? null,
        gatewayPort: port,
        ztnaTelemetryUrl: telemetryUrl || null,
        profileName: trimmedOrUndefined(v.profileName) ?? null,
        realm: trimmedOrUndefined(v.realm) ?? null,
        authMethod: v.authMethod.trim().toUpperCase() || "SAML_SSO",
        clientId: trimmedOrUndefined(v.clientId) ?? null,
        ...(v.clientSecret.trim()
          ? { clientSecret: v.clientSecret.trim() }
          : {}),
        ...(v.apiToken.trim() ? { apiToken: v.apiToken.trim() } : {}),
        allowedCidrs: cidrs,
        healthCheckPath: healthPath || null,
        requireZtnaPosture,
        isActive,
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(configQueryKey, updated);
      setValuesRef.current((current) => ({
        ...current,
        clientSecret: "",
        apiToken: "",
      }));
      setNotice({
        tone: "success",
        text: t("Organization VPN configuration saved."),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(
          error,
          t("Unable to save organization VPN configuration."),
        ),
      }),
  });

  const test = useMutation({
    mutationFn: () => {
      if (!orgId || !base) {
        throw new Error(t("Select an organization before running VPN test."));
      }
      const clientIp = v.testClientIp.trim();
      if (clientIp && !isValidIpOrCidr(clientIp)) {
        throw new Error(t("Enter a valid client IP address to test."));
      }
      return http<VpnTest>("POST", `${base}/test`, {
        ...(clientIp ? { clientIp } : {}),
        ...(v.testZtnaTag.trim() ? { ztnaTag: v.testZtnaTag.trim() } : {}),
        probeReachability,
      });
    },
    onSuccess: (result) => {
      setTestResult({
        ...result,
        issues: Array.isArray(result.issues) ? result.issues : [],
      });
      refreshConfig();
      setNotice({
        tone: result.healthy ? "success" : "info",
        text: result.healthy
          ? t("VPN connectivity and policy check passed (HEALTHY).")
          : t("VPN check completed with status: {{status}}.", {
              status: result.status,
            }),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(error, t("Unable to run VPN test.")),
      }),
  });

  const checkSession = useMutation({
    mutationFn: () => {
      if (!orgId || !base) {
        throw new Error(
          t("Select an organization before checking session access."),
        );
      }
      const clientIp = v.sessionClientIp.trim();
      if (!clientIp || !isValidIpOrCidr(clientIp)) {
        throw new Error(t("Enter a valid source client IP address."));
      }
      return http<VpnSessionCheck>("POST", `${base}/session-check`, {
        clientIp,
        ...(v.sessionZtnaTag.trim()
          ? { ztnaTag: v.sessionZtnaTag.trim() }
          : {}),
      });
    },
    onSuccess: (result) => {
      setSessionResult(result);
      setNotice({
        tone: result.allowed ? "success" : "info",
        text: result.allowed
          ? t("Session allowed for {{clientIp}}.", {
              clientIp: result.clientIp,
            })
          : t("Session denied for {{clientIp}}.", {
              clientIp: result.clientIp,
            }),
      });
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(error, t("Unable to evaluate VPN session access.")),
      }),
  });

  const cfg = config.data;
  const yesNo = (value: boolean | null | undefined) =>
    value == null ? "—" : value ? t("Yes") : t("No");

  const isBusy = save.isPending || test.isPending || checkSession.isPending;

  return (
    <Screen
      title={t("VPN")}
      description={t("Multi-Tenant VPN & Zero Trust Gateway")}
      refreshing={config.isRefetching || providersQuery.isRefetching}
      onRefresh={() => {
        void config.refetch();
        void providersQuery.refetch();
      }}
    >
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      {config.isLoading ? <SkeletonRows rows={2} /> : null}
      {config.error ? (
        <ErrorBox
          message={errorMessage(
            config.error,
            t("Unable to load VPN configuration."),
          )}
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
        <View
          className={cn(isWide ? "min-w-0 flex-1 gap-item" : "w-full gap-item")}
        >
          <Card>
            <KeyValue
              label={t("Organization")}
              value={organization?.name ?? orgId}
            />
            <KeyValue
              label={t("Session")}
              value={token ? t("Authenticated") : t("Unauthenticated")}
            />
            <KeyValue
              label={t("Configured")}
              value={
                <StatusBadge
                  status={cfg?.configured ? "ACTIVE" : "INACTIVE"}
                  label={cfg?.configured ? t("Configured") : t("None")}
                />
              }
            />
            {cfg ? (
              <KeyValue label={t("Source")} value={t(cfg.source)} />
            ) : null}
            <KeyValue
              label={t("Status")}
              value={
                cfg?.lastTestStatus ? (
                  <StatusBadge status={cfg.lastTestStatus} />
                ) : (
                  t("Not tested")
                )
              }
            />
            {cfg?.lastTestedAt ? (
              <KeyValue
                label={t("Last test")}
                value={`${formatDate(cfg.lastTestedAt, i18n.language)}${
                  cfg.lastTestLatencyMs != null
                    ? ` · ${cfg.lastTestLatencyMs} ms`
                    : ""
                }`}
              />
            ) : null}
          </Card>

          <Card>
            <SectionTitle>{t("Connection & Posture Test")}</SectionTitle>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Client IP to Validate (optional)")}
                  value={v.testClientIp}
                  onChangeText={form.set("testClientIp")}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Zero Trust / Fabric Agent Tag (optional)")}
                  value={v.testZtnaTag}
                  onChangeText={form.set("testZtnaTag")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <Toggle
              label={t("Perform live TCP reachability probe to gateway port")}
              value={probeReachability}
              onChange={setProbeReachability}
            />
            <Btn
              variant="secondary"
              label={t("Run VPN Test")}
              icon={icons.play}
              loading={test.isPending}
              disabled={!orgId || isBusy}
              onPress={() => test.mutate()}
            />
            {testResult ? (
              <>
                <KeyValue
                  label={t("Status")}
                  value={
                    <StatusBadge
                      status={
                        testResult.healthy ? "HEALTHY" : testResult.status
                      }
                      label={testResult.status}
                    />
                  }
                />
                {testResult.gateway ? (
                  <KeyValue
                    label={t("Gateway")}
                    value={testResult.gateway}
                    mono
                  />
                ) : null}
                <KeyValue
                  label={t("CIDR allowed")}
                  value={yesNo(testResult.cidrAllowed)}
                />
                <KeyValue
                  label={t("Zero Trust posture verified")}
                  value={yesNo(testResult.ztnaPostureVerified)}
                />
                {testResult.reachability ? (
                  <KeyValue
                    label={t("Reachability")}
                    value={
                      testResult.reachability.reachable
                        ? `${testResult.reachability.latencyMs} ms`
                        : testResult.reachability.error || t("No")
                    }
                  />
                ) : null}
                {testResult.issues.length > 0 ? (
                  <Banner tone="info">{testResult.issues.join("\n")}</Banner>
                ) : null}
              </>
            ) : null}
          </Card>
          {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
          <Card>
            <SectionTitle>{t("Session Access Check")}</SectionTitle>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Source Client IP")}
                  value={v.sessionClientIp}
                  onChangeText={form.set("sessionClientIp")}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Zero Trust / Fabric Agent Tag (optional)")}
                  value={v.sessionZtnaTag}
                  onChangeText={form.set("sessionZtnaTag")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <Btn
              variant="secondary"
              label={t("Check Session Access")}
              icon={icons.shield}
              loading={checkSession.isPending}
              disabled={!orgId || isBusy || !v.sessionClientIp.trim()}
              onPress={() => checkSession.mutate()}
            />
            {sessionResult ? (
              <>
                <KeyValue
                  label={t("Session")}
                  value={
                    <StatusBadge
                      status={sessionResult.allowed ? "ACTIVE" : "INACTIVE"}
                      label={sessionResult.allowed ? t("Allowed") : t("Denied")}
                    />
                  }
                />
                <KeyValue
                  label={t("Source Client IP")}
                  value={sessionResult.clientIp}
                  mono
                />
                <KeyValue
                  label={t("In allowed CIDR")}
                  value={yesNo(sessionResult.inAllowedCidr)}
                />
                <KeyValue
                  label={t("Zero Trust compliant")}
                  value={yesNo(sessionResult.ztnaCompliant)}
                />
                {sessionResult.profileName ? (
                  <KeyValue
                    label={t("VPN Profile / Tunnel Name")}
                    value={sessionResult.profileName}
                  />
                ) : null}
              </>
            ) : null}
          </Card>
        </View>

        <View className={cn(isWide ? "min-w-0 flex-[1.4]" : "w-full")}>
          <Card>
            <SectionTitle>{t("Organization VPN Configuration")}</SectionTitle>
            {canAdmin === false ? (
              <Banner tone="info">
                {t("Only admins and owners can modify VPN gateway settings.")}
              </Banner>
            ) : null}
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <SelectField
                  label={t("VPN / ZTNA Provider")}
                  options={providers.map((item) => ({
                    value: item.code,
                    label: t(item.label),
                  }))}
                  value={provider}
                  onChange={setProvider}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Profile Display Name")}
                  value={v.displayName}
                  onChangeText={form.set("displayName")}
                  placeholder={t("Corporate FortiClient Zero Trust Fabric")}
                  autoCapitalize="words"
                />
              </View>
            </View>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-[2]")}>
                <Field
                  label={t("VPN Gateway Host / IP")}
                  value={v.gatewayHost}
                  onChangeText={form.set("gatewayHost")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[140px] flex-1")}>
                <Field
                  label={t("Gateway Port")}
                  value={v.gatewayPort}
                  onChangeText={form.set("gatewayPort")}
                  keyboardType="number-pad"
                  mono
                />
              </View>
            </View>
            <Field
              label={t("Zero Trust Telemetry / EMS URL (optional)")}
              value={v.ztnaTelemetryUrl}
              onChangeText={form.set("ztnaTelemetryUrl")}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              mono
            />
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("VPN Profile / Tunnel Name")}
                  value={v.profileName}
                  onChangeText={form.set("profileName")}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
                <Field
                  label={t("Realm / User Group (optional)")}
                  value={v.realm}
                  onChangeText={form.set("realm")}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
                <Field
                  label={t("Authentication Method")}
                  value={v.authMethod}
                  onChangeText={form.set("authMethod")}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <Field
              label={t("Client ID / App Identifier (optional)")}
              value={v.clientId}
              onChangeText={form.set("clientId")}
              autoCapitalize="none"
              autoCorrect={false}
              mono
            />
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Client Secret / PSK (optional)")}
                  value={v.clientSecret}
                  onChangeText={form.set("clientSecret")}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                  placeholder={
                    cfg?.hasClientSecret
                      ? t("Saved (enter a new value to rotate)")
                      : t("Enter client secret or pre-shared key")
                  }
                  hint={cfg?.clientSecretHint ?? undefined}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Telemetry / Management API Token (optional)")}
                  value={v.apiToken}
                  onChangeText={form.set("apiToken")}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                  placeholder={
                    cfg?.hasApiToken
                      ? t("Saved (enter a new value to rotate)")
                      : t("Enter EMS or gateway API token")
                  }
                  hint={cfg?.apiTokenHint ?? undefined}
                />
              </View>
            </View>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View
                className={cn(isTabletOrWide && "min-w-[240px] flex-[1.4]")}
              >
                <Field
                  label={t("Allowed CIDRs")}
                  value={v.allowedCidrs}
                  onChangeText={form.set("allowedCidrs")}
                  area
                  mono
                  autoCapitalize="none"
                  autoCorrect={false}
                  hint={t("One per line or comma-separated")}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Health Check Path (optional)")}
                  value={v.healthCheckPath}
                  onChangeText={form.set("healthCheckPath")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  mono
                />
              </View>
            </View>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Toggle
                  label={t("Require Zero Trust Fabric Agent / posture tag")}
                  value={requireZtnaPosture}
                  onChange={setRequireZtnaPosture}
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Toggle
                  label={t("VPN integration active")}
                  value={isActive}
                  onChange={setIsActive}
                />
              </View>
            </View>
            <View
              className={cn(
                "gap-stack",
                isTabletOrWide && "flex-row justify-end",
              )}
            >
              <Btn
                label={t("Save VPN Configuration")}
                loading={save.isPending}
                disabled={!orgId || isBusy || canAdmin === false}
                onPress={() => save.mutate()}
              />
            </View>
          </Card>
        </View>
      </View>
    </Screen>
  );
}
