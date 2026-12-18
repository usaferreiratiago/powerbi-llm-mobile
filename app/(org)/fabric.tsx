// Fabric: Microsoft Fabric / Power BI MCP connection, its settings, tools and a raw JSON-RPC console.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

const EMPTY = {
  pbiTenantId: "",
  pbiClientId: "",
  pbiClientSecret: "",
  pbiWorkspaceId: "",
  pbiDatasetId: "",
  entraTenantId: "",
  entraClientId: "",
  entraClientSecret: "",
  entraRedirectUri: "",
  mcpEndpoint: "https://api.fabric.microsoft.com/v1/mcp/powerbi",
};

const SETTINGS_FIELDS: {
  key: keyof typeof EMPTY;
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
  if (!text.trim()) return { ok: true, value: {} };
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? { ok: true, value: value as Record<string, unknown> }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}

export default function FabricScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/fabric`;

  const config = useOrgQuery<FabricConfig>(orgId, "/fabric/config");
  const status = useOrgQuery<FabricStatus>(orgId, "/fabric/status?probe=true");

  const [tab, setTab] = useState<"tools" | "rpc">("tools");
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
      mcpEndpoint: data.mcpEndpoint || EMPTY.mcpEndpoint,
    });
    setIsActive(data.isActive ?? true);
  }, [config.data, settingsOpen, setValues]);

  const context = () => {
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

  const handle = (response: JsonRpcResponse) => {
    setLastResponse(response);
    setActionError(response?.error ? response.error.message : null);
  };

  const saveConfig = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { isActive };
      SETTINGS_FIELDS.forEach(({ key }) => {
        if (form.values[key].trim()) body[key] = form.values[key].trim();
      });
      return http<FabricConfig>("PUT", `${base}/config`, body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: qk.feature(orgId, "/fabric/config"),
      });
      void queryClient.invalidateQueries({
        queryKey: qk.feature(orgId, "/fabric/status?probe=true"),
      });
      toast.show({ message: t("Fabric settings saved") });
      setSettingsOpen(false);
    },
  });

  const listTools = useMutation({
    mutationFn: () =>
      http<JsonRpcResponse<{ tools?: McpTool[] }>>(
        "POST",
        `${base}/mcp/tools/list`,
        context(),
      ),
    onSuccess: (response) => {
      handle(response);
      setTools(response?.result?.tools ?? []);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const callTool = useMutation({
    mutationFn: (args: Record<string, unknown>) =>
      http<JsonRpcResponse>("POST", `${base}/mcp/tools/call`, {
        toolName: selectedTool?.name,
        arguments: args,
        ...context(),
      }),
    onSuccess: handle,
    onError: (error) => setActionError(errorMessage(error)),
  });

  const sendRpc = useMutation({
    mutationFn: (params: Record<string, unknown>) =>
      http<JsonRpcResponse>("POST", `${base}/mcp/rpc`, {
        method: rpcMethod.trim(),
        params,
        ...context(),
      }),
    onSuccess: handle,
    onError: (error) => setActionError(errorMessage(error)),
  });

  const run = (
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
            onPress: () => void status.refetch(),
          },
          ...(canAdmin
            ? [
                {
                  icon: { ios: "gearshape", android: "settings" },
                  label: t("Settings"),
                  onPress: () => setSettingsOpen(true),
                },
              ]
            : []),
        ]}
        refreshing={status.isRefetching}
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
        {s ? (
          <Card>
            <View className="flex-row items-center justify-between gap-item">
              <SectionTitle>{t("Connection status")}</SectionTitle>
              <Badge
                label={
                  s.hasAccessTokenConfigured ||
                  s.hasDefaultToken ||
                  s.hasServicePrincipal
                    ? t("Configured")
                    : t("Not configured")
                }
                tone={
                  s.hasAccessTokenConfigured ||
                  s.hasDefaultToken ||
                  s.hasServicePrincipal
                    ? "success"
                    : "warning"
                }
              />
            </View>
            <KeyValue label={t("Endpoint")} value={s.endpoint} mono />
            <KeyValue
              label={t("Config source")}
              value={s.configSource ?? "—"}
            />
            <KeyValue label={t("Query tool")} value={s.queryTool ?? "—"} mono />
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
        ) : null}

        <Card>
          <SectionTitle
            detail={t("Sent with every MCP request from this screen.")}
          >
            {t("Request context")}
          </SectionTitle>
          <Field
            label={t("Workspace ID")}
            value={workspaceId}
            onChangeText={setWorkspaceId}
            mono
            placeholder={config.data?.pbiWorkspaceId ?? ""}
          />
          <Field
            label={t("Access token override")}
            value={accessToken}
            onChangeText={setAccessToken}
            mono
            secureTextEntry
            hint={t("Optional. Used only for this session and never saved.")}
          />
          <Field
            label={t("TMDL version")}
            value={tmdlVersion}
            onChangeText={setTmdlVersion}
            mono
          />
        </Card>

        <Chips
          options={[
            { value: "tools", label: t("Tools") },
            { value: "rpc", label: t("JSON-RPC") },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === "tools" ? (
          <Card>
            <Btn
              variant="secondary"
              label={t("List tools")}
              icon={icons.refresh}
              loading={listTools.isPending}
              onPress={() => listTools.mutate()}
            />
            {tools && tools.length === 0 ? (
              <Body muted>{t("The server returned no tools.")}</Body>
            ) : null}
            {(tools ?? []).map((tool) => (
              <View
                key={tool.name}
                className="gap-inline rounded-control border-hairline border-border p-[12px]"
              >
                <Text className="font-mono text-[13px] leading-[18px] text-foreground">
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
            {selectedTool ? (
              <>
                <SectionTitle>{selectedTool.name}</SectionTitle>
                {selectedTool.inputSchema ? (
                  <CodeBlock maxHeight={160}>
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
                <Btn
                  label={t("Call tool")}
                  icon={icons.play}
                  loading={callTool.isPending}
                  onPress={() => run(toolArgs, callTool.mutate)}
                />
              </>
            ) : null}
          </Card>
        ) : (
          <Card>
            <Field
              label={t("Method")}
              value={rpcMethod}
              onChangeText={setRpcMethod}
              mono
            />
            <Field
              label={t("Params (JSON)")}
              value={rpcParams}
              onChangeText={setRpcParams}
              area
              mono
              autoCorrect={false}
            />
            <Btn
              label={t("Send request")}
              icon={icons.send}
              loading={sendRpc.isPending}
              disabled={!rpcMethod.trim()}
              onPress={() => run(rpcParams, sendRpc.mutate)}
            />
          </Card>
        )}

        {actionError ? <Banner tone="error">{actionError}</Banner> : null}
        {lastResponse ? (
          <Card>
            <SectionTitle>{t("Last response")}</SectionTitle>
            <CodeBlock maxHeight={360}>{pretty(lastResponse)}</CodeBlock>
          </Card>
        ) : null}
      </Screen>

      <Sheet
        visible={settingsOpen}
        title={t("Fabric settings")}
        onClose={() => setSettingsOpen(false)}
        footer={
          <Btn
            label={t("Save")}
            loading={saveConfig.isPending}
            onPress={() => saveConfig.mutate()}
          />
        }
      >
        {saveConfig.error ? (
          <Banner tone="error">{errorMessage(saveConfig.error)}</Banner>
        ) : null}
        {SETTINGS_FIELDS.map(({ key, label, secret }) => {
          const hint =
            key === "pbiClientSecret"
              ? config.data?.pbiClientSecretHint
              : key === "entraClientSecret"
                ? config.data?.entraClientSecretHint
                : null;
          return (
            <Field
              key={key}
              label={t(label)}
              value={form.values[key]}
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
          );
        })}
        <Toggle label={t("Active")} value={isActive} onChange={setIsActive} />
      </Sheet>
    </>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
