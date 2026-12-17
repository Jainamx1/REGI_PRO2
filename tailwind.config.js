/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans Devanagari"', '"Nirmala UI"', 'sans-serif'],
        devanagari: ['"Noto Sans Devanagari"', '"Nirmala UI"', 'sans-serif'],
      },
      colors: {
        sidebar: {
          DEFAULT: '#0F2A2E',
          hover: '#163B40',
          border: '#1E464C',
        },
        brand: {
          50: '#F0FDFA',
          100: '#CCFBF1',
          600: '#0F766E',
          700: '#115E59',
          800: '#134E4A',
        },
        saffron: {
          DEFAULT: '#F59E0B',
          soft: '#FEF3C7',
          text: '#92400E',
        },
        canvas: '#FAF6EE',
        borderSoft: '#E5E7EB',
        ink: {
          DEFAULT: '#111827',
          secondary: '#4B5563',
        },
        semantic: {
          success: '#15803D',
          warning: '#B45309',
          danger: '#B91C1C',
          info: '#1D4ED8',
        },
      },
      borderRadius: {
        card: '10px',
      },
    },
  },
  plugins: [],
};
