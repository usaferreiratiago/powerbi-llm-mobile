// Fabric: Microsoft Fabric / Power BI MCP connection, its settings, tools and a raw JSON-RPC console.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, useWindowDimensions, View } from "react-native";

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
  CodeBlock,
  ErrorBox,
  Field,
  icons,
  KeyValue,
  pretty,
  Screen,
  SectionTitle,
  Sheet,
  SkeletonRows,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

interface FabricConfig {
  configured?: boolean;
  source?: string;
  entraClientId?: string | null;
  entraTenantId?: string | null;
  entraRedirectUri?: string | null;
  entraClientSecretHint?: string | null;
  pbiTenantId?: string | null;
  pbiClientId?: string | null;
  pbiWorkspaceId?: string | null;
  pbiDatasetId?: string | null;
  pbiClientSecretHint?: string | null;
  mcpEndpoint?: string;
  isActive?: boolean;
}

interface FabricStatus {
  endpoint: string;
  queryTool?: string;
  schemaTool?: string;
  oauthScope?: string;
  configSource?: string;
  hasDefaultToken: boolean;
  hasServicePrincipal?: boolean;
  requiresDelegatedUserToken?: boolean;
  hasAccessTokenConfigured?: boolean;
  pbiWorkspaceId?: string | null;
  pbiDatasetId?: string | null;
  semanticModelId?: string | null;
  semanticModelCount: number;
}

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface JsonRpcResponse<T = unknown> {
  jsonrpc?: string;
  id?: string | number | null;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

type FabricTab = "tools" | "rpc";

const DEFAULT_MCP_ENDPOINT = "https://api.fabric.microsoft.com/v1/mcp/powerbi";

const EMPTY: Record<string, string> = {
  pbiTenantId: "",
  pbiClientId: "",
  pbiClientSecret: "",
  pbiWorkspaceId: "",
  pbiDatasetId: "",
  entraTenantId: "",
  entraClientId: "",
  entraClientSecret: "",
  entraRedirectUri: "",
  mcpEndpoint: DEFAULT_MCP_ENDPOINT,
};

const SETTINGS_FIELDS: {
  key: string;
  label: string;
  secret?: boolean;
}[] = [
  { key: "pbiTenantId", label: "Power BI tenant ID" },
  { key: "pbiClientId", label: "Power BI client ID" },
  { key: "pbiClientSecret", label: "Power BI client secret", secret: true },
  { key: "pbiWorkspaceId", label: "Workspace ID" },
  { key: "pbiDatasetId", label: "Dataset ID" },
  { key: "entraTenantId", label: "Entra tenant ID" },
  { key: "entraClientId", label: "Entra client ID" },
  { key: "entraClientSecret", label: "Entra client secret", secret: true },
  { key: "entraRedirectUri", label: "Entra redirect URI" },
  { key: "mcpEndpoint", label: "MCP endpoint" },
];

function parseJsonObject(
  text: string,
): { ok: true; value: Record<string, unknown> } | { ok: false } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, value: {} };
  try {
    const value: unknown = JSON.parse(trimmed);
    return value && typeof value === "object" && !Array.isArray(value)
      ? { ok: true, value: value as Record<string, unknown> }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}

function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_MCP_ENDPOINT;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_MCP_ENDPOINT;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_MCP_ENDPOINT;
  }
}

function extractToolsFromRpc(
  response: JsonRpcResponse | null | undefined,
): McpTool[] {
  const rawResult = response?.result as Record<string, unknown> | undefined;
  if (Array.isArray(rawResult?.tools)) {
    return rawResult.tools as McpTool[];
  }
  const nested = rawResult?.result as Record<string, unknown> | undefined;
  if (Array.isArray(nested?.tools)) {
    return nested.tools as McpTool[];
  }
  return [];
}

