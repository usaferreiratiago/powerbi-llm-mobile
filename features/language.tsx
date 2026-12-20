// Language switcher shared by the sign-in screen and the navigation drawer.

import i18n from "i18next";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";
import {
  LANGUAGE_OPTIONS,
  normalizeLanguageCode,
  setAppLanguage,
  type SupportedLanguage,
} from "@/src/i18n";

import { Icon, icons, Sheet } from "./ui";

export function LanguageButton({ onDark = false }: { onDark?: boolean }) {
  const { t } = useTranslation();
  const c = useThemeColors();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [isChanging, setIsChanging] = useState(false);

  // Always derive the selected language from the current i18next instance.
  const activeLocale = normalizeLanguageCode(
    i18n.resolvedLanguage || i18n.language,
  );

  const current = useMemo(
    () =>
      LANGUAGE_OPTIONS.find((option) => option.code === activeLocale) ??
      LANGUAGE_OPTIONS[0],
    [activeLocale],
  );

  const tint = onDark ? c.sidebarForeground : c.foreground;

  const chooseLanguage = useCallback(
    async (code: SupportedLanguage) => {
      if (isChanging) {
        return;
      }

      if (code === current.code) {
        setOpen(false);
        return;
      }

      setIsChanging(true);

      try {
        // Update the application language and persist the preference.
        await setAppLanguage(code);
        console.log("Selected language:", code);
        console.log("Current i18n language:", i18n.language);
        console.log("Resolved language:", i18n.resolvedLanguage);
        console.log("Translation test:", i18n.t("Language"));

        // Close the selector only after a successful language change.
        setOpen(false);

        const selectedLanguage = LANGUAGE_OPTIONS.find(
          (option) => option.code === code,
        );

        toast.show({
          message: `${t("Language set to")} ${
            selectedLanguage?.nativeLabel ?? code.toUpperCase()
          }`,
        });
      } catch (error) {
        console.error("Error changing application language:", error);

        toast.show({
          message: t("Unable to change language"),
        });
      } finally {
        setIsChanging(false);
      }
    },
    [current.code, isChanging, t, toast],
  );

  if (!current) {
    return null;
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("Language")}: ${current.nativeLabel}`}
        accessibilityState={{ disabled: isChanging }}
        disabled={isChanging}
        onPress={() => setOpen(true)}
        className={cn(
          "min-h-[44px] flex-row items-center gap-stack rounded-control px-[12px]",
          onDark ? "active:bg-sidebar-accent" : "active:bg-secondary",
        )}
      >
        <Icon icon={icons.globe} size={18} color={tint} />

        <Text
          className={cn(
            "font-body-medium text-[14px] leading-[20px]",
            onDark ? "text-sidebar-foreground" : "text-foreground",
          )}
        >
          {current.shortLabel}
        </Text>
      </Pressable>

      <Sheet
        visible={open}
        title={t("Language")}
        onClose={() => {
          if (!isChanging) {
            setOpen(false);
          }
        }}
      >
        {LANGUAGE_OPTIONS.map((option) => {
          const selected = option.code === current.code;

          return (
            <Pressable
              key={option.code}
              accessibilityRole="radio"
              accessibilityState={{
                selected,
                disabled: isChanging,
              }}
              accessibilityLabel={option.nativeLabel}
              disabled={isChanging}
              onPress={() => {
                void chooseLanguage(option.code);
              }}
              className={cn(
                "min-h-[52px] flex-row items-center gap-item rounded-control px-[12px]",
                "active:bg-secondary",
                selected && "bg-secondary",
              )}
            >
              <Text className="flex-1 font-body text-[16px] leading-[22px] text-foreground">
                {option.nativeLabel}
              </Text>

              <Text className="font-mono text-[12px] text-muted-foreground">
                {option.shortLabel}
              </Text>

              {selected && <Icon icon={icons.check} size={18} color={tint} />}
            </Pressable>
          );
        })}
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
