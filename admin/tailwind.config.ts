import type { Config } from 'tailwindcss';

const config: Config = {
  future: { hoverOnlyWhenSupported: true },
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#1A1A2E',
          light: '#16213E',
          card: '#0F3460',
          accent: '#1a1a3e',
        },
        gold: {
          DEFAULT: '#C9A84C',
          hover: '#D4AF37',
          light: '#E2C976',
          dim: '#8B7433',
          soft: 'rgba(201,168,76,0.10)',
        },
        // Muted, premium palette per design (more restrained than vivid Tailwind defaults)
        success: '#3E9D7C',
        warning: '#D89D5C',
        error: '#C95A4F',
        info: '#7AA8E8',
        purple: '#9C7BC4',
        // Surface tokens
        ink: '#0A0A0B',
        surface: '#121214',
        surfaceHi: '#17171B',
        hair: 'rgba(255,255,255,0.06)',
        hairStrong: 'rgba(255,255,255,0.12)',
        textDim: '#8A8A95',
        textMute: '#55555F',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Nunito Sans', 'system-ui', 'sans-serif'],
        display: ['var(--font-outfit)', 'Outfit', 'system-ui', 'sans-serif'],
        serif: ['var(--font-newsreader)', 'Newsreader', 'serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'slide-in-up': 'slideInUp 0.3s ease-out',
        'pulse-gold': 'pulseGold 2s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(100%)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        slideInUp: {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        pulseGold: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(201, 168, 76, 0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(201, 168, 76, 0)' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
};

export default config;
