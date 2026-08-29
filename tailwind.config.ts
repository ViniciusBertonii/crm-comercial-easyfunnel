import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: {
          DEFAULT: '#0f766e',
          hover: '#0c5f58',
          press: '#0a4f49',
          soft: '#edf5f3',
        },
        teal: {
          50: '#edf5f3',
          100: '#d6e8e4',
          200: '#a9cfc9',
          500: '#12867c',
          600: '#0f766e',
          700: '#0c5f58',
          800: '#0a4f49',
        },
        gray: {
          0: '#ffffff',
          25: '#fafbfa',
          50: '#f6f7f6',
          100: '#edefee',
          200: '#dce1e0',
          300: '#c3cac8',
          400: '#98a1a0',
          500: '#6e7877',
          600: '#5b6568',
          700: '#3c4446',
          800: '#242a2c',
          900: '#14181a',
          950: '#0e1113',
        },
        success: { 50: '#e9f5ee', 600: '#157f4c', 700: '#11623b' },
        danger: { 50: '#fdecea', 600: '#b42318', 700: '#8f1c13' },
        warning: { 50: '#fdf3e3', 600: '#b45309', 700: '#8f4107' },
      },
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '9px',
        xl: '10px',
        pill: '999px',
      },
    },
  },
  plugins: [],
}

export default config
