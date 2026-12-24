// App Registration: cloud identity applications (Azure, AWS, GCP) the platform signs in with.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { trimmedOrUndefined, useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Body,
  Btn,
  Card,
  Chips,
  confirm,
  EmptyState,
  ErrorBox,
  Field,
  formatDate,
  icons,
  KeyValue,
  Screen,
  Sheet,
  SkeletonRows,
  StatusBadge,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

type CloudProvider = "AZURE" | "AWS" | "GCP";

interface Registration {
  id: string;
  cloudProvider: CloudProvider;
  displayName: string;
  environment: string;
  azureTenantId: string | null;
  azureClientId: string | null;
  azureObjectId: string | null;
  azureRedirectUri: string | null;
  awsAccountId: string | null;
  awsRegion: string | null;
  awsRoleArn: string | null;
  awsExternalId: string | null;
  awsClientId: string | null;
  gcpProjectId: string | null;
  gcpClientId: string | null;
  gcpServiceAccountEmail: string | null;
  gcpRedirectUri: string | null;
  hasClientSecret: boolean;
  clientSecretHint: string | null;
  scopes: string[];
  isActive: boolean;
  lastValidatedAt: string | null;
  lastTestStatus: string | null;
}

interface TestResult {
  healthy: boolean;
  status: string;
  issues: string[];
}

const EMPTY = {
  displayName: "",
  environment: "PRODUCTION",
  azureTenantId: "",
  azureClientId: "",
  azureObjectId: "",
  azureRedirectUri: "",
  awsAccountId: "",
  awsRegion: "",
  awsRoleArn: "",
  awsExternalId: "",
  awsClientId: "",
  gcpProjectId: "",
  gcpClientId: "",
  gcpServiceAccountEmail: "",
  gcpRedirectUri: "",
  clientSecret: "",
  scopes: "",
};

type FormKey = keyof typeof EMPTY;

const PROVIDER_FIELDS: Record<
  CloudProvider,
  { key: FormKey; label: string }[]
> = {
  AZURE: [
    { key: "azureTenantId", label: "Tenant ID" },
    { key: "azureClientId", label: "Client ID" },
    { key: "azureObjectId", label: "Object ID" },
    { key: "azureRedirectUri", label: "Redirect URI" },
  ],
  AWS: [
    { key: "awsAccountId", label: "Account ID" },
    { key: "awsRegion", label: "Region" },
    { key: "awsRoleArn", label: "Role ARN" },
    { key: "awsExternalId", label: "External ID" },
    { key: "awsClientId", label: "Client ID" },
  ],
  GCP: [
    { key: "gcpProjectId", label: "Project ID" },
    { key: "gcpClientId", label: "Client ID" },
    { key: "gcpServiceAccountEmail", label: "Service account email" },
    { key: "gcpRedirectUri", label: "Redirect URI" },
  ],
};

function sanitizePayload(
  provider: CloudProvider,
  v: typeof EMPTY,
  isActive: boolean,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    cloudProvider: provider,
    displayName: v.displayName.trim(),
    environment: v.environment.trim().toUpperCase() || "PRODUCTION",
    scopes: v.scopes
      .split(/[\s,]+/)
      .map((scope) => scope.trim())
      .filter(Boolean),
    isActive,
  };

  for (const { key } of PROVIDER_FIELDS[provider]) {
    const val = trimmedOrUndefined(v[key]);
    if (val !== undefined) {
      payload[key] = val;
    }
  }

  const secret = v.clientSecret.trim();
  if (secret) {
    payload.clientSecret = secret;
  }

  return payload;
}

