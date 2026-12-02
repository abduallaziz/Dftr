/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        rp: { navy: "#0C447C", dark: "#0B3157", teal: "#14B8A6", bg: "#F6F8FB", text: "#1E293B", sub: "#64748B", line: "#E2E8F0", inc: "#15803D", incbg: "#F0FDF4", exp: "#B91C1C", expbg: "#FEF2F2", net: "#2563EB", netbg: "#EFF6FF", cashnet: "#047857", free: "#E0F2FE" },
        navy: { 900: "#0f2137", 800: "#173250", 700: "#24476e", 600: "#3a5f87" },
        brand: { 50: "#eaf6f7", 100: "#cfeaed", 500: "#0e8a96", 600: "#0b7480", 700: "#095e68" },
        ink: "#0f2137",
      },
      fontFamily: {
        sans: ["Noto Sans", "Noto Sans Arabic", "Noto Sans Bengali", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