export default function FabricScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/fabric`;

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const configQueryKey = useMemo(
    () => qk.feature(orgId, "/fabric/config"),
    [orgId],
  );
  const statusQueryKey = useMemo(
    () => qk.feature(orgId, "/fabric/status?probe=true"),
    [orgId],
  );

  const config = useOrgQuery<FabricConfig>(orgId, "/fabric/config");
  const status = useOrgQuery<FabricStatus>(orgId, "/fabric/status?probe=true");

  const [tab, setTab] = useState<FabricTab>("tools");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [workspaceId, setWorkspaceId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [tmdlVersion, setTmdlVersion] = useState("");
  const [tools, setTools] = useState<McpTool[] | null>(null);
  const [selectedTool, setSelectedTool] = useState<McpTool | null>(null);
  const [toolArgs, setToolArgs] = useState("{}");
  const [rpcMethod, setRpcMethod] = useState("tools/list");
  const [rpcParams, setRpcParams] = useState("{}");
  const [lastResponse, setLastResponse] = useState<unknown>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const form = useForm(EMPTY);
  const { setValues } = form;

  useEffect(() => {
    setWorkspaceId("");
    setAccessToken("");
    setTmdlVersion("");
    setTools(null);
    setSelectedTool(null);
    setLastResponse(null);
    setActionError(null);
  }, [orgId]);

  useEffect(() => {
    const data = config.data;
    if (!data || !settingsOpen) return;
    setValues({
      ...EMPTY,
      pbiTenantId: data.pbiTenantId ?? "",
      pbiClientId: data.pbiClientId ?? "",
      pbiWorkspaceId: data.pbiWorkspaceId ?? "",
      pbiDatasetId: data.pbiDatasetId ?? "",
      entraTenantId: data.entraTenantId ?? "",
      entraClientId: data.entraClientId ?? "",
      entraRedirectUri: data.entraRedirectUri ?? "",
      mcpEndpoint: data.mcpEndpoint || DEFAULT_MCP_ENDPOINT,
    });
    setIsActive(data.isActive ?? true);
  }, [config.data, settingsOpen, setValues]);

  const buildContext = () => {
    const workspace =
      workspaceId.trim() ||
      config.data?.pbiWorkspaceId ||
      status.data?.pbiWorkspaceId ||
      "";
    const token = accessToken.trim().replace(/^Bearer\s+/i, "");
    return {
      ...(workspace ? { workspaceId: workspace } : {}),
      ...(token ? { accessToken: token } : {}),
      ...(tmdlVersion.trim() ? { tmdlVersion: tmdlVersion.trim() } : {}),
    };
  };

  const handleRpcResponse = (response: JsonRpcResponse) => {
    setLastResponse(response);
    if (response?.error) {
      setActionError(response.error.message || t("MCP request failed."));
    } else {
      setActionError(null);
    }
  };

  const saveConfig = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        isActive,
        mcpEndpoint: normalizeEndpoint(form.values.mcpEndpoint ?? ""),
      };
      SETTINGS_FIELDS.forEach(({ key, secret }) => {
        if (key === "mcpEndpoint") return;
        const val = (form.values[key] ?? "").trim();
        if (secret) {
          if (val) body[key] = val;
        } else {
          body[key] = val || null;
        }
      });
      return http<FabricConfig>("PUT", `${base}/config`, body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: configQueryKey });
      void queryClient.invalidateQueries({ queryKey: statusQueryKey });
      toast.show({ message: t("Fabric settings saved") });
      setSettingsOpen(false);
    },
    onError: (error) => {
      toast.show({
        message: errorMessage(error, t("Unable to save Fabric settings.")),
      });
    },
  });

  const listTools = useMutation({
    mutationFn: () =>
      http<JsonRpcResponse<{ tools?: McpTool[] }>>(
        "POST",
        `${base}/mcp/tools/list`,
        buildContext(),
      ),
    onSuccess: (response) => {
      handleRpcResponse(response);
      const nextTools = extractToolsFromRpc(response);
      setTools(nextTools);
      if (
        selectedTool &&
        !nextTools.some((item) => item.name === selectedTool.name)
      ) {
        setSelectedTool(null);
      }
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const callTool = useMutation({
    mutationFn: (args: Record<string, unknown>) =>
      http<JsonRpcResponse>("POST", `${base}/mcp/tools/call`, {
        toolName: selectedTool?.name,
        arguments: args,
        ...buildContext(),
      }),
    onSuccess: handleRpcResponse,
    onError: (error) => setActionError(errorMessage(error)),
  });

  const sendRpc = useMutation({
    mutationFn: (params: Record<string, unknown>) =>
      http<JsonRpcResponse>("POST", `${base}/mcp/rpc`, {
        method: rpcMethod.trim(),
        params,
        ...buildContext(),
      }),
    onSuccess: (response) => {
      handleRpcResponse(response);
      if (rpcMethod.trim() === "tools/list" && !response?.error) {
        setTools(extractToolsFromRpc(response));
      }
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const runJsonAction = (
    text: string,
    mutate: (value: Record<string, unknown>) => void,
  ) => {
    const parsed = parseJsonObject(text);
    if (!parsed.ok) {
      setActionError(t("Enter a valid JSON object."));
      return;
    }
    setActionError(null);
    mutate(parsed.value);
  };

  const s = status.data;
  const isConfigured = Boolean(
    s?.hasAccessTokenConfigured || s?.hasDefaultToken || s?.hasServicePrincipal,
  );
  const yes = (value: boolean | undefined) => (value ? t("Yes") : t("No"));

  return (
    <>
      <Screen
        title={t("Fabric")}
        description={t(
          "Connect to the Microsoft Fabric Power BI MCP server and explore its tools.",
        )}
        actions={[
          {
            icon: icons.refresh,
            label: t("Refresh"),
            onPress: () => {
              void status.refetch();
              void config.refetch();
            },
          },
          ...(canAdmin
            ? [
                {
                  icon: { ios: "gearshape", android: "settings" },
                  label: t("Settings"),
                  onPress: () => {
                    saveConfig.reset();
                    setSettingsOpen(true);
                  },
                },
              ]
            : []),
        ]}
        refreshing={status.isRefetching || config.isRefetching}
        onRefresh={() => {
          void status.refetch();
          void config.refetch();
        }}
      >
        {status.isLoading ? <SkeletonRows rows={2} /> : null}
        {status.error ? (
          <ErrorBox
            message={errorMessage(status.error)}
            retryLabel={t("Retry")}
            onRetry={() => void status.refetch()}
          />
        ) : null}

        <View
          className={cn(
            "w-full gap-item",
            isWide ? "flex-row items-start" : "flex-col",
          )}
        >
          {s ? (
            <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
              <Card>
                <View className="flex-row flex-wrap items-center justify-between gap-item">
                  <SectionTitle>{t("Connection status")}</SectionTitle>
                  <Badge
                    label={isConfigured ? t("Configured") : t("Not configured")}
                    tone={isConfigured ? "success" : "warning"}
                  />
                </View>
                <KeyValue label={t("Endpoint")} value={s.endpoint} mono />
                <KeyValue
                  label={t("Config source")}
                  value={s.configSource ?? "—"}
                />
                <KeyValue
                  label={t("Query tool")}
                  value={s.queryTool ?? "—"}
                  mono
                />
                <KeyValue
                  label={t("Schema tool")}
                  value={s.schemaTool ?? "—"}
                  mono
                />
                <KeyValue
                  label={t("Workspace ID")}
                  value={s.pbiWorkspaceId ?? "—"}
                  mono
                />
                <KeyValue
                  label={t("Dataset ID")}
                  value={s.pbiDatasetId ?? s.semanticModelId ?? "—"}
                  mono
                />
                <KeyValue
                  label={t("Semantic models")}
                  value={s.semanticModelCount}
                />
                <KeyValue
                  label={t("Service principal")}
                  value={yes(s.hasServicePrincipal)}
                />
                <KeyValue
                  label={t("Requires delegated user token")}
                  value={yes(s.requiresDelegatedUserToken)}
                />
              </Card>
            </View>
          ) : null}
          {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
          <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
            <Card>
              <SectionTitle
                detail={t("Sent with every MCP request from this screen.")}
              >
                {t("Request context")}
              </SectionTitle>
              <View
                className={cn(
                  "gap-item",
                  isTabletOrWide
                    ? "flex-row flex-wrap items-start"
                    : "flex-col",
                )}
              >
                <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                  <Field
                    label={t("Workspace ID")}
                    value={workspaceId}
                    onChangeText={setWorkspaceId}
                    mono
                    autoCorrect={false}
                    placeholder={config.data?.pbiWorkspaceId ?? ""}
                  />
                </View>
                <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                  <Field
                    label={t("TMDL version")}
                    value={tmdlVersion}
                    onChangeText={setTmdlVersion}
                    mono
                    autoCorrect={false}
                  />
                </View>
              </View>
              <Field
                label={t("Access token override")}
                value={accessToken}
                onChangeText={setAccessToken}
                mono
                secureTextEntry
                autoCorrect={false}
                hint={t(
                  "Optional. Used only for this session and never saved.",
                )}
              />
            </Card>
          </View>
        </View>

        <Chips
          options={[
            { value: "tools", label: t("Tools") },
            { value: "rpc", label: t("JSON-RPC") },
          ]}
          value={tab}
          onChange={(next) => setTab(next as FabricTab)}
        />

        {tab === "tools" ? (
          <Card>
            <View className={cn(isTabletOrWide && "flex-row items-center")}>
              <Btn
                variant="secondary"
                label={t("List tools")}
                icon={icons.refresh}
                loading={listTools.isPending}
                onPress={() => listTools.mutate()}
              />
            </View>
            {tools && tools.length === 0 ? (
              <Body muted>{t("The server returned no tools.")}</Body>
            ) : null}
            <View
              className={cn(
                "gap-item",
                isTabletOrWide
                  ? "flex-row flex-wrap items-stretch"
                  : "flex-col",
              )}
            >
              {(tools ?? []).map((tool) => (
                <View
                  key={tool.name}
                  className={cn(
                    "gap-inline rounded-control border-hairline border-border p-[12px]",
                    isTabletOrWide && "min-w-[260px] flex-1 basis-[47%]",
                  )}
                >
                  <Text
                    numberOfLines={1}
                    className="font-mono text-[13px] leading-[18px] text-foreground"
                  >
                    {tool.name}
                  </Text>
                  {tool.description ? (
                    <Body muted>{tool.description}</Body>
                  ) : null}
                  <Btn
                    small
                    variant={
                      selectedTool?.name === tool.name ? "primary" : "secondary"
                    }
                    label={t("Select")}
                    onPress={() => {
                      setSelectedTool(tool);
                      setToolArgs("{}");
                    }}
                  />
                </View>
              ))}
            </View>
            {selectedTool ? (
              <View className="gap-item">
                <SectionTitle>{selectedTool.name}</SectionTitle>
                {selectedTool.inputSchema ? (
                  <CodeBlock maxHeight={180}>
                    {pretty(selectedTool.inputSchema)}
                  </CodeBlock>
                ) : null}
                <Field
                  label={t("Arguments (JSON)")}
                  value={toolArgs}
                  onChangeText={setToolArgs}
                  area
                  mono
                  autoCorrect={false}
                />
                <View className={cn(isTabletOrWide && "flex-row")}>
                  <Btn
                    label={t("Call tool")}
                    icon={icons.play}
                    loading={callTool.isPending}
                    onPress={() => runJsonAction(toolArgs, callTool.mutate)}
                  />
                </View>
              </View>
            ) : null}
          </Card>
        ) : (
          <Card>
            <Field
              label={t("Method")}
              value={rpcMethod}
              onChangeText={setRpcMethod}
              mono
              autoCorrect={false}
            />
            <Field
              label={t("Params (JSON)")}
              value={rpcParams}
              onChangeText={setRpcParams}
              area
              mono
              autoCorrect={false}
            />
            <View className={cn(isTabletOrWide && "flex-row")}>
              <Btn
                label={t("Send request")}
                icon={icons.send}
                loading={sendRpc.isPending}
                disabled={!rpcMethod.trim()}
                onPress={() => runJsonAction(rpcParams, sendRpc.mutate)}
              />
            </View>
          </Card>
        )}

        {actionError ? <Banner tone="error">{actionError}</Banner> : null}
        {lastResponse ? (
          <Card>
            <SectionTitle>{t("Last response")}</SectionTitle>
            <CodeBlock maxHeight={420}>{pretty(lastResponse)}</CodeBlock>
          </Card>
        ) : null}
      </Screen>

      <Sheet
        visible={settingsOpen}
        title={t("Fabric settings")}
        onClose={() => setSettingsOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Save")}
              loading={saveConfig.isPending}
              onPress={() => saveConfig.mutate()}
            />
          </View>
        }
      >
        {saveConfig.error ? (
          <Banner tone="error">{errorMessage(saveConfig.error)}</Banner>
        ) : null}
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          {SETTINGS_FIELDS.map(({ key, label, secret }) => {
            const hint =
              key === "pbiClientSecret"
                ? config.data?.pbiClientSecretHint
                : key === "entraClientSecret"
                  ? config.data?.entraClientSecretHint
                  : null;
            return (
              <View
                key={key}
                className={cn(
                  isTabletOrWide &&
                    (key === "mcpEndpoint"
                      ? "w-full"
                      : "min-w-[220px] flex-1 basis-[47%]"),
                )}
              >
                <Field
                  label={t(label)}
                  value={form.values[key] ?? ""}
                  onChangeText={form.set(key)}
                  mono
                  secureTextEntry={secret}
                  autoCorrect={false}
                  hint={
                    secret
                      ? hint
                        ? `${t("Saved")}: ${hint}. ${t("Leave blank to keep the saved secret.")}`
                        : undefined
                      : undefined
                  }
                />
              </View>
            );
          })}
        </View>
        <Toggle label={t("Active")} value={isActive} onChange={setIsActive} />
      </Sheet>
    </>
  );
}
