/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        kh: {
          bg: '#0b1519',
          card: '#112128',
          border: '#213840',
          accent: '#4ead8a',
          accentDark: '#3d9474',
          gold: '#eab308',
          danger: '#ef4444'
        }
      },
      fontFamily: {
        sans: ['Cairo', 'Tahoma', 'Arial', 'sans-serif'],
        latin: ['Inter', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
