/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nestly: {
          primary: '#244C3A',
          primaryHover: '#1D3E2F',
          secondary: '#A8BFA8',
          bg: '#F8F8F4',
          surface: '#FFFFFF',
          accent: '#F2D58A',
          text: '#242824',
          muted: '#616961',
          border: '#E4E6DF',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 3px rgba(36, 40, 36, 0.05), 0 6px 20px rgba(36, 40, 36, 0.04)',
        card: '0 1px 2px rgba(36, 40, 36, 0.04), 0 4px 12px rgba(36, 40, 36, 0.03)',
      },
    },
  },
  plugins: [],
};
