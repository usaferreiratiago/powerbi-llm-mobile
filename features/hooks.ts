// Small hooks shared by the feature screens.
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { qk } from "@/lib/api";
import { http, orgPath } from "@/lib/http";

/** GET an organization-scoped resource, cached under the organization's query key. */
export function useOrgQuery<T>(
  orgId: string,
  path: string,
  options: { enabled?: boolean; select?: (raw: unknown) => T } = {},
) {
  return useQuery({
    queryKey: qk.feature(orgId, path),
    queryFn: async () => {
      const raw = await http<unknown>("GET", `${orgPath(orgId)}${path}`);
      return options.select ? options.select(raw) : (raw as T);
    },
    enabled: !!orgId && (options.enabled ?? true),
  });
}

/** String-valued form state with a setter per field. */
export function useForm<T extends Record<string, string>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const set = useCallback(
    <K extends keyof T>(key: K) =>
      (value: string) =>
        setValues((current) => ({ ...current, [key]: value })),
    [],
  );
  return { values, set, setValues, reset: () => setValues(initial) };
}

export const trimmedOrUndefined = (value: string): string | undefined =>
  value.trim() || undefined;
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
