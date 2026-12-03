import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: 'var(--cs-navy)',
          hover: 'var(--cs-navy-hover)',
          muted: 'var(--cs-navy-muted)',
        },
        action: {
          DEFAULT: 'var(--cs-action)',
          hover: 'var(--cs-action-hover)',
          soft: 'var(--cs-action-soft)',
        },
        canvas: 'var(--cs-canvas)',
        surface: 'var(--cs-surface)',
        subtle: 'var(--cs-subtle)',
        ink: 'var(--cs-ink)',
        muted: 'var(--cs-muted)',
        border: 'var(--cs-border)',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      fontSize: {
        body: ['14px', { lineHeight: '1.5' }],
        heading: ['22px', { lineHeight: '1.28', letterSpacing: '-0.015em' }],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(20, 37, 56, 0.05)',
        popover: '0 8px 24px -4px rgba(20, 37, 56, 0.12)',
      },
    },
  },
  plugins: [],
} satisfies Config;
