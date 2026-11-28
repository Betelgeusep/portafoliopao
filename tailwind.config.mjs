/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    extend: {
      colors: {
        space: {
          950: "#02040a",
          900: "#070c1c",
          800: "#0d1530",
        },
        nova: {
          DEFAULT: "#3ab0ff",
          soft: "#9bd7ff",
        },
        ink: {
          DEFAULT: "#e8eefa",
          muted: "#9db0d3",
          dim: "#6a7ca3",
        },
        pulsar: "#00cf8a",
        flare: "#ff6b6b",
        ember: "#ffb347",
      },
      fontFamily: {
        sans: ["Inter Variable", "-apple-system", "system-ui", "sans-serif"],
        mono: [
          "JetBrains Mono Variable",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      keyframes: {
        scaleAnim: {
          '0%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.1)' },
          '100%': { transform: 'scale(1)' },
        },
        'heart-pulse': {
          '0%': { transform: 'scale(1)' },
          '25%': { transform: 'scale(1.1)' },
          '50%': { transform: 'scale(1)' },
          '75%': { transform: 'scale(1.06)' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        scale: 'scaleAnim 300ms ease-in-out',
        'heart-pulse': 'heart-pulse 0.6s ease-in-out',
      },
    },
  },
  plugins: [],
};
