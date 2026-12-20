// Members: who belongs to the organization and which role each person holds.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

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

export default function MembersScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { orgId, canAdmin, me } = useOrg();
  const base = `${orgPath(orgId)}/members`;

  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<AssignableRole>("VIEWER");
  const [roleTarget, setRoleTarget] = useState<Member | null>(null);

  const members = useOrgQuery<Member[]>(orgId, "/members", {
    select: (raw) => asList<Member>(raw),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: qk.feature(orgId, "/members"),
    });

  const add = useMutation({
    mutationFn: () =>
      http<Member>("POST", base, {
        email: email.trim(),
        ...(name.trim() ? { name: name.trim() } : {}),
        role,
      }),
    onSuccess: () => {
      refresh();
      toast.show({ message: t("Member added") });
      setAdding(false);
      setEmail("");
      setName("");
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ member, next }: { member: Member; next: AssignableRole }) =>
      http<Member>("PATCH", `${base}/${enc(member.id)}/role`, { role: next }),
    onSuccess: (_data, { member, next }) => {
      refresh();
      toast.show({
        message: t("Updated role for {{label}} to {{role}}.", {
          label: member.user?.email ?? member.email ?? t("Member"),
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
    const confirmed = await confirm({
      title: t("Remove member"),
      message: member.user?.email ?? member.email,
      confirmLabel: t("Remove"),
      cancelLabel: t("Cancel"),
      destructive: true,
    });
    if (confirmed) remove.mutate(member);
  };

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
                  onPress: () => setAdding(true),
                },
              ]
            : []
        }
        refreshing={members.isRefetching}
        onRefresh={() => void members.refetch()}
        list={{
          data: members.data ?? [],
          keyExtractor: (member) => member.id,
          renderItem: (member) => {
            const memberEmail = member.user?.email ?? member.email ?? "";
            const isSelf =
              member.userId === me?.id || memberEmail === me?.email;
            const editable = canAdmin && member.role !== "OWNER" && !isSelf;
            return (
              <Card>
                <View className="flex-row items-start gap-item">
                  <View className="flex-1">
                    <Text className="font-body-semibold text-[16px] leading-[22px] text-foreground">
                      {member.user?.name ?? member.name ?? memberEmail}
                    </Text>
                    <Body muted>{memberEmail}</Body>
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
                      onPress={() => setRoleTarget(member)}
                    />
                    <Btn
                      small
                      variant="ghost"
                      label={t("Remove")}
                      icon={icons.trash}
                      onPress={() => void askRemove(member)}
                    />
                  </View>
                ) : null}
              </Card>
            );
          },
          empty: members.isLoading ? (
            <SkeletonRows />
          ) : members.error ? undefined : (
            <EmptyState
              icon={icons.people}
              title={t("No members")}
              hint={t("Invite teammates to govern models together.")}
            />
          ),
        }}
      >
        {members.error ? (
          <ErrorBox
            message={errorMessage(members.error)}
            retryLabel={t("Retry")}
            onRetry={() => void members.refetch()}
          />
        ) : null}
      </Screen>

      <Sheet
        visible={adding}
        title={t("Add member")}
        onClose={() => setAdding(false)}
        footer={
          <Btn
            label={t("Add member")}
            loading={add.isPending}
            disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
            onPress={() => add.mutate()}
          />
        }
      >
        {add.error ? (
          <Banner tone="error">{errorMessage(add.error)}</Banner>
        ) : null}
        <Field
          label={t("Email")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          autoCorrect={false}
        />
        <Field
          label={t("Name")}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <Chips
          label={t("Role")}
          options={ASSIGNABLE.map((value) => ({ value, label: value }))}
          value={role}
          onChange={setRole}
        />
      </Sheet>

      <Sheet
        visible={!!roleTarget}
        title={t("Change role")}
        onClose={() => setRoleTarget(null)}
      >
        <Body muted>{roleTarget?.user?.email ?? roleTarget?.email ?? ""}</Body>
        {ASSIGNABLE.map((value) => (
          <Btn
            key={value}
            variant={roleTarget?.role === value ? "primary" : "secondary"}
            label={value}
            loading={
              changeRole.isPending && changeRole.variables?.next === value
            }
            onPress={() =>
              roleTarget &&
              changeRole.mutate({ member: roleTarget, next: value })
            }
          />
        ))}
      </Sheet>
    </>
  );
}
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
