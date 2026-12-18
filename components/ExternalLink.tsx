import { Link, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import type { ComponentProps } from "react";
import { Platform } from "react-native";

type ExternalLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
};

export function ExternalLink({ href, onPress, ...props }: ExternalLinkProps) {
  return (
    <Link
      {...props}
      href={href as Href}
      target="_blank"
      onPress={(event) => {
        onPress?.(event);

        if (Platform.OS !== "web" && !event.defaultPrevented) {
          event.preventDefault();
          void WebBrowser.openBrowserAsync(href);
        }
      }}
    />
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */