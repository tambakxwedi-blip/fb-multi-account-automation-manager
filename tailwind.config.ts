import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#eef4ff", 100: "#d9e6ff", 500: "#1877f2", 600: "#1464cc", 700: "#0f4fa3" },
      },
    },
  },
  plugins: [],
} satisfies Config;
