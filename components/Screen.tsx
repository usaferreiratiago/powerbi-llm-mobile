import {
    SafeAreaView,
    type SafeAreaViewProps,
} from "react-native-safe-area-context";

import { cn } from "@/lib/utils";

interface ScreenProps extends SafeAreaViewProps {
  className?: string;
}

export function Screen({ className, ...props }: ScreenProps) {
  return (
    <SafeAreaView
      className={cn("flex-1 bg-background px-5 py-6", className)}
      {...props}
    />
  );
}
