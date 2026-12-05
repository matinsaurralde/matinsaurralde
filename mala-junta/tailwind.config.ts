import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0B0B0D",
        coal: "#16161A",
        smoke: "#26262C",
        bone: "#F4EFE6",
        tribunal: "#FF3B30",
        dilema: "#FFD60A",
        quiz: "#FF5FA2",
        prontuario: "#A66BFF",
        misiones: "#2BFF88",
      },
      fontFamily: {
        display: ["var(--font-display)", "Impact", "Arial Narrow", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      keyframes: {
        pop: { "0%": { transform: "scale(.6)", opacity: "0" }, "70%": { transform: "scale(1.08)" }, "100%": { transform: "scale(1)", opacity: "1" } },
        rise: { "0%": { transform: "translateY(24px)", opacity: "0" }, "100%": { transform: "translateY(0)", opacity: "1" } },
        shake: { "0%,100%": { transform: "rotate(0)" }, "25%": { transform: "rotate(-3deg)" }, "75%": { transform: "rotate(3deg)" } },
        stamp: { "0%": { transform: "scale(3) rotate(-12deg)", opacity: "0" }, "100%": { transform: "scale(1) rotate(-8deg)", opacity: "1" } },
        grow: { "0%": { transform: "scaleX(0)" }, "100%": { transform: "scaleX(1)" } },
      },
      animation: {
        pop: "pop .45s cubic-bezier(.2,.9,.3,1.3) both",
        rise: "rise .4s ease-out both",
        shake: "shake .25s ease-in-out 3",
        stamp: "stamp .35s cubic-bezier(.2,.9,.3,1.2) both",
        grow: "grow .9s cubic-bezier(.2,.8,.2,1) both",
      },
    },
  },
  plugins: [],
} satisfies Config;
