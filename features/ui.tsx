// Shared building blocks for every Ledger screen: page shell, cards, fields, badges, sheets and states.
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { readable } from "@/lib/layout";
import type { Role } from "@/lib/roles";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/* ------------------------------- Icons -------------------------------- */

export interface IconSpec {
  ios: string;
  android: string;
}

export const icons = {
  menu: { ios: "line.3.horizontal", android: "menu" },
  close: { ios: "xmark", android: "close" },
  plus: { ios: "plus", android: "add" },
  edit: { ios: "pencil", android: "edit" },
  trash: { ios: "trash", android: "delete" },
  check: { ios: "checkmark", android: "check" },
  checkCircle: { ios: "checkmark.circle.fill", android: "check_circle" },
  warning: { ios: "exclamationmark.triangle.fill", android: "warning" },
  info: { ios: "info.circle", android: "info" },
  chevronRight: { ios: "chevron.right", android: "chevron_right" },
  chevronDown: { ios: "chevron.down", android: "expand_more" },
  refresh: { ios: "arrow.clockwise", android: "refresh" },
  send: { ios: "paperplane.fill", android: "send" },
  copy: { ios: "doc.on.doc", android: "content_copy" },
  share: { ios: "square.and.arrow.up", android: "share" },
  upload: { ios: "arrow.up.doc", android: "upload_file" },
  logout: { ios: "rectangle.portrait.and.arrow.right", android: "logout" },
  globe: { ios: "globe", android: "language" },
  sparkles: { ios: "sparkles", android: "auto_awesome" },
  shield: { ios: "checkmark.shield", android: "verified_user" },
  key: { ios: "key", android: "key" },
  chat: { ios: "bubble.left.and.bubble.right", android: "forum" },
  building: { ios: "building.2", android: "apartment" },
  swap: { ios: "arrow.left.arrow.right", android: "swap_horiz" },
  dashboard: { ios: "square.grid.2x2", android: "dashboard" },
  cloud: { ios: "cloud", android: "cloud" },
  book: { ios: "book", android: "menu_book" },
  star: { ios: "star", android: "star" },
  sigma: { ios: "sum", android: "functions" },
  wand: { ios: "wand.and.stars", android: "auto_fix_high" },
  people: { ios: "person.2", android: "group" },
  lock: { ios: "lock", android: "lock" },
  home: { ios: "house", android: "home" },
  chart: { ios: "chart.bar", android: "bar_chart" },
  eye: { ios: "eye", android: "visibility" },
  database: { ios: "cylinder.split.1x2", android: "database" },
  doc: { ios: "doc.text", android: "description" },
  compare: { ios: "square.split.2x1", android: "compare" },
  person: { ios: "person.circle", android: "account_circle" },
  network: { ios: "network", android: "vpn_lock" },
  history: { ios: "clock.arrow.circlepath", android: "history" },
  play: { ios: "play.fill", android: "play_arrow" },
  pin: { ios: "pin", android: "push_pin" },
  server: { ios: "server.rack", android: "dns" },
} satisfies Record<string, IconSpec>;

export function Icon({
  icon,
  size = 20,
  color,
}: {
  icon: IconSpec;
  size?: number;
  color?: string;
}) {
  const c = useThemeColors();
  return (
    <SymbolView
      name={{
        ios: icon.ios as SFSymbol,
        android: icon.android as AndroidSymbol,
        web: icon.android as AndroidSymbol,
      }}
      size={size}
      tintColor={color ?? c.foreground}
    />
  );
}

/* ------------------------------ Drawer ------------------------------- */

export const DrawerContext = createContext<{ open: () => void }>({
  open: () => undefined,
});

/* ------------------------------- Brand ------------------------------- */

export function Logo({
  onDark = false,
  size = 32,
}: {
  onDark?: boolean;
  size?: number;
}) {
  const bar = size / 8;
  return (
    <View
      className="flex-row items-center gap-stack"
      accessibilityRole="header"
      accessibilityLabel="Ledger"
    >
      <View
        className="items-end justify-center rounded-control bg-primary"
        style={{
          width: size,
          height: size,
          flexDirection: "row",
          gap: bar / 1.5,
          paddingBottom: size / 4,
        }}
      >
        {[0.32, 0.5, 0.2].map((h, i) => (
          <View
            key={i}
            className="rounded-sm bg-primary-foreground"
            style={{ width: bar, height: size * h }}
          />
        ))}
      </View>
      <Text
        className={cn(
          "font-display",
          onDark ? "text-sidebar-foreground" : "text-foreground",
        )}
        style={{ fontSize: size * 0.56, letterSpacing: -0.4 }}
      >
        Ledger
      </Text>
    </View>
  );
}

