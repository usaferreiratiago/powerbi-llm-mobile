import type { Config } from "tailwindcss";

import { radius } from "./lib/radius";

const { hairlineWidth } = require("nativewind/theme");

const semantic = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./lib/**/*.{js,jsx,ts,tsx}",
    "./features/**/*.{js,jsx,ts,tsx}",
  ],
  // Must stay "class": with the default "media", NativeWind's web startup colorScheme.set throws → blank screen.
  // Switch schemes with colorScheme.set from nativewind; never change this flag.
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        background: semantic("background"),
        foreground: semantic("foreground"),
        card: {
          DEFAULT: semantic("card"),
          foreground: semantic("card-foreground"),
        },
        primary: {
          DEFAULT: semantic("primary"),
          foreground: semantic("primary-foreground"),
        },
        secondary: {
          DEFAULT: semantic("secondary"),
          foreground: semantic("secondary-foreground"),
        },
        muted: {
          DEFAULT: semantic("muted"),
          foreground: semantic("muted-foreground"),
        },
        destructive: {
          DEFAULT: semantic("destructive"),
          foreground: semantic("destructive-foreground"),
        },
        border: semantic("border"),
        input: semantic("input"),
        accent: semantic("accent"),
        success: {
          DEFAULT: semantic("success"),
          foreground: semantic("success-foreground"),
        },
        sidebar: {
          DEFAULT: semantic("sidebar"),
          foreground: semantic("sidebar-foreground"),
          accent: semantic("sidebar-accent"),
        },
      },
      // Spacing steps (Space and rhythm): gap-item, px-margin, mt-group, pt-pause, …; mirrored as `space` in lib/theme.ts.
      fontFamily: {
        body: ["Inter_400Regular"],
        "body-medium": ["Inter_500Medium"],
        "body-semibold": ["Inter_600SemiBold"],
        display: ["SpaceGrotesk_600SemiBold"],
        "display-bold": ["SpaceGrotesk_700Bold"],
        mono: ["JetBrainsMono_400Regular"],
      },
      spacing: {
        inline: "4px",
        stack: "8px",
        item: "12px",
        inset: "16px",
        margin: "20px",
        group: "32px",
        pause: "48px",
        hero: "96px",
      },
      borderWidth: { hairline: hairlineWidth() },
      height: { hairline: hairlineWidth() },
      borderRadius: {
        control: `${radius.control}px`,
        card: `${radius.card}px`,
        hero: `${radius.hero}px`,
      },
    },
  },
  plugins: [],
} satisfies Config;
