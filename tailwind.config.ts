import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"]
      },
      colors: {
        primary: {
          50: "#eefeff",
          100: "#caf5ff",
          200: "#93e5ff",
          300: "#54cdff",
          400: "#24b6ff",
          500: "#059df0",
          600: "#007bc8",
          700: "#0063a0",
          800: "#064f7d",
          900: "#094165",
          950: "#052a44"
        }
      }
    }
  },
  plugins: []
};

export default config;
