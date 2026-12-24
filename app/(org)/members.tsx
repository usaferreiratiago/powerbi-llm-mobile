// Members: who belongs to the organization and which role each person holds.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, useWindowDimensions, View } from "react-native";

import { useToast } from "@/components/ui/Toast";
import { useOrgQuery } from "@/features/hooks";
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
  icons,
  RoleBadge,
  Screen,
  Sheet,
  SkeletonRows,
} from "@/features/ui";
import { qk } from "@/lib/api";
import { asList, enc, errorMessage, http, orgPath } from "@/lib/http";
import type { Role } from "@/lib/roles";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

interface Member {
  id: string;
  userId: string;
  role: Role;
  createdAt?: string;
  user?: { id: string; email: string; name: string };
  email?: string;
  name?: string;
}

type AssignableRole = Exclude<Role, "OWNER">;
const ASSIGNABLE: AssignableRole[] = ["ADMIN", "EDITOR", "VIEWER"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getMemberEmail(member: Member | null | undefined): string {
  return (member?.user?.email ?? member?.email ?? "").trim();
}

function getMemberName(member: Member | null | undefined): string {
  const displayName = (member?.user?.name ?? member?.name ?? "").trim();
  return displayName || getMemberEmail(member);
}

export default function MembersScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { orgId, canAdmin, me } = useOrg();
  const base = `${orgPath(orgId)}/members`;

  const isTabletOrWide = width >= 640;
  const isWide = width >= 960;

  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AssignableRole>("VIEWER");
  const [roleTarget, setRoleTarget] = useState<Member | null>(null);
  const [search, setSearch] = useState("");

  const membersQueryKey = useMemo(() => qk.feature(orgId, "/members"), [orgId]);

  const members = useOrgQuery<Member[]>(orgId, "/members", {
    select: (raw) => asList<Member>(raw),
  });

  useEffect(() => {
    setAdding(false);
    setRoleTarget(null);
    setSearch("");
    setEmail("");
    setName("");
    setRole("VIEWER");
  }, [orgId]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: membersQueryKey });
  };

  const trimmedEmail = email.trim().toLowerCase();
  const emailValid = EMAIL_REGEX.test(trimmedEmail);

  const add = useMutation({
    mutationFn: () =>
      http<Member>("POST", base, {
        email: trimmedEmail,
        ...(name.trim() ? { name: name.trim() } : {}),
        role,
      }),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Member added") });
      setAdding(false);
      setEmail("");
      setName("");
      setRole("VIEWER");
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ member, next }: { member: Member; next: AssignableRole }) =>
      http<Member>("PATCH", `${base}/${enc(member.id)}/role`, { role: next }),
    onSuccess: (_data, { member, next }) => {
      refresh();
      toast.show({
        message: t("Updated role for {{label}} to {{role}}.", {
          label: getMemberEmail(member) || t("Member"),
          role: next,
        }),
      });
      setRoleTarget(null);
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const remove = useMutation({
    mutationFn: (member: Member) =>
      http<void>("DELETE", `${base}/${enc(member.id)}`),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Member removed") });
    },
    onError: (error) => toast.show({ message: errorMessage(error) }),
  });

  const askRemove = async (member: Member) => {
    const label = getMemberEmail(member) || getMemberName(member);
    const confirmed = await confirm({
      title: t("Remove member"),
      message: label,
      confirmLabel: t("Remove"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(member);
  };

  const allMembers = useMemo(
    () => (Array.isArray(members.data) ? members.data : []),
    [members.data],
  );

  const normalizedSearch = search.trim().toLowerCase();

  const filteredMembers = useMemo(() => {
    if (!normalizedSearch) return allMembers;
    return allMembers.filter((member) => {
      const memberEmail = getMemberEmail(member).toLowerCase();
      const memberName = getMemberName(member).toLowerCase();
      const memberRole = String(member.role ?? "").toLowerCase();
      return (
        memberEmail.includes(normalizedSearch) ||
        memberName.includes(normalizedSearch) ||
        memberRole.includes(normalizedSearch)
      );
    });
  }, [allMembers, normalizedSearch]);

  const openAddSheet = () => {
    add.reset();
    setEmail("");
    setName("");
    setRole("VIEWER");
    setAdding(true);
  };

  const renderMemberCard = (member: Member) => {
    const memberEmail = getMemberEmail(member);
    const memberName = getMemberName(member);
    const isSelf =
      (Boolean(me?.id) && member.userId === me?.id) ||
      (Boolean(me?.email) &&
        memberEmail.toLowerCase() === me?.email?.toLowerCase());
    const editable = canAdmin && member.role !== "OWNER" && !isSelf;

    return (
      <Card>
        <View className="flex-row items-start gap-item">
          <View className="min-w-0 flex-1">
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[16px] leading-[22px] text-foreground"
            >
              {memberName}
            </Text>
            {memberEmail ? (
              <Text
                numberOfLines={1}
                className="font-body text-[14px] leading-[20px] text-muted-foreground"
              >
                {memberEmail}
              </Text>
            ) : null}
          </View>
          <RoleBadge role={member.role} />
        </View>
        {editable ? (
          <View className="flex-row flex-wrap gap-stack">
            <Btn
              small
              variant="secondary"
              label={t("Change role")}
              icon={icons.edit}
              onPress={() => {
                changeRole.reset();
                setRoleTarget(member);
              }}
            />
            <Btn
              small
              variant="ghost"
              label={t("Remove")}
              icon={icons.trash}
              loading={remove.isPending && remove.variables?.id === member.id}
              onPress={() => void askRemove(member)}
            />
          </View>
        ) : null}
      </Card>
    );
  };

  const emptyContent = members.isLoading ? (
    <SkeletonRows />
  ) : members.error ? undefined : allMembers.length > 0 &&
    filteredMembers.length === 0 ? (
    <EmptyState
      icon={icons.people}
      title={t("No matching members")}
      hint={t('No members matched "{{query}}". Try another search term.', {
        query: search.trim(),
      })}
      action={
        <Btn
          variant="secondary"
          label={t("Clear search")}
          onPress={() => setSearch("")}
        />
      }
    />
  ) : (
    <EmptyState
      icon={icons.people}
      title={t("No members")}
      hint={t("Invite teammates to govern models together.")}
    />
  );
  {
    /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
  }
  return (
    <>
      <Screen<Member>
        title={t("Members")}
        description={t(
          "People with access to this organization and their roles.",
        )}
        actions={
          canAdmin
            ? [
                {
                  icon: icons.plus,
                  label: t("Add member"),
                  onPress: openAddSheet,
                },
              ]
            : []
        }
        refreshing={members.isRefetching}
        onRefresh={() => void members.refetch()}
        list={
          isWide
            ? undefined
            : {
                data: filteredMembers,
                keyExtractor: (member) => member.id,
                renderItem: renderMemberCard,
                empty: emptyContent,
              }
        }
      >
        {members.error ? (
          <ErrorBox
            message={errorMessage(members.error)}
            retryLabel={t("Retry")}
            onRetry={() => void members.refetch()}
          />
        ) : null}
        {allMembers.length > 0 ? (
          <Field
            label={t("Search")}
            value={search}
            onChangeText={setSearch}
            placeholder={t("Search by name, email or role")}
            returnKeyType="search"
            autoCorrect={false}
          />
        ) : null}

        {isWide ? (
          filteredMembers.length === 0 ? (
            emptyContent
          ) : (
            <View className="flex-row flex-wrap gap-item">
              {filteredMembers.map((member) => (
                <View
                  key={member.id}
                  className="min-w-[340px] flex-1 basis-[48%]"
                >
                  {renderMemberCard(member)}
                </View>
              ))}
            </View>
          )
        ) : null}
      </Screen>

      <Sheet
        visible={adding}
        title={t("Add member")}
        onClose={() => setAdding(false)}
        footer={
          <View
            className={cn(
              "gap-stack",
              isTabletOrWide && "flex-row justify-end",
            )}
          >
            <Btn
              label={t("Add member")}
              loading={add.isPending}
              disabled={!emailValid}
              onPress={() => add.mutate()}
            />
          </View>
        }
      >
        {add.error ? (
          <Banner tone="error">{errorMessage(add.error)}</Banner>
        ) : null}
        <View
          className={cn(
            "gap-item",
            isTabletOrWide ? "flex-row flex-wrap items-start" : "flex-col",
          )}
        >
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Email")}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                add.reset();
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
            />
          </View>
          <View className={cn(isTabletOrWide && "min-w-[220px] flex-1")}>
            <Field
              label={t("Name")}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          </View>
        </View>
        <Chips
          label={t("Role")}
          options={ASSIGNABLE.map((value) => ({ value, label: value }))}
          value={role}
          onChange={(next) => setRole(next as AssignableRole)}
        />
      </Sheet>

      <Sheet
        visible={Boolean(roleTarget)}
        title={t("Change role")}
        onClose={() => setRoleTarget(null)}
      >
        <Body muted>{getMemberEmail(roleTarget)}</Body>
        {changeRole.error ? (
          <Banner tone="error">{errorMessage(changeRole.error)}</Banner>
        ) : null}
        <View
          className={cn(
            "gap-stack",
            isTabletOrWide ? "flex-row flex-wrap" : "flex-col",
          )}
        >
          {ASSIGNABLE.map((value) => (
            <View key={value} className={cn(isTabletOrWide && "flex-1")}>
              <Btn
                variant={roleTarget?.role === value ? "primary" : "secondary"}
                label={value}
                loading={
                  changeRole.isPending && changeRole.variables?.next === value
                }
                disabled={changeRole.isPending}
                onPress={() =>
                  roleTarget &&
                  changeRole.mutate({ member: roleTarget, next: value })
                }
              />
            </View>
          ))}
        </View>
      </Sheet>
    </>
  );
}
