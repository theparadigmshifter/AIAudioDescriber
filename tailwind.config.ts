import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ['"Open Sans"', "system-ui", "sans-serif"],
        display: ["Ubuntu", '"Open Sans"', "system-ui", "sans-serif"],
      },
      colors: {
        // Theme matched to CaptionLabs (Dec 2026). The exact brand colours are
        // for decoration; text and buttons use the deeper shades, which pass
        // WCAG AA contrast (4.5:1) on white.
        brand: {
          orange: "#e45325",
          "orange-strong": "#c4441b", // 5.0:1 on white
          blue: "#0099cc",
          "blue-strong": "#007aa6", // 4.8:1 on white
          yellow: "#ffb414",
          green: "#8dc640",
          cyan: "#23bde0",
          header: "#eeeeee",
          tint: "#f2f8f9",
          ink: "#333333",
          night: "#0e2a33", // deep blue-black for the home page tour
        },
        // Every "blue" in the app becomes the brand blue; 600 and darker pass AA as text.
        blue: {
          50: "#e6f5fa",
          100: "#cceaf5",
          200: "#99d6eb",
          300: "#66c2e0",
          400: "#33add6",
          500: "#0099cc",
          600: "#007aa6",
          700: "#006f96",
          800: "#005f80",
          900: "#004a63",
        },
        // "purple" (used for audio-description lines) becomes the brand green;
        // 600 and darker pass AA as text on white and on the light tints.
        purple: {
          50: "#f3f9ea",
          100: "#e6f3d5",
          200: "#cde7ab",
          300: "#b3db82",
          400: "#9fd05f",
          500: "#8dc640",
          600: "#4a7619",
          700: "#43691a",
          800: "#375616",
          900: "#2c4511",
        },
        background: "var(--background)",
        foreground: "var(--foreground)",
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        chart: {
          "1": "var(--chart-1)",
          "2": "var(--chart-2)",
          "3": "var(--chart-3)",
          "4": "var(--chart-4)",
          "5": "var(--chart-5)",
        },
        sidebar: {
          DEFAULT: "var(--sidebar-background)",
          foreground: "var(--sidebar-foreground)",
          primary: "var(--sidebar-primary)",
          "primary-foreground": "var(--sidebar-primary-foreground)",
          accent: "var(--sidebar-accent)",
          "accent-foreground": "var(--sidebar-accent-foreground)",
          border: "var(--sidebar-border)",
          ring: "var(--sidebar-ring)",
        },
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
