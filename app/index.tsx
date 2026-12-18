// Sign in, create a workspace, or recover a password. Mirrors the web app's entry screen.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LanguageButton } from "@/features/language";
import { Banner, Btn, Field, Icon, icons, Logo } from "@/features/ui";
import { api, qk } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { readable } from "@/lib/layout";
import { session, useSession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type AuthView = "signin" | "register" | "forgot" | "reset";

const MIN_PASSWORD = 10;
const emailLooksValid = (value: string) => /^\S+@\S+\.\S+$/.test(value.trim());

export default function AuthScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, apiUrl } = useSession();
  const params = useLocalSearchParams<{ resetToken?: string }>();

  const [view, setView] = useState<AuthView>(
    params.resetToken ? "reset" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [resetToken, setResetToken] = useState(params.resetToken ?? "");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [server, setServer] = useState(apiUrl);
  const [serverOpen, setServerOpen] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const finishSignIn = async (accessToken: string, organizationId?: string) => {
    session.setToken(accessToken);
    const me = await queryClient.fetchQuery({
      queryKey: qk.me,
      queryFn: api.me,
      staleTime: 0,
    });
    const target = organizationId ?? me.memberships[0]?.organization.id;
    if (!target) {
      session.clear();
      throw new Error(t("Your account isn't in any organization yet."));
    }
    session.setOrgId(target);
    router.replace("/(org)/overview");
  };

  const applyServer = () => session.setApiUrl(server);

  const signIn = useMutation({
    mutationFn: async () => {
      applyServer();
      const result = await api.login({ email: email.trim(), password });
      await finishSignIn(result.accessToken);
    },
    onError: (error) => setNotice({ tone: "error", text: errorMessage(error) }),
  });

  const register = useMutation({
    mutationFn: async () => {
      applyServer();
      const result = await api.register({
        email: email.trim(),
        name: name.trim(),
        password,
        organizationName: organizationName.trim(),
      });
      await finishSignIn(result.accessToken, result.organizationId);
    },
    onError: (error) => setNotice({ tone: "error", text: errorMessage(error) }),
  });

  const forgot = useMutation({
    mutationFn: async () => {
      applyServer();
      await api.forgotPassword({ email: email.trim() });
    },
    onSuccess: () =>
      setNotice({
        tone: "success",
        text: t(
          "If an account exists for that email address, a password reset link has been sent.",
        ),
      }),
    onError: (error) => setNotice({ tone: "error", text: errorMessage(error) }),
  });

  const reset = useMutation({
    mutationFn: async () => {
      applyServer();
      if (password !== confirmPassword)
        throw new Error(t("Passwords do not match."));
      return api.resetPassword({
        token: resetToken.trim(),
        newPassword: password,
      });
    },
    onSuccess: (result) => {
      setNotice({
        tone: "success",
        text: result?.message ?? t("Password updated. You can sign in now."),
      });
      setPassword("");
      setConfirmPassword("");
      setView("signin");
    },
    onError: (error) => setNotice({ tone: "error", text: errorMessage(error) }),
  });

  const microsoft = useMutation({
    mutationFn: async () => {
      applyServer();
      const { authorizationUrl } = await api.microsoftLoginUrl();
      const returnUrl = Linking.createURL("/");
      const result = await WebBrowser.openAuthSessionAsync(
        authorizationUrl,
        returnUrl,
      );
      if (result.type !== "success") return;
      const query = Linking.parse(result.url).queryParams ?? {};
      const ssoError =
        typeof query.microsoftError === "string" ? query.microsoftError : "";
      const accessToken =
        typeof query.accessToken === "string" ? query.accessToken : "";
      if (ssoError || !accessToken)
        throw new Error(ssoError || t("Unable to complete Microsoft sign-in."));
      await finishSignIn(accessToken);
    },
    onError: (error) =>
      setNotice({
        tone: "error",
        text: errorMessage(error, "Unable to complete Microsoft sign-in."),
      }),
  });

  if (
    token &&
    !signIn.isPending &&
    !register.isPending &&
    !microsoft.isPending &&
    session.getOrgId()
  ) {
    return <Redirect href="/(org)/overview" />;
  }

  const switchView = (next: AuthView) => {
    setNotice(null);
    setView(next);
  };

  const passwordTooShort =
    password.length > 0 && password.length < MIN_PASSWORD;
  const canSignIn = emailLooksValid(email) && password.length > 0;
  const canRegister =
    emailLooksValid(email) &&
    password.length >= MIN_PASSWORD &&
    name.trim().length > 0 &&
    organizationName.trim().length > 0;
  const canReset =
    resetToken.trim().length > 0 &&
    password.length >= MIN_PASSWORD &&
    confirmPassword.length > 0;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <View
          className="bg-sidebar px-margin pb-group"
          style={{ paddingTop: insets.top + 12 }}
        >
          <View style={readable} className="gap-group">
            <View className="flex-row items-center justify-between">
              <Logo onDark />
              <LanguageButton onDark />
            </View>
            <View className="gap-item">
              <Text
                className="font-mono text-[12px] uppercase leading-[16px] text-primary"
                style={{ letterSpacing: 1.4 }}
              >
                {t("Semantic governance")}
              </Text>
              <Text
                className="font-display-bold text-[28px] leading-[34px] text-sidebar-foreground"
                style={{ letterSpacing: -0.6 }}
              >
                {t("One trusted definition for every number your AI quotes.")}
              </Text>
            </View>
            <View className="gap-stack">
              {[
                "Approval workflow for measures and semantic models",
                "LLM context built from approved measures and glossary only",
                "Multi-tenant, role-based, fully audited",
              ].map((line) => (
                <View key={line} className="flex-row items-start gap-stack">
                  <View className="pt-[2px]">
                    <Icon
                      icon={icons.checkCircle}
                      size={16}
                      color={c.primary}
                    />
                  </View>
                  <Text className="flex-1 font-body text-[14px] leading-[20px] text-sidebar-foreground">
                    {t(line)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        <View className="px-margin pt-group">
          <View style={readable} className="gap-inset">
            {view === "signin" || view === "register" ? (
              <View
                className="flex-row rounded-control bg-muted p-inline"
                accessibilityRole="tablist"
              >
                {(["signin", "register"] as const).map((tab) => (
                  <Pressable
                    key={tab}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: view === tab }}
                    onPress={() => switchView(tab)}
                    className={cn(
                      "min-h-[44px] flex-1 items-center justify-center rounded-[6px]",
                      view === tab && "bg-card",
                    )}
                  >
                    <Text
                      className={cn(
                        "font-body-semibold text-[14px] leading-[20px]",
                        view === tab
                          ? "text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {tab === "signin" ? t("Sign in") : t("Create workspace")}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View className="gap-inline">
              <Text
                accessibilityRole="header"
                className="font-display text-[22px] leading-[28px] text-foreground"
              >
                {view === "signin"
                  ? t("Welcome")
                  : view === "register"
                    ? t("Start a workspace")
                    : view === "forgot"
                      ? t("Forgot password")
                      : t("Reset password")}
              </Text>
              <Text className="font-body text-[15px] leading-[21px] text-muted-foreground">
                {view === "signin"
                  ? t("Sign in to your organization.")
                  : view === "register"
                    ? t("You'll be the owner of a new organization.")
                    : view === "forgot"
                      ? t(
                          "Enter your account email and we will send a password reset link.",
                        )
                      : t("Choose a new password for your account.")}
              </Text>
            </View>

            {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

            {view === "register" ? (
              <>
                <Field
                  label={t("Your name")}
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                />
                <Field
                  label={t("Organization")}
                  value={organizationName}
                  onChangeText={setOrganizationName}
                  autoCapitalize="words"
                  autoComplete="organization"
                  textContentType="organizationName"
                />
              </>
            ) : null}

            {view === "reset" ? (
              <Field
                label={t("Reset token")}
                value={resetToken}
                onChangeText={setResetToken}
                mono
                hint={t("Paste the token from the password reset email.")}
              />
            ) : (
              <Field
                label={t("Email")}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                autoCorrect={false}
              />
            )}

            {view !== "forgot" ? (
              <Field
                label={view === "reset" ? t("New password") : t("Password")}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete={
                  view === "signin" ? "current-password" : "new-password"
                }
                textContentType={view === "signin" ? "password" : "newPassword"}
                hint={
                  view === "signin" ? undefined : t("At least 10 characters")
                }
                error={
                  view !== "signin" && passwordTooShort
                    ? t("At least 10 characters")
                    : null
                }
              />
            ) : null}

            {view === "reset" ? (
              <Field
                label={t("Confirm new password")}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
            ) : null}

            {view === "signin" ? (
              <>
                <Btn
                  label={t("Sign in")}
                  onPress={() => signIn.mutate()}
                  loading={signIn.isPending}
                  disabled={!canSignIn}
                />
                <Btn
                  label={t("Forgot password?")}
                  variant="ghost"
                  onPress={() => switchView("forgot")}
                />
                <View className="flex-row items-center gap-item">
                  <View className="h-hairline flex-1 bg-border" />
                  <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
                    {t("Or continue with")}
                  </Text>
                  <View className="h-hairline flex-1 bg-border" />
                </View>
                <Btn
                  label={t("Continue with Microsoft SSO")}
                  variant="secondary"
                  icon={icons.key}
                  onPress={() => microsoft.mutate()}
                  loading={microsoft.isPending}
                />
              </>
            ) : null}
            {view === "register" ? (
              <Btn
                label={t("Create workspace")}
                onPress={() => register.mutate()}
                loading={register.isPending}
                disabled={!canRegister}
              />
            ) : null}
            {view === "forgot" ? (
              <>
                <Btn
                  label={t("Send reset link")}
                  onPress={() => forgot.mutate()}
                  loading={forgot.isPending}
                  disabled={!emailLooksValid(email)}
                />
                <Btn
                  label={t("I have a reset token")}
                  variant="secondary"
                  onPress={() => switchView("reset")}
                />
                <Btn
                  label={t("Back to sign in")}
                  variant="ghost"
                  onPress={() => switchView("signin")}
                />
              </>
            ) : null}
            {view === "reset" ? (
              <>
                <Btn
                  label={t("Update password")}
                  onPress={() => reset.mutate()}
                  loading={reset.isPending}
                  disabled={!canReset}
                />
                <Btn
                  label={t("Back to sign in")}
                  variant="ghost"
                  onPress={() => switchView("signin")}
                />
              </>
            ) : null}

            <View className="gap-item rounded-card border-hairline border-border bg-card p-inset">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: serverOpen }}
                onPress={() => setServerOpen((open) => !open)}
                className="min-h-[44px] flex-row items-center gap-item active:opacity-70"
              >
                <Icon icon={icons.server} size={18} color={c.mutedForeground} />
                <View className="flex-1">
                  <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
                    {t("Server address")}
                  </Text>
                  <Text
                    selectable
                    className="font-mono text-[12px] leading-[18px] text-muted-foreground"
                  >
                    {server}
                  </Text>
                </View>
                <Icon
                  icon={serverOpen ? icons.chevronDown : icons.chevronRight}
                  size={16}
                  color={c.mutedForeground}
                />
              </Pressable>
              {serverOpen ? (
                <Field
                  label={t("API URL")}
                  value={server}
                  onChangeText={setServer}
                  onBlur={applyServer}
                  mono
                  keyboardType="url"
                  autoCorrect={false}
                  placeholder="https://api.example.com"
                  hint={t(
                    "The address of your governance platform API. A phone cannot reach localhost on your computer.",
                  )}
                />
              ) : null}
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
