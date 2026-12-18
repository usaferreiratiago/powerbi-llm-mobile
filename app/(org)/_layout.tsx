import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

export default function AppTabs() {
  const { t } = useTranslation();

  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: "#9A7400",
        tabBarInactiveTintColor: "#858994",
        tabBarStyle: {
          height: 82,
          paddingTop: 9,
          paddingBottom: 20,
          borderTopColor: "#ECECE8",
          backgroundColor: "#FFFFFF",
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "700",
        },
        tabBarIcon: ({ color, size, focused }) => {
          const icons: Record<
            string,
            [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]
          > = {
            index: ["home", "home-outline"],
            models: ["cube", "cube-outline"],
            assistant: ["sparkles", "sparkles-outline"],
            glossary: ["book", "book-outline"],
            more: ["menu", "menu-outline"],
          };

          const pair = icons[route.name] ?? ["ellipse", "ellipse-outline"];

          return (
            <Ionicons
              name={focused ? pair[0] : pair[1]}
              size={size}
              color={typeof color === "string" ? color : "#858994"}
            />
          );
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: t("home") }} />
      <Tabs.Screen name="models" options={{ title: t("models") }} />
      <Tabs.Screen name="assistant" options={{ title: t("assistant") }} />
      <Tabs.Screen name="glossary" options={{ title: t("glossary") }} />
      <Tabs.Screen name="more" options={{ title: t("more") }} />
      <Tabs.Screen name="improvements" options={{ href: null }} />
    </Tabs>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */