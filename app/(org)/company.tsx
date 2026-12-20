// Company: the organization's public profile and logo.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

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

export default function CompanyScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin } = useOrg();
  const company = useOrgQuery<CompanyProfile>(orgId, "/company");
  const form = useForm(EMPTY);
  const { setValues } = form;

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
  }, [company.data, setValues]);

  const save = useMutation({
    mutationFn: () => {
      const v = form.values;
      return http<CompanyProfile>("PUT", `${orgPath(orgId)}/company`, {
        name: v.name.trim(),
        logoUrl: v.logoUrl.trim() || null,
        legalName: v.legalName.trim() || null,
        website: v.website.trim() || null,
        industry: v.industry.trim() || null,
        taxId: v.taxId.trim() || null,
        description: v.description.trim() || null,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: qk.feature(orgId, "/company"),
      });
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast.show({ message: t("Company profile saved") });
    },
  });

  const chooseLogo = async () => {
    try {
      const image = await pickImage();
      if (!image) return;
      if (!image.dataUri || (image.fileSize ?? 0) > MAX_LOGO_BYTES) {
        toast.show({ message: t("Choose an image smaller than 1 MB.") });
        return;
      }
      form.set("logoUrl")(image.dataUri);
    } catch {
      toast.show({ message: t("That image could not be opened.") });
    }
  };

  const v = form.values;

  return (
    <Screen
      title={t("Company")}
      description={t("Profile details shown across your workspace.")}
      refreshing={company.isRefetching}
      onRefresh={() => void company.refetch()}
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
      {save.error ? (
        <Banner tone="error">{errorMessage(save.error)}</Banner>
      ) : null}

      <Card>
        <SectionTitle>{t("Logo")}</SectionTitle>
        <View className="flex-row items-center gap-inset">
          {v.logoUrl ? (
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
                onPress={() => void chooseLogo()}
              />
              {v.logoUrl ? (
                <Btn
                  small
                  variant="ghost"
                  label={t("Remove")}
                  icon={icons.trash}
                  onPress={() => form.set("logoUrl")("")}
                />
              ) : null}
            </View>
          ) : null}
        </View>
        {canAdmin ? (
          <Field
            label={t("Logo URL")}
            value={v.logoUrl.startsWith("data:") ? "" : v.logoUrl}
            onChangeText={form.set("logoUrl")}
            keyboardType="url"
            placeholder="https://"
          />
        ) : null}
      </Card>

      <Card>
        <SectionTitle>{t("Profile")}</SectionTitle>
        <Field
          label={t("Name")}
          value={v.name}
          onChangeText={form.set("name")}
          editable={canAdmin}
          autoCapitalize="words"
        />
        <Field
          label={t("Legal name")}
          value={v.legalName}
          onChangeText={form.set("legalName")}
          editable={canAdmin}
          autoCapitalize="words"
        />
        <Field
          label={t("Website")}
          value={v.website}
          onChangeText={form.set("website")}
          editable={canAdmin}
          keyboardType="url"
        />
        <Field
          label={t("Industry")}
          value={v.industry}
          onChangeText={form.set("industry")}
          editable={canAdmin}
          autoCapitalize="sentences"
        />
        <Field
          label={t("Tax ID")}
          value={v.taxId}
          onChangeText={form.set("taxId")}
          editable={canAdmin}
          mono
        />
        <Field
          label={t("Description")}
          value={v.description}
          onChangeText={form.set("description")}
          editable={canAdmin}
          area
          autoCapitalize="sentences"
        />
      </Card>

      {canAdmin ? (
        <Btn
          label={t("Save")}
          loading={save.isPending}
          disabled={!v.name.trim()}
          onPress={() => save.mutate()}
        />
      ) : null}
    </Screen>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
