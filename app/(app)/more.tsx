import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Brand } from "@/components/Brand";
import { RowItem } from "@/components/RowItem";
import { Screen } from "@/components/Screen";
import { Card, Heading, Pill } from "@/components/UI";

import { profile } from "@/services/mock-data";
import { tokenStorage } from "@/services/storage";
import { colors } from "@/theme/colors";

export default function MoreScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const chooseLanguage = () => {
    router.push("/language");
  };

  const logout = async () => {
    try {
      await tokenStorage.clear();
      router.replace("/");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <Screen>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Brand compact />

        <Text style={{ fontSize: 12, color: colors.muted }}>⚙</Text>
      </View>

      <Heading title={t("more")} />

      <Card>
        <RowItem
          icon="◉"
          title={profile.name}
          subtitle={profile.email}
          right="›"
        />
      </Card>

      <Card>
        <RowItem
          icon="♙"
          title={t("organization")}
          subtitle={profile.organizationName}
        />

        <RowItem
          icon="♧"
          title={t("members")}
          right={`${profile.memberCount} members`}
        />

        <RowItem icon="▥" title={t("integrations")} right="Power BI · Fabric" />

        <RowItem icon="♢" title={t("notifications")} right="On" />

        <RowItem
          icon="◎"
          title={t("language")}
          right={i18n.language.toUpperCase()}
          onPress={chooseLanguage}
        />

        <RowItem icon="?" title={t("helpSupport")} />

        <RowItem icon="ⓘ" title={t("about")} right="Ledger 1.0.0" />
      </Card>

      <Pill onPress={logout}>{t("logout")}</Pill>
    </Screen>
  );
}

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
