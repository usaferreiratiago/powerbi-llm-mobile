/**
 * Android and web: the same API as index.ios.ts with nothing behind it. `publishOS` resolves at once,
 * `isOSAvailable` is false, and no action ever arrives, so in-app controls stay the only way in.
 */
import { rememberPublished } from "./os.shared";
import type { OSConfig } from "./os.types";

export { isPublishedRoute, onOSAction, useOSAction } from "./os.shared";
export type {
    OSActionHandler,
    OSConfig,
    OSControl,
    OSInvocation,
    OSQuickAction,
    OSSource
} from "./os.types";

export const isOSAvailable: boolean = false;

export function publishOS(config: OSConfig): Promise<void> {
  rememberPublished(config);
  return Promise.resolve();
}

export function useSystemInvocations(_open: (route: string) => void) {}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
