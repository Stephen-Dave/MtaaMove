import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { 950: "#0a1428", 900: "#0f1d38", 800: "#172a4d", 700: "#22396a" },
        brand: { 50: "#ecf7fb", 100: "#d2eef6", 500: "#0e8fb5", 600: "#0b7597", 700: "#0a5d79" },
        teal: { 500: "#14a39a", 600: "#0f8780" },
        ok: "#16a34a", warn: "#d97706", crit: "#dc2626", off: "#6b7280",
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
} satisfies Config;
