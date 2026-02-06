/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Primary gradient colors from the design
        'gradient-start': '#27152cff', // Light purple/pink
        'gradient-end': '#040016ff',   // Deep purple
        'accent-purple': '#000000ff',
        'accent-teal': '#000000ff',
        'success': '#22c55e',
        'danger': '#ff6b6b',
        
        // Background and surface colors
        'bg-main': '#0A0022',
        'bg-900': '#0b0d10',
        'bg-800': '#0f1115', 
        'bg-700': '#14161a',
        'muted': '#9aa4b2',
        
        // Glass and overlay effects
        'glass': 'rgba(255,255,255,0.02)',
        'glass-border': 'rgba(255,255,255,0.03)',
      },
   
      borderRadius: {
        'lg': '14px',
        'md': '10px', 
        'sm': '8px',
        'xl': '20px',
        '2xl': '28px',
      },
      boxShadow: {
        'card': '0 10px 30px rgba(2,6,23,0.6)',
        'glass': '0 8px 32px 0 rgba(31, 38, 135, 0.37)',
        'golden': '0 8px 25px rgba(255, 215, 0, 0.3)',
      },
      backdropBlur: {
        'glass': '20px',
        'strong': '40px',
      },
      fontFamily: {
        'sans': ['Space Grotesk', 'Inter', 'ui-sans-serif', 'system-ui'],
        'mono': ['Roboto Mono', 'ui-monospace', 'SFMono-Regular'],
      },
      spacing: {
        '18': '4.5rem',
        '88': '22rem',
      },
    },
  },
  plugins: [],
}

