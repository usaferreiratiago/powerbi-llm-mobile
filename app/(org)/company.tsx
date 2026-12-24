// Company: the organization's public profile and logo.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Btn,
  Card,
  ErrorBox,
  Field,
  icons,
  Screen,
  SectionTitle,
  SkeletonRows,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { pickImage } from "@/lib/files";
import { errorMessage, http, orgPath } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

interface CompanyProfile {
  id: string | null;
  organizationId: string;
  name: string;
  logoUrl: string | null;
  legalName: string | null;
  website: string | null;
  industry: string | null;
  taxId: string | null;
  description: string | null;
}

const EMPTY = {
  name: "",
  logoUrl: "",
  legalName: "",
  website: "",
  industry: "",
  taxId: "",
  description: "",
};

const MAX_LOGO_BYTES = 1_000_000;

function normalizeWebsite(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isValidLogoUri(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default function CompanyScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const company = useOrgQuery<CompanyProfile>(orgId, "/company");
  const form = useForm(EMPTY);
  const { setValues, set: setField } = form;
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const data = company.data;
    if (!data) return;
    setValues({
      name: data.name ?? "",
      logoUrl: data.logoUrl ?? "",
      legalName: data.legalName ?? "",
      website: data.website ?? "",
      industry: data.industry ?? "",
      taxId: data.taxId ?? "",
      description: data.description ?? "",
    });
    setValidationError(null);
  }, [company.data, setValues]);

  const v = form.values;

  const save = useMutation({
    mutationFn: () => {
      const name = v.name.trim();
      const rawWebsite = v.website.trim();
      const normalizedWebsite = rawWebsite
        ? normalizeWebsite(rawWebsite)
        : null;
      if (rawWebsite && !normalizedWebsite) {
        throw new Error(
          t("Enter a valid website URL (e.g. https://example.com)."),
        );
      }

      const rawLogo = v.logoUrl.trim();
      if (rawLogo && !isValidLogoUri(rawLogo)) {
        throw new Error(t("Enter a valid logo URL or choose an image."));
      }

      return http<CompanyProfile>("PUT", `${orgPath(orgId)}/company`, {
        name,
        logoUrl: rawLogo || null,
        legalName: v.legalName.trim() || null,
        website: normalizedWebsite,
        industry: v.industry.trim() || null,
        taxId: v.taxId.trim() || null,
        description: v.description.trim() || null,
      });
    },
    onSuccess: (saved) => {
      setValidationError(null);
      setValues({
        name: saved.name ?? "",
        logoUrl: saved.logoUrl ?? "",
        legalName: saved.legalName ?? "",
        website: saved.website ?? "",
        industry: saved.industry ?? "",
        taxId: saved.taxId ?? "",
        description: saved.description ?? "",
      });
      void queryClient.invalidateQueries({
        queryKey: qk.feature(orgId, "/company"),
      });
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast.show({ message: t("Company profile saved") });
    },
    onError: (err) => {
      setValidationError(errorMessage(err));
    },
  });

  const chooseLogo = async () => {
    try {
      const image = await pickImage();
      if (!image) return;
      if (
        typeof image.fileSize === "number" &&
        image.fileSize > MAX_LOGO_BYTES
      ) {
        toast.show({ message: t("Choose an image smaller than 1 MB.") });
        return;
      }
      if (!image.dataUri || !isValidLogoUri(image.dataUri)) {
        toast.show({ message: t("Choose an image smaller than 1 MB.") });
        return;
      }
      setValidationError(null);
      setField("logoUrl")(image.dataUri);
    } catch {
      toast.show({ message: t("That image could not be opened.") });
    }
  };

  const displayError =
    validationError ?? (save.error ? errorMessage(save.error) : null);

  return (
    <Screen
      title={t("Company")}
      description={t("Profile details shown across your workspace.")}
      refreshing={company.isRefetching}
      onRefresh={() => {
        setValidationError(null);
        void company.refetch();
      }}
    >
      {company.isLoading ? <SkeletonRows /> : null}
      {company.error ? (
        <ErrorBox
          message={errorMessage(company.error)}
          retryLabel={t("Retry")}
          onRetry={() => void company.refetch()}
        />
      ) : null}
      {!canAdmin ? (
        <Banner tone="info">
          {t("Only admins and owners can edit the company profile.")}
        </Banner>
      ) : null}
      {displayError ? <Banner tone="error">{displayError}</Banner> : null}

      <View
        className={cn(
          "w-full gap-item",
          isWide ? "flex-row items-start" : "flex-col",
        )}
      >
        <View className={cn(isWide ? "w-[340px] shrink-0" : "w-full")}>
          <Card>
            <SectionTitle>{t("Logo")}</SectionTitle>
            <View className="flex-row items-center gap-inset">
              {v.logoUrl && isValidLogoUri(v.logoUrl) ? (
                <Image
                  source={{ uri: v.logoUrl }}
                  accessibilityLabel={t("Company logo")}
                  style={{ width: 72, height: 72, borderRadius: 12 }}
                  contentFit="contain"
                />
              ) : (
                <View className="h-[72px] w-[72px] rounded-card bg-muted" />
              )}
              {canAdmin ? (
                <View className="flex-1 gap-stack">
                  <Btn
                    small
                    variant="secondary"
                    label={t("Choose image")}
                    icon={icons.upload}
                    disabled={save.isPending}
                    onPress={() => void chooseLogo()}
                  />
                  {v.logoUrl ? (
                    <Btn
                      small
                      variant="ghost"
                      label={t("Remove")}
                      icon={icons.trash}
                      disabled={save.isPending}
                      onPress={() => {
                        setValidationError(null);
                        setField("logoUrl")("");
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
            {canAdmin ? (
              <Field
                label={t("Logo URL")}
                value={v.logoUrl.startsWith("data:") ? "" : v.logoUrl}
                onChangeText={(text) => {
                  setValidationError(null);
                  setField("logoUrl")(text);
                }}
                keyboardType="url"
                autoCorrect={false}
                placeholder="https://"
              />
            ) : null}
          </Card>
        </View>
        {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
        <View className={cn(isWide ? "min-w-0 flex-1" : "w-full")}>
          <Card>
            <SectionTitle>{t("Profile")}</SectionTitle>
            <View
              className={cn(
                "gap-item",
                isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
              )}
            >
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Name")}
                  value={v.name}
                  onChangeText={(text) => {
                    setValidationError(null);
                    setField("name")(text);
                  }}
                  editable={canAdmin}
                  autoCapitalize="words"
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Legal name")}
                  value={v.legalName}
                  onChangeText={setField("legalName")}
                  editable={canAdmin}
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
              <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
                <Field
                  label={t("Website")}
                  value={v.website}
                  onChangeText={(text) => {
                    setValidationError(null);
                    setField("website")(text);
                  }}
                  editable={canAdmin}
                  keyboardType="url"
                  autoCorrect={false}
                  placeholder="https://"
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[200px] flex-1")}>
                <Field
                  label={t("Industry")}
                  value={v.industry}
                  onChangeText={setField("industry")}
                  editable={canAdmin}
                  autoCapitalize="sentences"
                />
              </View>
              <View className={cn(isTabletOrWide && "min-w-[180px] flex-1")}>
                <Field
                  label={t("Tax ID")}
                  value={v.taxId}
                  onChangeText={setField("taxId")}
                  editable={canAdmin}
                  mono
                  autoCorrect={false}
                />
              </View>
            </View>
            <Field
              label={t("Description")}
              value={v.description}
              onChangeText={setField("description")}
              editable={canAdmin}
              area
              autoCapitalize="sentences"
            />
          </Card>
        </View>
      </View>

      {canAdmin ? (
        <View className={cn(isTabletOrWide && "flex-row justify-end")}>
          <Btn
            label={t("Save")}
            loading={save.isPending}
            disabled={!v.name.trim()}
            onPress={() => save.mutate()}
          />
        </View>
      ) : null}
    </Screen>
  );
}
