/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#F1F6F3',
          100: '#DCE9E2',
          200: '#B8D3C5',
          500: '#2D6A4F',
          700: '#1B4332',
          800: '#143326',
          900: '#0E241B',
        },
        cream: {
          50: '#FDFAF5',
          100: '#FAF5EC',
          200: '#F2E9DA',
          300: '#E7DAC5',
        },
        ember: {
          50: '#FDF3EA',
          100: '#F9E0C8',
          400: '#E89242',
          500: '#D97724',
          600: '#BD6118',
          700: '#9A4D12',
        },
        ink: {
          900: '#1A241E',
          700: '#37443D',
          500: '#5E6B64',
          400: '#84918A',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"DM Serif Display"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 2px 12px -2px rgba(27, 67, 50, 0.06), 0 1px 4px -1px rgba(27, 67, 50, 0.04)',
        card: '0 10px 30px -12px rgba(27, 67, 50, 0.12)',
        elevated: '0 20px 40px -18px rgba(14, 36, 27, 0.18)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
    },
  },
  plugins: [],
};
