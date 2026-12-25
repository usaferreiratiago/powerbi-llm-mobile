// Users & Profile: manage organization users, roles, profile details, photos, and passwords.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, Platform, Text, useWindowDimensions, View } from "react-native";

import { Toggle } from "@/components/native";
import { useToast } from "@/components/ui/Toast";
import { trimmedOrUndefined, useForm, useOrgQuery } from "@/features/hooks";
import {
  Banner,
  Body,
  Btn,
  Card,
  Chips,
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
import { asList, enc, errorMessage, http } from "@/lib/http";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

const ROLES = ["OWNER", "ADMIN", "EDITOR", "VIEWER"] as const;
type Role = (typeof ROLES)[number];

const ROLE_RANK: Record<Role, number> = {
  VIEWER: 1,
  EDITOR: 2,
  ADMIN: 3,
  OWNER: 4,
};

const ROLE_LABEL_KEYS: Record<Role, string> = {
  OWNER: "roles.owner",
  ADMIN: "roles.admin",
  EDITOR: "roles.editor",
  VIEWER: "roles.viewer",
};

const LIMITS = {
  name: 120,
  email: 255,
  jobTitle: 120,
  phone: 40,
  passwordMin: 8,
  passwordMax: 128,
  avatarMaxBytes: 2 * 1024 * 1024,
} as const;

const AVATAR_SIZE = 48;
const PREVIEW_AVATAR_SIZE = 56;

const AVATAR_URL_OR_DATA_URI_REGEX =
  /^(https?:\/\/.+|data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+)$/i;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface UserMembershipView {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: Role;
  createdAt: string;
}

interface UserProfileView {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  phone: string | null;
  isActive: boolean;
  hasPassword?: boolean;
  createdAt: string;
  updatedAt: string;
  memberships?: UserMembershipView[];
}

const EMPTY_FORM = {
  name: "",
  email: "",
  jobTitle: "",
  phone: "",
  avatarUrl: "",
  password: "",
};

const EMPTY_PASSWORD_FORM = {
  currentPassword: "",
  newPassword: "",
};

function normalizeRole(value: unknown): Role | null {
  if (typeof value !== "string") return null;
  const upper = value.toUpperCase();
  if (ROLES.includes(upper as Role)) {
    return upper as Role;
  }
  return null;
}

function getUserOrgRole(user: UserProfileView, orgId: string): Role | null {
  const match = user.memberships?.find((m) => m.organizationId === orgId);
  return normalizeRole(match?.role) ?? null;
}

function getInitials(name: string, email?: string): string {
  const words = (name || email || "U").trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) return "U";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: number }).status;
  return status === 404;
}

function unwrapUserProfile(raw: unknown): UserProfileView {
  if (raw && typeof raw === "object" && "user" in raw && raw.user) {
    return raw.user as UserProfileView;
  }
  return raw as UserProfileView;
}

async function pickImageAsDataUri(): Promise<string | null> {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/png,image/jpeg,image/jpg,image/webp,image/gif";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        if (file.size > LIMITS.avatarMaxBytes) {
          reject(new Error("Image must be 2 MB or smaller."));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const result =
            typeof reader.result === "string" ? reader.result : null;
          resolve(result);
        };
        reader.onerror = () =>
          reject(new Error("Could not read the selected image."));
        reader.readAsDataURL(file);
      };
      input.click();
    });
  }

  return null;
}

