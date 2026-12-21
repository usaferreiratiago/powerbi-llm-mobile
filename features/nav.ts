// The workspace's sections, in the same order as the web app's sidebar.
import type { Href } from "expo-router";

import { icons, type IconSpec } from "./ui";

export interface NavItem {
  href: Href;
  /** Path segment used to mark the current section. */
  segment: string;
  label: string;
  icon: IconSpec;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/(org)/ai", segment: "ai", label: "AI", icon: icons.sparkles },
  {
    href: "/(org)/appregistration",
    segment: "appregistration",
    label: "App Registration",
    icon: icons.key,
  },
  { href: "/(org)/chat", segment: "chat", label: "Chat", icon: icons.chat },
  {
    href: "/(org)/company",
    segment: "company",
    label: "Company",
    icon: icons.building,
  },
  {
    href: "/(org)/pbir",
    segment: "pbir",
    label: "Converter PBIR",
    icon: icons.swap,
  },
  {
    href: "/(org)/dashboard",
    segment: "dashboard",
    label: "Dashboard",
    icon: icons.dashboard,
  },
  {
    href: "/(org)/fabric",
    segment: "fabric",
    label: "Fabric",
    icon: icons.cloud,
  },
  {
    href: "/(org)/glossary",
    segment: "glossary",
    label: "Glossary",
    icon: icons.book,
  },
  {
    href: "/(org)/goldenquestions",
    segment: "goldenquestions",
    label: "Golden Questions",
    icon: icons.star,
  },
  {
    href: "/(org)/measures",
    segment: "measures",
    label: "Measures",
    icon: icons.sigma,
  },
  {
    href: "/(org)/measuresimprovedai",
    segment: "measuresimprovedai",
    label: "Measures Improved",
    icon: icons.wand,
  },
  {
    href: "/(org)/members",
    segment: "members",
    label: "Members",
    icon: icons.people,
  },
  { href: "/(org)/okta", segment: "okta", label: "Okta", icon: icons.lock },
  {
    href: "/(org)/overview",
    segment: "overview",
    label: "Overview",
    icon: icons.home,
  },
  {
    href: "/(org)/report",
    segment: "report",
    label: "Report",
    icon: icons.chart,
  },
  {
    href: "/(org)/reportviewer",
    segment: "reportviewer",
    label: "Report Viewer",
    icon: icons.eye,
  },
  {
    href: "/(org)/models",
    segment: "models",
    label: "Semantic models",
    icon: icons.database,
  },
  { href: "/(org)/tmdl", segment: "tmdl", label: "TMDL", icon: icons.compare },
  {
    href: "/(org)/tmdlcompare",
    segment: "tmdlcompare",
    label: "TMDL Compare",
    icon: icons.compare,
  },
  { href: "/(org)/user", segment: "user", label: "User", icon: icons.person },
  { href: "/(org)/vpn", segment: "vpn", label: "VPN", icon: icons.network },
  {
    href: "/(org)/audit",
    segment: "audit",
    label: "Audit log",
    icon: icons.history,
    adminOnly: true,
  },
];
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
