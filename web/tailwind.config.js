/** @type {import('tailwindcss').Config} */
export default {
  content: {
    relative: true,
    files: ["./index.html", "./src/**/*.{ts,tsx}"],
  },
  theme: {
    extend: {
      colors: {
        wine: "rgb(var(--brand-wine, 51 9 8) / <alpha-value>)",
        burgundy: "rgb(var(--brand-primary, 77 12 11) / <alpha-value>)",
        gold: "rgb(var(--brand-secondary, 187 163 116) / <alpha-value>)",
        champagne: "#EFE0BF",
        beige: "#F6EFE2",
        cream: "#FFF9EF",
        porcelain: "#FFFCF6",
        ink: "#281312",
        muted: "#7A6655",
        pine: "#123D35",
        sea: "#2D7D73",
        coral: "#B85B4F",
        line: "rgba(51,9,8,0.12)",
        success: "#2FB464",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 28px rgba(51,9,8,0.08)",
        nav: "0 -8px 22px rgba(51,9,8,0.08)",
        hero: "0 18px 44px rgba(51,9,8,0.18)",
        soft: "0 1px 0 rgba(255,255,255,0.85) inset, 0 16px 34px rgba(51,9,8,0.08)",
      },
    },
  },
  plugins: [],
};
