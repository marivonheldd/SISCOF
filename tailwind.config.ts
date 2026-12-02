import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Cor principal do SISCOF: #F2E86D (tom 300). Tons escuros = texto sobre o amarelo.
        marinho: {
          50: "#fdfbe8",
          100: "#fbf7cc",
          200: "#f7f09f",
          300: "#f2e86d",
          400: "#e6d94a",
          500: "#c4b52c",
          600: "#8f8420",
          700: "#6e6519",
          800: "#4d4713",
          900: "#2f2b0c",
          950: "#1c1a07",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
