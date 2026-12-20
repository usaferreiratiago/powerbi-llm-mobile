// Language switcher shared by the sign-in screen and the navigation drawer.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";

import { useToast } from "@/components/ui/Toast";
import i18n, {
    changeLanguageAndPersist,
    LANGUAGE_OPTIONS,
    normalizeLanguageCode,
} from "@/i18n";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { Icon, icons, Sheet } from "./ui";

export function LanguageButton({ onDark = false }: { onDark?: boolean }) {
  const { t } = useTranslation();
  const c = useThemeColors();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [isChanging, setIsChanging] = useState(false);

  const options = Array.isArray(LANGUAGE_OPTIONS) ? LANGUAGE_OPTIONS : [];
  const activeLocale = normalizeLanguageCode(i18n.language ?? "en");
  const current =
    options.find((option) => option.code === activeLocale) ?? options[0];
  const tint = onDark ? c.sidebarForeground : c.foreground;

  if (!current) {
    return null;
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("Language")}: ${current.nativeLabel}`}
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
        onClose={() => setOpen(false)}
      >
        {options.map((option) => {
          const selected = option.code === current.code;
          return (
            <Pressable
              key={option.code}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.nativeLabel}
              disabled={isChanging}
              onPress={() => {
                setOpen(false);
                if (option.code === current.code) {
                  return;
                }
                setIsChanging(true);
                void changeLanguageAndPersist(option.code)
                  .then(() => {
                    toast.show({
                      message: `${t("Language set to")} ${option.nativeLabel}`,
                    });
                  })
                  .finally(() => {
                    setIsChanging(false);
                  });
              }}
              className="min-h-[52px] flex-row items-center gap-item rounded-control px-[12px] active:bg-secondary"
            >
              <Text className="flex-1 font-body text-[16px] leading-[22px] text-foreground">
                {option.nativeLabel}
              </Text>
              <Text className="font-mono text-[12px] text-muted-foreground">
                {option.shortLabel}
              </Text>
              {selected ? <Icon icon={icons.check} size={18} /> : null}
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
