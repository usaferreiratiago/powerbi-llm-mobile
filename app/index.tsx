import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Alert,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import { Brand } from "@/components/Brand";
import { ActionButton, Card } from "@/components/UI";

import { env } from "@/config/env";
import { ledgerApi } from "@/services/ledger-api";
import { ACCESS_TOKEN_KEY, tokenStorage } from "@/services/storage";
import { colors } from "@/theme/colors";

export default function SignInScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;

    const checkAuthentication = async () => {
      try {
        const token = await tokenStorage.get(ACCESS_TOKEN_KEY);

        if (active && token) {
          router.replace("/(app)");
        }
      } catch (error) {
        console.error("Authentication check failed:", error);
      }
    };

    void checkAuthentication();

    return () => {
      active = false;
    };
  }, [router]);

  const submit = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t("error"), `${t("email")} / ${t("password")}`);
      return;
    }

    if (busy) {
      return;
    }

    setBusy(true);

    try {
      const result = await ledgerApi.login(email.trim(), password);

      if (!result.access_token) {
        throw new Error("Authentication token was not returned.");
      }

      await tokenStorage.set(ACCESS_TOKEN_KEY, result.access_token);

      router.replace("/(app)");
    } catch (error) {
      Alert.alert(
        t("error"),
        error instanceof Error ? error.message : t("error"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={s.root}
    >
      <View style={s.hero}>
        <View style={s.glow} />

        <Brand />

        <Text style={s.tagline}>{t("tagline")}</Text>

        <Text style={s.description}>
          Explore, understand and improve your semantic models with the power of
          AI.
        </Text>
      </View>

      <Card style={s.form}>
        <Text style={s.formTitle}>{t("signIn")}</Text>

        <Text style={s.label}>{t("email")}</Text>

        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@company.com"
          style={s.input}
        />

        <Text style={s.label}>{t("password")}</Text>

        <TextInput
          secureTextEntry
          autoComplete="current-password"
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
          style={s.input}
        />

        <ActionButton title={t("signIn")} onPress={submit} loading={busy} />

        <Text style={s.hint}>
          {env.useMockData ? t("signInHint") : "Connected to your organization"}
        </Text>
      </Card>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFDF7",
    justifyContent: "space-between",
    padding: 24,
    paddingTop: 70,
    paddingBottom: 36,
  },
  hero: {
    gap: 22,
    flex: 1,
    justifyContent: "center",
    overflow: "hidden",
  },
  glow: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "#FFF1B8",
    right: -180,
    top: -40,
  },
  tagline: {
    fontSize: 33,
    fontWeight: "900",
    lineHeight: 39,
    color: colors.ink,
    letterSpacing: -1,
  },
  description: {
    fontSize: 15,
    lineHeight: 23,
    color: colors.muted,
    maxWidth: 290,
  },
  form: {
    gap: 12,
  },
  formTitle: {
    fontSize: 21,
    fontWeight: "800",
    color: colors.ink,
    marginBottom: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.ink,
  },
  input: {
    height: 48,
    borderRadius: 13,
    backgroundColor: "#F6F6F4",
    paddingHorizontal: 14,
    color: colors.ink,
  },
  hint: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "center",
    marginTop: 2,
  },
});

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
