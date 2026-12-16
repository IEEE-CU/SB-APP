/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "var(--color-primary, #00629B)",
          active: "var(--color-primary-active, #004f7d)",
          soft: "var(--color-primary-soft, rgba(0, 98, 155, 0.08))",
        },
        secondary: "var(--color-secondary, #4a4d52)",
        "on-primary": "#ffffff",
        canvas: {
          DEFAULT: "var(--color-canvas, #ffffff)",
          soft: "var(--color-canvas-soft, #f7f8f9)",
        },
        surface: {
          DEFAULT: "var(--color-surface, #ffffff)",
          hover: "var(--color-surface-hover, #f1f2f4)",
        },
        ink: {
          DEFAULT: "var(--color-ink, #1e2022)",
          secondary: "var(--color-ink-secondary, #4a4d52)",
          muted: "var(--color-ink-muted, #6e737b)",
          faint: "var(--color-ink-faint, #9ca1aa)",
        },
        hairline: "var(--color-hairline, #e4e6e9)",
        accent: {
          sky: "#62aef0",
          purple: {
            DEFAULT: "#d6b6f6",
            deep: "#391c57",
          },
          pink: "#ff64c8",
          orange: {
            DEFAULT: "#dd5b00",
            deep: "#793400",
          },
          teal: "#2a9d99",
          green: "#1aae39",
          brown: "#523410",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "system-ui",
          "Segoe UI",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      borderRadius: {
        xs: "4px",
        sm: "6px",
        md: "8px",
        lg: "8px",
        xl: "12px",
        full: "9999px",
      },
      spacing: {
        xxs: "4px",
        xs: "8px",
        sm: "12px",
        md: "16px",
        lg: "24px",
        xl: "28px",
        xxl: "32px",
      },
      fontSize: {
        "display-1": [
          "40px",
          { lineHeight: "1.1", fontWeight: "700", letterSpacing: "-0.75px" },
        ],
        "display-2": [
          "32px",
          { lineHeight: "1.15", fontWeight: "700", letterSpacing: "-0.5px" },
        ],
        "heading-1": [
          "24px",
          { lineHeight: "1.25", fontWeight: "600", letterSpacing: "-0.25px" },
        ],
        "heading-2": [
          "20px",
          { lineHeight: "1.35", fontWeight: "600", letterSpacing: "-0.15px" },
        ],
        "heading-3": [
          "16px",
          { lineHeight: "1.4", fontWeight: "600", letterSpacing: "0" },
        ],
        title: [
          "20px",
          { lineHeight: "1.4", fontWeight: "600", letterSpacing: "-0.15px" },
        ],
        section: [
          "14px",
          { lineHeight: "1.4", fontWeight: "600", letterSpacing: "0" },
        ],
        "body-md": [
          "14px",
          { lineHeight: "1.5", fontWeight: "400", letterSpacing: "0" },
        ],
        "body-sm": [
          "13px",
          { lineHeight: "1.4", fontWeight: "400", letterSpacing: "0" },
        ],
        button: [
          "13px",
          { lineHeight: "1.4", fontWeight: "500", letterSpacing: "0" },
        ],
        caption: [
          "12px",
          { lineHeight: "1.35", fontWeight: "400", letterSpacing: "0" },
        ],
        eyebrow: [
          "12px",
          { lineHeight: "1.35", fontWeight: "500", letterSpacing: "0" },
        ],
      },
      boxShadow: {
        popover:
          "0 4px 16px -2px rgba(0, 0, 0, 0.08), 0 2px 6px -1px rgba(0, 0, 0, 0.04)",
        modal:
          "0 16px 40px -8px rgba(0, 0, 0, 0.16), 0 4px 12px -2px rgba(0, 0, 0, 0.06)",
        "soft-1": "0 1px 3px 0 rgba(0, 0, 0, 0.06)",
        elevated: "0 12px 32px -6px rgba(0, 0, 0, 0.12)",
      },
    },
  },
  plugins: [],
};
