// The signed-in person, their active organization and the role they hold in it.
import { useQuery } from "@tanstack/react-query";

import { api, qk } from "./api";
import { can, type Role } from "./roles";
import { useSession } from "./session";

export function useMe() {
  const { token } = useSession();
  return useQuery({
    queryKey: qk.me,
    queryFn: api.me,
    enabled: !!token,
    staleTime: 60_000,
  });
}

export function useOrg() {
  const { orgId } = useSession();
  const me = useMe();
  const membership = me.data?.memberships.find(
    (entry) => entry.organization.id === orgId,
  );
  const role: Role | undefined = membership?.role;
  return {
    orgId: orgId ?? "",
    me: me.data,
    meQuery: me,
    organization: membership?.organization,
    role,
    canEdit: can(role, "EDITOR"),
    canAdmin: can(role, "ADMIN"),
    isOwner: can(role, "OWNER"),
  };
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
