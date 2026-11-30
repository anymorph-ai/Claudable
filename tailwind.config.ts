import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Claudable coral, anchored on the logo color #DE7356 (brand-500)
        brand: {
          50: '#fdf5f2',
          100: '#fbe9e2',
          200: '#f6d0c2',
          300: '#efb09a',
          400: '#e78f72',
          500: '#de7356',
          600: '#c95940',
          700: '#a84530',
          800: '#87382a',
          900: '#6e3025',
        },
        // Warm neutral grays that sit naturally next to the coral brand color
        gray: {
          50: '#fafaf9',
          100: '#f4f4f2',
          200: '#e8e7e4',
          300: '#d6d4d0',
          400: '#a5a29d',
          500: '#78756f',
          600: '#5a5752',
          700: '#45423e',
          800: '#2a2825',
          900: '#1c1b19',
          950: '#0f0e0d',
        },
      },
      boxShadow: {
        composer: '0 1px 2px rgba(28, 27, 25, 0.04), 0 12px 32px -12px rgba(28, 27, 25, 0.14)',
        popover: '0 1px 2px rgba(28, 27, 25, 0.06), 0 12px 28px -8px rgba(28, 27, 25, 0.18)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
      },
      animation: {
        // Loading placeholders stay invisible for short waits and fade in only when loading takes longer
        'delayed-fade-in': 'fade-in 200ms ease-out 800ms both',
      },
    },
  },
  plugins: [],
}
export default config