export default function UserScreen() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin } = useOrg();

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const roleLabel = (value: Role): string =>
    t(ROLE_LABEL_KEYS[value], { defaultValue: value });

  const usersListQueryKey = useMemo(
    () => ["org-users", orgId] as const,
    [orgId],
  );

  const me = useOrgQuery<UserProfileView>(orgId, "/users/me", {
    enabled: Boolean(orgId),
    select: unwrapUserProfile,
  });

  // Top-level /users controller (not nested under /organizations/:orgId/users).
  const usersQuery = useQuery<UserProfileView[]>({
    queryKey: usersListQueryKey,
    enabled: Boolean(orgId),
    staleTime: 15_000,
    retry: 1,
    queryFn: async () => {
      const raw = await http<unknown>(
        "GET",
        `/users?organizationId=${enc(orgId)}&limit=100`,
      );
      return asList<UserProfileView>(raw);
    },
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfileView | null>(null);
  const [role, setRole] = useState<Role>("EDITOR");
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState<UserProfileView | null>(
    null,
  );
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>(
    {},
  );

  const form = useForm(EMPTY_FORM);
  const setValuesRef = useRef(form.setValues);
  setValuesRef.current = form.setValues;
  const v = form.values;

  const passwordForm = useForm(EMPTY_PASSWORD_FORM);
  const setPasswordValuesRef = useRef(passwordForm.setValues);
  setPasswordValuesRef.current = passwordForm.setValues;
  const pv = passwordForm.values;

  const currentUser = me.data ?? null;

  const currentUserRole = useMemo(() => {
    if (!currentUser || !orgId) return null;
    return getUserOrgRole(currentUser, orgId);
  }, [currentUser, orgId]);

  const canManageOrgUsers =
    Boolean(canAdmin) ||
    (currentUserRole !== null && ROLE_RANK[currentUserRole] >= ROLE_RANK.ADMIN);

  const allUsers = useMemo(() => {
    const list = Array.isArray(usersQuery.data) ? usersQuery.data : [];
    if (currentUser && !list.some((u) => u.id === currentUser.id)) {
      return [currentUser, ...list];
    }
    return list;
  }, [usersQuery.data, currentUser]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle ?? "").toLowerCase().includes(q),
    );
  }, [allUsers, searchQuery]);

  useEffect(() => {
    setOpen(false);
    setEditing(null);
    setPasswordOpen(false);
    setPasswordUser(null);
    setSearchQuery("");
    setFailedAvatars({});
  }, [orgId]);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPreviewFailed(false);
    if (!editing) {
      setValuesRef.current(EMPTY_FORM);
      setRole("EDITOR");
      setIsActive(true);
      return;
    }
    setValuesRef.current({
      name: editing.name ?? "",
      email: editing.email ?? "",
      jobTitle: editing.jobTitle ?? "",
      phone: editing.phone ?? "",
      avatarUrl: editing.avatarUrl ?? "",
      password: "",
    });
    setRole(getUserOrgRole(editing, orgId) ?? "VIEWER");
    setIsActive(Boolean(editing.isActive));
  }, [open, editing, orgId]);

  useEffect(() => {
    if (!passwordOpen) return;
    setPasswordError(null);
    setPasswordValuesRef.current(EMPTY_PASSWORD_FORM);
  }, [passwordOpen, passwordUser]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: usersListQueryKey });
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/users/me"),
    });
    void queryClient.invalidateQueries({ queryKey: qk.me });
  };

  const syncCurrentUserCache = async (updated: UserProfileView) => {
    if (currentUser?.id !== updated.id) return;
    const meKey = qk.feature(orgId, "/users/me");
    queryClient.setQueryData(meKey, (previous: unknown) => {
      if (!previous || typeof previous !== "object") return updated;
      return { ...(previous as Record<string, unknown>), ...updated };
    });
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: meKey }),
      queryClient.invalidateQueries({ queryKey: qk.me }),
    ]);
  };

  const handleUploadPhoto = async () => {
    try {
      const dataUri = await pickImageAsDataUri();
      if (!dataUri) {
        if (Platform.OS !== "web") {
          toast.show({
            message: t("Paste an image URL below or upload from the web app."),
          });
        }
        return;
      }
      setFormError(null);
      setPreviewFailed(false);
      form.set("avatarUrl")(dataUri);
    } catch (error) {
      const msg = errorMessage(error, t("Unable to upload profile photo."));
      setFormError(msg);
      toast.show({ message: msg });
    }
  };
  {
    /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
  }
  const save = useMutation({
    mutationFn: async () => {
      if (!orgId) {
        throw new Error(t("Select an organization before saving."));
      }

      const trimmedName = v.name.trim();
      const trimmedEmail = v.email.trim().toLowerCase();
      const trimmedAvatar = v.avatarUrl.trim();

      if (!trimmedName) {
        throw new Error(t("Full name is required."));
      }
      if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
        throw new Error(t("Enter a valid email address."));
      }
      if (trimmedAvatar && !AVATAR_URL_OR_DATA_URI_REGEX.test(trimmedAvatar)) {
        throw new Error(
          t("Photo must be a valid HTTP/HTTPS URL or an uploaded image."),
        );
      }
      if (!editing && v.password) {
        if (
          v.password.length < LIMITS.passwordMin ||
          v.password.length > LIMITS.passwordMax
        ) {
          throw new Error(
            t("Password must be between {{min}} and {{max}} characters.", {
              min: LIMITS.passwordMin,
              max: LIMITS.passwordMax,
            }),
          );
        }
      }

      if (!editing) {
        return http<UserProfileView>("POST", "/users", {
          name: trimmedName,
          email: trimmedEmail,
          jobTitle: trimmedOrUndefined(v.jobTitle) ?? null,
          phone: trimmedOrUndefined(v.phone) ?? null,
          password: trimmedOrUndefined(v.password),
          avatarUrl: trimmedAvatar || null,
          organizationId: orgId,
          role,
          isActive: true,
        });
      }

      const isSelf = currentUser?.id === editing.id;
      const endpoint = isSelf ? "/users/me" : `/users/${enc(editing.id)}`;

      let updated = await http<UserProfileView>("PATCH", endpoint, {
        name: trimmedName,
        email: trimmedEmail,
        jobTitle: trimmedOrUndefined(v.jobTitle) ?? null,
        phone: trimmedOrUndefined(v.phone) ?? null,
        avatarUrl: trimmedAvatar || null,
        ...(canManageOrgUsers ? { isActive } : {}),
      });

      if (canManageOrgUsers) {
        updated = await http<UserProfileView>(
          "PUT",
          `/users/${enc(editing.id)}/memberships`,
          {
            organizationId: orgId,
            role,
          },
        );
      }

      return updated;
    },
    onSuccess: async (saved) => {
      setFailedAvatars((prev) => {
        const next = { ...prev };
        delete next[saved.id];
        return next;
      });
      await syncCurrentUserCache(saved);
      refresh();
      toast.show({
        message: editing
          ? t("User profile saved.")
          : t("User created and added to organization."),
      });
      setOpen(false);
    },
    onError: (error) => {
      setFormError(
        errorMessage(
          error,
          editing
            ? t("Unable to save user profile.")
            : t("Unable to create user."),
        ),
      );
    },
  });

  const changePassword = useMutation({
    mutationFn: async () => {
      if (!passwordUser) {
        throw new Error(t("No user selected."));
      }
      if (
        pv.newPassword.length < LIMITS.passwordMin ||
        pv.newPassword.length > LIMITS.passwordMax
      ) {
        throw new Error(
          t("New password must be between {{min}} and {{max}} characters.", {
            min: LIMITS.passwordMin,
            max: LIMITS.passwordMax,
          }),
        );
      }

      return http<{ success: true }>(
        "PATCH",
        `/users/${enc(passwordUser.id)}/password`,
        {
          ...(pv.currentPassword.trim()
            ? { currentPassword: pv.currentPassword.trim() }
            : {}),
          newPassword: pv.newPassword,
        },
      );
    },
    onSuccess: () => {
      toast.show({ message: t("Password updated.") });
      setPasswordOpen(false);
    },
    onError: (error) => {
      setPasswordError(errorMessage(error, t("Unable to update password.")));
    },
  });

  const removeAvatar = useMutation({
    mutationFn: (item: UserProfileView) => {
      const endpoint =
        currentUser?.id === item.id
          ? "/users/me/avatar"
          : `/users/${enc(item.id)}/avatar`;
      return http<UserProfileView>("DELETE", endpoint);
    },
    onSuccess: async (updated) => {
      setFailedAvatars((prev) => {
        const next = { ...prev };
        delete next[updated.id];
        return next;
      });
      await syncCurrentUserCache(updated);
      refresh();
      toast.show({ message: t("Profile photo removed.") });
    },
    onError: (error) => {
      toast.show({
        message: errorMessage(error, t("Unable to remove profile photo.")),
      });
    },
  });

  const startCreate = () => {
    save.reset();
    setEditing(null);
    setOpen(true);
  };

  const startEdit = (item: UserProfileView) => {
    save.reset();
    setEditing(item);
    setOpen(true);
  };

  const startPassword = (item: UserProfileView) => {
    changePassword.reset();
    setPasswordUser(item);
    setPasswordOpen(true);
  };

  const canEditUser = (item: UserProfileView) =>
    currentUser?.id === item.id || canManageOrgUsers;

  const usersListNotFound = isNotFoundError(usersQuery.error);

  const previewAvatarSrc = v.avatarUrl.trim();
  const showPreviewAvatar = Boolean(previewAvatarSrc) && !previewFailed;

  const renderUserCard = (item: UserProfileView) => {
    const roleInOrg = getUserOrgRole(item, orgId);
    const avatarSrc = item.avatarUrl?.trim() || "";
    const showAvatar = Boolean(avatarSrc) && !failedAvatars[item.id];
    const editable = canEditUser(item);

    return (
      <Card>
        <View className="flex-row items-start gap-item">
          <View
            className="shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted"
            style={{
              width: AVATAR_SIZE,
              height: AVATAR_SIZE,
              borderRadius: AVATAR_SIZE / 2,
            }}
          >
            {showAvatar ? (
              <Image
                source={{ uri: avatarSrc }}
                resizeMode="cover"
                style={{
                  width: AVATAR_SIZE,
                  height: AVATAR_SIZE,
                  borderRadius: AVATAR_SIZE / 2,
                }}
                onError={() =>
                  setFailedAvatars((prev) => ({
                    ...prev,
                    [item.id]: true,
                  }))
                }
              />
            ) : (
              <Text className="font-body-semibold text-[14px] text-muted-foreground">
                {getInitials(item.name, item.email)}
              </Text>
            )}
          </View>

          <View className="min-w-0 flex-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text
                numberOfLines={1}
                className="font-body-semibold text-[16px] leading-[22px] text-foreground"
              >
                {item.name}
              </Text>
              {currentUser?.id === item.id ? (
                <StatusBadge status="ACTIVE" label={t("You")} />
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              className="font-mono text-[12px] leading-[16px] text-muted-foreground"
            >
              {item.email}
            </Text>
            {item.jobTitle ? (
              <Text
                numberOfLines={1}
                className="mt-0.5 text-[12px] leading-[16px] text-muted-foreground"
              >
                {item.jobTitle}
              </Text>
            ) : null}
          </View>

          <StatusBadge
            status={item.isActive ? "ACTIVE" : "INACTIVE"}
            label={item.isActive ? t("Active") : t("Inactive")}
          />
        </View>

        {roleInOrg ? (
          <KeyValue
            label={t("Organization Role")}
            value={
              <StatusBadge status={roleInOrg} label={roleLabel(roleInOrg)} />
            }
          />
        ) : null}

        {item.phone ? (
          <KeyValue label={t("Phone")} value={item.phone} mono />
        ) : null}

        {item.updatedAt ? (
          <KeyValue
            label={t("Updated")}
            value={formatDate(item.updatedAt, i18n.language)}
          />
        ) : null}

        {editable ? (
          <View className="flex-row flex-wrap gap-stack">
            <Btn
              small
              variant="secondary"
              label={t("Edit")}
              icon={icons.edit}
              onPress={() => startEdit(item)}
            />
            <Btn
              small
              variant="secondary"
              label={t("Password")}
              icon={icons.key}
              onPress={() => startPassword(item)}
            />
            {avatarSrc ? (
              <Btn
                small
                variant="ghost"
                label={t("Remove photo")}
                icon={icons.trash}
                loading={
                  removeAvatar.isPending &&
                  removeAvatar.variables?.id === item.id
                }
                disabled={removeAvatar.isPending}
                onPress={() => removeAvatar.mutate(item)}
              />
            ) : null}
          </View>
        ) : null}
      </Card>
    );
  };

  const emptyContent =
    usersQuery.isLoading || me.isLoading ? (
      <SkeletonRows />
    ) : usersQuery.error && !usersListNotFound ? undefined : (
      <EmptyState
        icon={icons.key}
        title={t("No users found")}
        hint={t(
          "Add users to collaborate and manage access roles in this organization.",
        )}
        action={
          canManageOrgUsers ? (
            <Btn
              label={t("Add User")}
              icon={icons.plus}
              onPress={startCreate}
            />
          ) : undefined
        }
      />
    );

  return (
    <>
      <Screen<UserProfileView>
        title={t("Users & Profile")}
        description={t(
          "Manage user profiles, profile photos, passwords, and organization access roles.",
        )}
        actions={
          canManageOrgUsers
            ? [
                {
                  icon: icons.plus,
                  label: t("Add User"),
                  onPress: startCreate,
                },
              ]
            : []
        }
        refreshing={usersQuery.isRefetching || me.isRefetching}
        onRefresh={() => {
          void usersQuery.refetch();
          void me.refetch();
        }}
        list={
          isWide
            ? undefined
            : {
                data: filteredUsers,
                keyExtractor: (item) => item.id,
                renderItem: renderUserCard,
                empty: emptyContent,
              }
        }
      >
        <Field
          label={t("Search")}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t("Search by name, email, or title...")}
          autoCorrect={false}
          autoCapitalize="none"
        />

        {usersListNotFound ? (
          <Banner tone="info">
            {t(
              "Organization user directory endpoint is unavailable; showing your current profile.",
            )}
          </Banner>
        ) : null}

        {usersQuery.error && !usersListNotFound ? (
          <ErrorBox
            message={errorMessage(
              usersQuery.error,
              t("Unable to load user profile and organization users."),
            )}
            retryLabel={t("Retry")}
            onRetry={() => void usersQuery.refetch()}
          />
        ) : null}

        {isWide ? (
          filteredUsers.length === 0 ? (
            emptyContent
          ) : (
            <View className="flex-row flex-wrap gap-item">
              {filteredUsers.map((item) => (
                <View
                  key={item.id}
                  className="min-w-[340px] flex-1 basis-[48%]"
                >
                  {renderUserCard(item)}
                </View>
              ))}
            </View>
          )
        ) : null}
      </Screen>

      {/* Create / Edit User Sheet */}
      <Sheet
        visible={open}
        title={editing ? t("Edit Profile") : t("Create New User")}
        onClose={() => setOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={editing ? t("Save profile") : t("Create User")}
              loading={save.isPending}
              disabled={
                !orgId || !v.name.trim() || !v.email.trim() || save.isPending
              }
              onPress={() => save.mutate()}
            />
          </View>
        }
      >
        {formError ? <Banner tone="error">{formError}</Banner> : null}

        {/* Photo Upload & Preview */}
        <View className="flex-row flex-wrap items-center gap-item rounded-control border border-border bg-muted/40 p-3">
          <View
            className="shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted"
            style={{
              width: PREVIEW_AVATAR_SIZE,
              height: PREVIEW_AVATAR_SIZE,
              borderRadius: PREVIEW_AVATAR_SIZE / 2,
            }}
          >
            {showPreviewAvatar ? (
              <Image
                source={{ uri: previewAvatarSrc }}
                resizeMode="cover"
                style={{
                  width: PREVIEW_AVATAR_SIZE,
                  height: PREVIEW_AVATAR_SIZE,
                  borderRadius: PREVIEW_AVATAR_SIZE / 2,
                }}
                onError={() => setPreviewFailed(true)}
              />
            ) : (
              <Text className="font-body-semibold text-[16px] text-muted-foreground">
                {getInitials(
                  v.name || editing?.name || "",
                  v.email || editing?.email,
                )}
              </Text>
            )}
          </View>

          <View className="min-w-[180px] flex-1 gap-1">
            <Text className="font-body-medium text-[14px] text-foreground">
              {t("Profile Photo")}
            </Text>
            <Text className="text-[12px] text-muted-foreground">
              {t("PNG, JPG, WebP, or GIF up to 2 MB.")}
            </Text>
          </View>

          <View className="flex-row flex-wrap gap-stack">
            <Btn
              small
              variant="secondary"
              label={t("Upload photo")}
              icon={icons.upload}
              onPress={() => void handleUploadPhoto()}
            />
            {previewAvatarSrc ? (
              <Btn
                small
                variant="ghost"
                label={t("Clear")}
                icon={icons.trash}
                onPress={() => {
                  setPreviewFailed(false);
                  form.set("avatarUrl")("");
                }}
              />
            ) : null}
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
              label={t("Full Name *")}
              value={v.name}
              onChangeText={(text) => {
                setFormError(null);
                form.set("name")(text);
              }}
              autoCapitalize="words"
              placeholder={t("Jane Doe")}
              maxLength={LIMITS.name}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Email *")}
              value={v.email}
              onChangeText={(text) => {
                setFormError(null);
                form.set("email")(text);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="jane.doe@company.com"
              maxLength={LIMITS.email}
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
              label={t("Job Title")}
              value={v.jobTitle}
              onChangeText={form.set("jobTitle")}
              placeholder={t("Senior Data Engineer")}
              maxLength={LIMITS.jobTitle}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Phone")}
              value={v.phone}
              onChangeText={form.set("phone")}
              keyboardType="phone-pad"
              mono
              placeholder="+1 555 010 9999"
              maxLength={LIMITS.phone}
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
              label={t("Photo URL")}
              value={v.avatarUrl.startsWith("data:image/") ? "" : v.avatarUrl}
              onChangeText={(text) => {
                setFormError(null);
                setPreviewFailed(false);
                form.set("avatarUrl")(text);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={
                v.avatarUrl.startsWith("data:image/")
                  ? t("Uploaded image active (paste a URL to replace)")
                  : "https://example.com/photo.jpg"
              }
            />
          </View>
          {!editing ? (
            <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
              <Field
                label={t("Initial Password (Optional)")}
                value={v.password}
                onChangeText={(text) => {
                  setFormError(null);
                  form.set("password")(text);
                }}
                secureTextEntry
                mono
                placeholder={t("Min. 8 characters")}
                maxLength={LIMITS.passwordMax}
              />
            </View>
          ) : null}
        </View>

        {canManageOrgUsers ? (
          <Chips
            label={t("Organization Role")}
            options={ROLES.map((value) => ({
              value,
              label: roleLabel(value),
            }))}
            value={role}
            onChange={(next) => setRole(next as Role)}
          />
        ) : null}

        {editing && canManageOrgUsers ? (
          <Toggle
            label={t("Account active")}
            value={isActive}
            onChange={setIsActive}
          />
        ) : null}

        <Body muted>
          {t("Changes are synced directly with your organization server.")}
        </Body>
      </Sheet>

      {/* Password Update Sheet */}
      <Sheet
        visible={passwordOpen}
        title={t("Password")}
        onClose={() => setPasswordOpen(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Update password")}
              loading={changePassword.isPending}
              disabled={!pv.newPassword.trim() || changePassword.isPending}
              onPress={() => changePassword.mutate()}
            />
          </View>
        }
      >
        {passwordError ? <Banner tone="error">{passwordError}</Banner> : null}

        {passwordUser ? (
          <Body muted>
            {t("Updating password for {{name}} ({{email}}).", {
              name: passwordUser.name,
              email: passwordUser.email,
            })}
          </Body>
        ) : null}

        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Current Password (Optional for Admin Reset)")}
              value={pv.currentPassword}
              onChangeText={(text) => {
                setPasswordError(null);
                passwordForm.set("currentPassword")(text);
              }}
              secureTextEntry
              mono
              placeholder="••••••••"
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("New Password *")}
              value={pv.newPassword}
              onChangeText={(text) => {
                setPasswordError(null);
                passwordForm.set("newPassword")(text);
              }}
              secureTextEntry
              mono
              placeholder={t("Min. 8 characters")}
              maxLength={LIMITS.passwordMax}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}