/* ------------------------------- Shell ------------------------------- */

export interface ScreenAction {
  icon: IconSpec;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

interface ListConfig<T> {
  data: T[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactElement;
  empty?: ReactElement;
  footer?: ReactElement;
}

interface ScreenProps<T> {
  title: string;
  description?: string;
  actions?: ScreenAction[];
  children?: ReactNode;
  list?: ListConfig<T>;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Fixed content under the scroll area, such as a chat composer. */
  footer?: ReactNode;
  onBack?: () => void;
}

export function Screen<T = unknown>({
  title,
  description,
  actions = [],
  children,
  list,
  refreshing = false,
  onRefresh,
  footer,
  onBack,
}: ScreenProps<T>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const drawer = useContext(DrawerContext);
  const padding = {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: (footer ? 16 : insets.bottom) + 32,
    paddingLeft: 20 + insets.left,
    paddingRight: 20 + insets.right,
    gap: 16,
  };
  const refreshControl = onRefresh ? (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={c.primary}
    />
  ) : undefined;
  const header = (
    <View style={readable} className="gap-item">
      {description ? (
        <Text className="font-body text-[15px] leading-[21px] text-muted-foreground">
          {description}
        </Text>
      ) : null}
      {children}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View className="flex-1 bg-background">
        <View
          className="flex-row items-center gap-inline border-b-hairline border-border bg-background px-stack pb-stack"
          style={{
            paddingTop: insets.top + 4,
            paddingLeft: 8 + insets.left,
            paddingRight: 8 + insets.right,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={onBack ? t("Back") : t("Menu")}
            onPress={onBack ?? drawer.open}
            className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
          >
            <Icon
              icon={
                onBack
                  ? { ios: "chevron.left", android: "arrow_back" }
                  : icons.menu
              }
              size={22}
            />
          </Pressable>
          <Text
            accessibilityRole="header"
            className="flex-1 font-display text-[20px] leading-[26px] text-foreground"
          >
            {title}
          </Text>
          {actions.map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              disabled={action.disabled}
              onPress={action.onPress}
              className={cn(
                "min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary",
                action.disabled && "opacity-40",
              )}
            >
              <Icon icon={action.icon} size={22} />
            </Pressable>
          ))}
        </View>
        {list ? (
          <FlatList
            data={list.data}
            keyExtractor={list.keyExtractor}
            renderItem={({ item, index }) => (
              <View style={readable}>{list.renderItem(item, index)}</View>
            )}
            ListHeaderComponent={header}
            ListEmptyComponent={
              list.empty ? (
                <View style={readable}>{list.empty}</View>
              ) : undefined
            }
            ListFooterComponent={
              list.footer ? (
                <View style={readable}>{list.footer}</View>
              ) : undefined
            }
            contentContainerStyle={padding}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
          />
        ) : (
          <ScrollView
            contentContainerStyle={padding}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
          >
            {header}
          </ScrollView>
        )}
        {footer ? (
          <View
            className="border-t-hairline border-border bg-background px-margin pt-item"
            style={{ paddingBottom: insets.bottom + 12 }}
          >
            <View style={readable}>{footer}</View>
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------- Layout ------------------------------ */

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <View
      className={cn(
        "gap-item rounded-card border-hairline border-border bg-card p-inset",
        className,
      )}
    >
      {children}
    </View>
  );
}

export function SectionTitle({
  children,
  detail,
}: {
  children: string;
  detail?: string;
}) {
  return (
    <View className="gap-inline">
      <Text
        accessibilityRole="header"
        className="font-display text-[17px] leading-[22px] text-foreground"
      >
        {children}
      </Text>
      {detail ? (
        <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export function Body({
  children,
  muted = false,
  className,
}: {
  children: ReactNode;
  muted?: boolean;
  className?: string;
}) {
  return (
    <Text
      className={cn(
        "font-body text-[15px] leading-[21px]",
        muted ? "text-muted-foreground" : "text-foreground",
        className,
      )}
    >
      {children}
    </Text>
  );
}

export function Mono({
  children,
  className,
  selectable = true,
}: {
  children: ReactNode;
  className?: string;
  selectable?: boolean;
}) {
  return (
    <Text
      selectable={selectable}
      className={cn(
        "font-mono text-[12px] leading-[18px] text-foreground",
        className,
      )}
    >
      {children}
    </Text>
  );
}

/** Scrollable block for code, DAX, TMDL and JSON. */
export function CodeBlock({
  children,
  maxHeight = 280,
}: {
  children: string;
  maxHeight?: number;
}) {
  return (
    <ScrollView
      nestedScrollEnabled
      style={{ maxHeight }}
      className="rounded-control bg-muted"
      contentContainerStyle={{ padding: 12 }}
    >
      <Mono>{children}</Mono>
    </ScrollView>
  );
}

export function KeyValue({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <View className="flex-row items-start justify-between gap-item py-inline">
      <Text
        className="font-body text-[13px] leading-[18px] text-muted-foreground"
        style={{ flexShrink: 0, maxWidth: "45%" }}
      >
        {label}
      </Text>
      {typeof value === "string" || typeof value === "number" ? (
        <Text
          selectable
          className={cn(
            "flex-1 text-right text-[13px] leading-[18px] text-foreground",
            mono ? "font-mono" : "font-body-medium",
          )}
        >
          {value}
        </Text>
      ) : (
        <View className="flex-1 items-end">{value}</View>
      )}
    </View>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <View className="min-w-[140px] flex-1 gap-inline rounded-card border-hairline border-border bg-card p-inset">
      <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
        {label}
      </Text>
      <Text
        className="font-display text-[28px] leading-[34px] text-foreground"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {value}
      </Text>
      {hint ? (
        <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function ProgressBar({
  value,
  tone = "primary",
}: {
  value: number;
  tone?: "primary" | "success";
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      className="h-[8px] overflow-hidden rounded-full bg-muted"
    >
      <View
        className={cn(
          "h-full rounded-full",
          tone === "success" ? "bg-success" : "bg-primary",
        )}
        style={{ width: `${pct}%` }}
      />
    </View>
  );
}

/* ------------------------------ Controls ----------------------------- */

interface BtnProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  icon?: IconSpec;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  small?: boolean;
}

const btnBox = {
  primary: "bg-primary active:opacity-80",
  secondary: "border-hairline border-border bg-card active:bg-secondary",
  ghost: "active:bg-secondary",
  destructive: "bg-destructive active:opacity-80",
};
const btnText = {
  primary: "text-primary-foreground",
  secondary: "text-foreground",
  ghost: "text-foreground",
  destructive: "text-destructive-foreground",
};

export function Btn({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  className,
  small = false,
}: BtnProps) {
  const c = useThemeColors();
  const inactive = disabled || loading;
  const color =
    variant === "primary"
      ? c.primaryForeground
      : variant === "destructive"
        ? c.destructiveForeground
        : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      className={cn(
        "min-h-[44px] flex-row items-center justify-center gap-stack rounded-control",
        small ? "px-[12px]" : "min-h-[48px] px-[16px]",
        btnBox[variant],
        inactive && "opacity-50",
        className,
      )}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Icon icon={icon} size={18} color={color} />
      ) : null}
      <Text
        className={cn(
          "font-body-semibold text-[15px] leading-[20px]",
          btnText[variant],
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

interface FieldProps extends Omit<TextInputProps, "onChange"> {
  label: string;
  hint?: string;
  error?: string | null;
  mono?: boolean;
  area?: boolean;
}

export function Field({
  label,
  hint,
  error,
  mono = false,
  area = false,
  className,
  ...props
}: FieldProps) {
  const c = useThemeColors();
  return (
    <View className="gap-inline">
      <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.mutedForeground}
        multiline={area}
        textAlignVertical={area ? "top" : "center"}
        autoCapitalize="none"
        className={cn(
          "min-h-[44px] rounded-control border-hairline border-border bg-card px-[12px] py-[10px] text-[16px] text-foreground",
          mono ? "font-mono text-[13px]" : "font-body",
          area && "min-h-[112px]",
          error && "border-destructive",
          className,
        )}
        {...props}
      />
      {error ? (
        <Text className="font-body text-[13px] leading-[18px] text-destructive">
          {error}
        </Text>
      ) : hint ? (
        <Text className="font-body text-[13px] leading-[18px] text-muted-foreground">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

/** A short set of choices shown as chips. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="gap-inline">
      {label ? (
        <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
          {label}
        </Text>
      ) : null}
      <View
        className="flex-row flex-wrap gap-stack"
        accessibilityRole="radiogroup"
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              onPress={() => onChange(option.value)}
              className={cn(
                "min-h-[44px] items-center justify-center rounded-control border-hairline px-[14px]",
                selected
                  ? "border-foreground bg-foreground"
                  : "border-border bg-card active:bg-secondary",
              )}
            >
              <Text
                className={cn(
                  "font-body-medium text-[14px] leading-[20px]",
                  selected ? "text-background" : "text-foreground",
                )}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A long set of choices: a field that opens a list. */
export function SelectField<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  options: Option<T>[];
  value: T | "";
  onChange: (value: T) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <View className="gap-inline">
      <Text className="font-body-medium text-[13px] leading-[18px] text-foreground">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder ?? ""}`}
        onPress={() => setOpen(true)}
        className="min-h-[44px] flex-row items-center gap-stack rounded-control border-hairline border-border bg-card px-[12px] py-[10px] active:bg-secondary"
      >
        <Text
          className={cn(
            "flex-1 font-body text-[16px]",
            current ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {current?.label ?? placeholder ?? ""}
        </Text>
        <Icon icon={icons.chevronDown} size={18} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: option.value === value }}
            onPress={() => {
              onChange(option.value);
              setOpen(false);
            }}
            className="min-h-[48px] flex-row items-center gap-item rounded-control px-[12px] active:bg-secondary"
          >
            <Text className="flex-1 font-body text-[16px] leading-[22px] text-foreground">
              {option.label}
            </Text>
            {option.value === value ? (
              <Icon icon={icons.check} size={18} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

/* ------------------------------- Badges ------------------------------ */

type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const toneBox: Record<Tone, string> = {
  neutral: "bg-muted",
  success: "bg-success/15",
  warning: "bg-accent",
  danger: "bg-destructive/15",
  info: "bg-secondary",
};
const toneText: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  success: "text-success",
  warning: "text-foreground",
  danger: "text-destructive",
  info: "text-foreground",
};

const ROLE_LABEL_KEYS: Record<string, string> = {
  OWNER: "roles.owner",
  ADMIN: "roles.admin",
  EDITOR: "roles.editor",
  VIEWER: "roles.viewer",
};

export function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: Tone;
}) {
  return (
    <View
      className={cn(
        "self-start rounded-full px-[10px] py-[3px]",
        toneBox[tone],
      )}
    >
      <Text
        className={cn(
          "font-body-medium text-[12px] leading-[16px]",
          toneText[tone],
        )}
      >
        {label}
      </Text>
    </View>
  );
}

const statusTone = (status: string): Tone => {
  const value = status.toUpperCase();
  if (
    [
      "APPROVED",
      "ENRICHED",
      "HEALTHY",
      "ACTIVE",
      "CONNECTED",
      "OK",
      "SUCCESS",
      "COMPARED",
      "IMPROVED",
    ].includes(value)
  )
    return "success";
  if (["DRAFT", "RAW", "PENDING", "WARNING", "MEDIUM", "ADDED"].includes(value))
    return "warning";
  if (
    [
      "ERROR",
      "FAILED",
      "UNHEALTHY",
      "REMOVED",
      "HIGH",
      "CRITICAL",
      "INACTIVE",
    ].includes(value)
  )
    return "danger";
  return "neutral";
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  return (
    <Badge label={label ?? status.toUpperCase()} tone={statusTone(status)} />
  );
}

export function RoleBadge({ role }: { role: Role | string }) {
  const { t } = useTranslation();
  const normalized = role.trim().toUpperCase();
  const key = ROLE_LABEL_KEYS[normalized];
  const label = key
    ? t(key, { defaultValue: role })
    : t(`roles.${normalized.toLowerCase()}`, { defaultValue: role });

  return (
    <Badge
      label={label}
      tone={
        normalized === "OWNER"
          ? "warning"
          : normalized === "ADMIN"
            ? "info"
            : "neutral"
      }
    />
  );
}

/* ------------------------------- States ------------------------------ */

export function Banner({
  tone,
  children,
}: {
  tone: "info" | "success" | "error";
  children: string;
}) {
  const c = useThemeColors();
  const color =
    tone === "error"
      ? c.destructive
      : tone === "success"
        ? c.success
        : c.foreground;
  return (
    <View
      accessibilityRole="alert"
      className={cn(
        "flex-row items-start gap-stack rounded-control p-[12px]",
        tone === "error"
          ? "bg-destructive/10"
          : tone === "success"
            ? "bg-success/10"
            : "bg-secondary",
      )}
    >
      <View className="pt-[1px]">
        <Icon
          icon={
            tone === "error"
              ? icons.warning
              : tone === "success"
                ? icons.checkCircle
                : icons.info
          }
          size={18}
          color={color}
        />
      </View>
      <Text
        selectable
        className="flex-1 font-body text-[14px] leading-[20px] text-foreground"
      >
        {children}
      </Text>
    </View>
  );
}

export function ErrorBox({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <View className="gap-item">
      <Banner tone="error">{message}</Banner>
      {onRetry && retryLabel ? (
        <Btn
          label={retryLabel}
          variant="secondary"
          icon={icons.refresh}
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon = icons.doc,
  title,
  hint,
  action,
}: {
  icon?: IconSpec;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  const c = useThemeColors();
  return (
    <View className="items-center gap-item rounded-card border-hairline border-dashed border-border px-margin py-group">
      <View className="h-[48px] w-[48px] items-center justify-center rounded-full bg-muted">
        <Icon icon={icon} size={22} color={c.mutedForeground} />
      </View>
      <Text className="text-center font-display text-[17px] leading-[22px] text-foreground">
        {title}
      </Text>
      {hint ? (
        <Text className="text-center font-body text-[14px] leading-[20px] text-muted-foreground">
          {hint}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-item" accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          className="gap-stack rounded-card border-hairline border-border bg-card p-inset"
        >
          <View className="h-[16px] w-2/3 rounded bg-muted" />
          <View className="h-[12px] w-full rounded bg-muted" />
          <View className="h-[12px] w-1/2 rounded bg-muted" />
        </View>
      ))}
    </View>
  );
}

/* ------------------------------- Sheets ------------------------------ */

export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View className="flex-1 bg-background">
          <View
            className="flex-row items-center gap-stack border-b-hairline border-border px-margin pb-stack"
            style={{ paddingTop: Platform.OS === "ios" ? 12 : insets.top + 8 }}
          >
            <Text
              accessibilityRole="header"
              className="flex-1 font-display text-[18px] leading-[24px] text-foreground"
            >
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Close")}
              onPress={onClose}
              className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-secondary"
            >
              <Icon icon={icons.close} size={20} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: 20,
              gap: 16,
              paddingBottom: (footer ? 16 : insets.bottom) + 24,
            }}
          >
            <View style={readable} className="gap-inset">
              {children}
            </View>
          </ScrollView>
          {footer ? (
            <View
              className="border-t-hairline border-border px-margin pt-item"
              style={{ paddingBottom: insets.bottom + 12 }}
            >
              <View style={readable} className="gap-stack">
                {footer}
              </View>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ------------------------------ Confirm ------------------------------ */

interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  resolve: (confirmed: boolean) => void;
}

let pending: ConfirmRequest | null = null;
const confirmListeners = new Set<() => void>();
const publish = (next: ConfirmRequest | null) => {
  pending = next;
  confirmListeners.forEach((listener) => listener());
};

/** Asks before an action that cannot be undone. Resolves true when the person confirms. */
export function confirm(
  request: Omit<ConfirmRequest, "resolve">,
): Promise<boolean> {
  return new Promise((resolve) => publish({ ...request, resolve }));
}

export function ConfirmHost() {
  const request = useSyncExternalStore(
    (listener) => {
      confirmListeners.add(listener);
      return () => confirmListeners.delete(listener);
    },
    () => pending,
    () => pending,
  );
  const answer = (confirmed: boolean) => {
    request?.resolve(confirmed);
    publish(null);
  };
  return (
    <Modal
      visible={!!request}
      transparent
      animationType="fade"
      onRequestClose={() => answer(false)}
    >
      <View className="flex-1 items-center justify-center bg-black/50 px-margin">
        <View
          className="w-full max-w-[400px] gap-inset rounded-card bg-card p-margin"
          accessibilityRole="alert"
        >
          <Text className="font-display text-[18px] leading-[24px] text-foreground">
            {request?.title}
          </Text>
          {request?.message ? (
            <Text className="font-body text-[15px] leading-[21px] text-muted-foreground">
              {request.message}
            </Text>
          ) : null}
          <View className="flex-row gap-item">
            <Btn
              label={request?.cancelLabel ?? ""}
              variant="secondary"
              onPress={() => answer(false)}
              className="flex-1"
            />
            <Btn
              label={request?.confirmLabel ?? ""}
              variant={request?.destructive ? "destructive" : "primary"}
              onPress={() => answer(true)}
              className="flex-1"
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* ------------------------------ Helpers ------------------------------ */

export function formatDate(value?: string | null, locale?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const pretty = (value: unknown): string => {
  try {
    return typeof value === "string" ? value : JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