export default function AppRegistrationScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();
  const base = `${orgPath(orgId)}/app-registrations`;

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const registrations = useOrgQuery<Registration[]>(
    orgId,
    "/app-registrations",
    { select: (raw) => asList<Registration>(raw) },
  );

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Registration | null>(null);
  const [cloudProvider, setCloudProvider] = useState<CloudProvider>("AZURE");
  const [isActive, setIsActive] = useState(true);
  const [results, setResults] = useState<Record<string, TestResult>>({});
  const form = useForm(EMPTY);
  const { setValues } = form;

  useEffect(() => {
    if (!open) return;
    if (!editing) {
      setValues(EMPTY);
      setCloudProvider("AZURE");
      setIsActive(true);
      return;
    }
    const next = { ...EMPTY };
    (Object.keys(EMPTY) as FormKey[]).forEach((key) => {
      const value = (editing as unknown as Record<string, unknown>)[key];
      if (typeof value === "string") next[key] = value;
    });
    next.scopes = Array.isArray(editing.scopes)
      ? editing.scopes.join(", ")
      : "";
    next.clientSecret = "";
    setValues(next);
    setCloudProvider(editing.cloudProvider);
    setIsActive(editing.isActive);
  }, [open, editing, setValues]);

  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/app-registrations"),
    });

  const v = form.values;

  const save = useMutation({
    mutationFn: () => {
      const payload = sanitizePayload(cloudProvider, v, isActive);
      return http<Registration>("PUT", base, payload);
    },
    onSuccess: (saved) => {
      refresh();
      toast.show({
        message: t('Saved {{provider}} app registration "{{name}}".', {
          provider: saved.cloudProvider,
          name: saved.displayName,
        }),
      });
      setOpen(false);
    },
  });

  const test = useMutation({
    mutationFn: (item: Registration) =>
      http<TestResult>("POST", `${base}/${enc(item.id)}/test`, {
        probeDiscovery: true,
      }),
    onSuccess: (result, item) => {
      setResults((current) => ({ ...current, [item.id]: result }));
      refresh();
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: (item: Registration) =>
      http<void>("DELETE", `${base}/${enc(item.id)}`),
    onSuccess: (_data, item) => {
      setResults((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      refresh();
      toast.show({ message: t("App registration deleted") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const askRemove = async (item: Registration) => {
    const confirmed = await confirm({
      title: t("Delete"),
      message: item.displayName,
      confirmLabel: t("Delete"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(item);
  };

  const startCreate = () => {
    setEditing(null);
    save.reset();
    setOpen(true);
  };

  const startEdit = (item: Registration) => {
    setEditing(item);
    save.reset();
    setOpen(true);
  };

  const providerFields = PROVIDER_FIELDS[cloudProvider];
  const items = registrations.data ?? [];

  const renderCard = (item: Registration) => {
    const result = results[item.id];
    return (
      <Card>
        <View className="flex-row items-start gap-item">
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[16px] leading-[22px] text-foreground"
            >
              {item.displayName}
            </Text>
            <Text className="font-mono text-[12px] leading-[16px] text-muted-foreground">
              {item.cloudProvider} · {item.environment}
            </Text>
          </View>
          <StatusBadge
            status={item.isActive ? "ACTIVE" : "INACTIVE"}
            label={item.isActive ? t("Active") : t("Inactive")}
          />
        </View>
        {item.lastTestStatus ? (
          <KeyValue
            label={t("Last test")}
            value={<StatusBadge status={item.lastTestStatus} />}
          />
        ) : null}
        {item.lastValidatedAt ? (
          <KeyValue
            label={t("Last validated")}
            value={formatDate(item.lastValidatedAt, i18n.language)}
          />
        ) : null}
        {item.clientSecretHint ? (
          <KeyValue
            label={t("Client secret")}
            value={item.clientSecretHint}
            mono
          />
        ) : null}
        {result ? (
          <Banner tone={result.healthy ? "success" : "error"}>
            {[result.status, ...(result.issues ?? [])].join("\n")}
          </Banner>
        ) : null}
        <View className="flex-row flex-wrap gap-stack">
          <Btn
            small
            variant="secondary"
            label={t("Test")}
            icon={icons.play}
            loading={test.isPending && test.variables?.id === item.id}
            onPress={() => test.mutate(item)}
          />
          {canAdmin ? (
            <Btn
              small
              variant="secondary"
              label={t("Edit")}
              icon={icons.edit}
              onPress={() => startEdit(item)}
            />
          ) : null}
          {canAdmin ? (
            <Btn
              small
              variant="ghost"
              label={t("Delete")}
              icon={icons.trash}
              loading={remove.isPending && remove.variables?.id === item.id}
              onPress={() => void askRemove(item)}
            />
          ) : null}
        </View>
      </Card>
    );
  };
  {
    /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
  }
  return (
    <>
      <Screen<Registration>
        title={t("App Registration")}
        description={t(
          "Register the cloud applications used for sign-in and data access.",
        )}
        actions={
          canAdmin
            ? [
                {
                  icon: icons.plus,
                  label: t("New registration"),
                  onPress: startCreate,
                },
              ]
            : []
        }
        refreshing={registrations.isRefetching}
        onRefresh={() => void registrations.refetch()}
        list={
          isWide
            ? undefined
            : {
                data: items,
                keyExtractor: (item) => item.id,
                renderItem: renderCard,
                empty: registrations.isLoading ? (
                  <SkeletonRows />
                ) : registrations.error ? undefined : (
                  <EmptyState
                    icon={icons.key}
                    title={t("No app registrations")}
                    hint={t(
                      "Add the Azure, AWS or GCP application your organization signs in with.",
                    )}
                    action={
                      canAdmin ? (
                        <Btn
                          label={t("New registration")}
                          icon={icons.plus}
                          onPress={startCreate}
                        />
                      ) : undefined
                    }
                  />
                ),
              }
        }
      >
        {registrations.error ? (
          <ErrorBox
            message={errorMessage(registrations.error)}
            retryLabel={t("Retry")}
            onRetry={() => void registrations.refetch()}
          />
        ) : null}

        {isWide ? (
          registrations.isLoading ? (
            <SkeletonRows />
          ) : registrations.error ? null : items.length === 0 ? (
            <EmptyState
              icon={icons.key}
              title={t("No app registrations")}
              hint={t(
                "Add the Azure, AWS or GCP application your organization signs in with.",
              )}
              action={
                canAdmin ? (
                  <Btn
                    label={t("New registration")}
                    icon={icons.plus}
                    onPress={startCreate}
                  />
                ) : undefined
              }
            />
          ) : (
            <View className="flex-row flex-wrap gap-item">
              {items.map((item) => (
                <View
                  key={item.id}
                  className="min-w-[360px] flex-1 basis-[48%]"
                >
                  {renderCard(item)}
                </View>
              ))}
            </View>
          )
        ) : null}
      </Screen>

      <Sheet
        visible={open}
        title={editing ? t("Edit registration") : t("New registration")}
        onClose={() => setOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Save")}
              loading={save.isPending}
              disabled={!v.displayName.trim()}
              onPress={() => save.mutate()}
            />
          </View>
        }
      >
        {save.error ? (
          <Banner tone="error">
            {errorMessage(
              save.error,
              t("Unable to save cloud app registration."),
            )}
          </Banner>
        ) : null}
        <Chips
          label={t("Cloud provider")}
          options={(["AZURE", "AWS", "GCP"] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={cloudProvider}
          onChange={(next) => setCloudProvider(next as CloudProvider)}
        />
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Display name")}
              value={v.displayName}
              onChangeText={form.set("displayName")}
              autoCapitalize="words"
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
            <Field
              label={t("Environment")}
              value={v.environment}
              onChangeText={form.set("environment")}
              mono
              autoCapitalize="characters"
            />
          </View>
        </View>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          {providerFields.map(({ key, label }) => (
            <View
              key={key}
              className={cn(isTabletOrWide && "min-w-[220px] flex-1")}
            >
              <Field
                label={t(label)}
                value={v[key]}
                onChangeText={form.set(key)}
                mono
                autoCorrect={false}
              />
            </View>
          ))}
        </View>
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Client secret")}
              value={v.clientSecret}
              onChangeText={form.set("clientSecret")}
              secureTextEntry
              mono
              autoCorrect={false}
              hint={
                editing?.hasClientSecret
                  ? t("Leave blank to keep the saved secret.")
                  : undefined
              }
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Scopes")}
              value={v.scopes}
              onChangeText={form.set("scopes")}
              mono
              hint={t("Comma-separated")}
            />
          </View>
        </View>
        <Toggle label={t("Active")} value={isActive} onChange={setIsActive} />
        <Body muted>
          {t("Secrets are sent to your server and never stored on this phone.")}
        </Body>
      </Sheet>
    </>
  );
}
