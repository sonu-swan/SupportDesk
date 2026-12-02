import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f1f1ff",
          100: "#e4e5ff",
          200: "#cdcffe",
          300: "#a9acfc",
          400: "#8083f8",
          500: "#5b5ef4",
          600: "#4743e8",
          700: "#3b35cc",
          800: "#322fa4",
          900: "#2d2b81",
        },
        ink: { DEFAULT: "#0f172a", soft: "#475569", mute: "#94a3b8" },
        canvas: "#f5f6fb",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,.06)",
        pop: "0 8px 24px rgba(15,23,42,.12)",
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", '"Segoe UI"', "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
