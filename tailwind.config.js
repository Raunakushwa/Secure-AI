/**
 * SecurAI design tokens — "achromatic instrument".
 *
 * The governing rule: **colour is reserved for meaning.** Surfaces, text and
 * structure are neutral; the only chromatic elements on screen are severity,
 * verdict and status. If something is coloured, it is telling you a fact about
 * risk. That is what separates a forensic console from a neon dashboard, and it
 * is why the previous cyan-glow treatment had to go — it spent colour on
 * decoration and then had none left for information.
 *
 * Neutrals carry a faint cool-green bias rather than Tailwind's default
 * blue-slate, so the greys read as chosen rather than inherited.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './App.tsx', './index.tsx', './{components,pages,services}/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        // ---- neutral ground, darkest to lightest
        ground: '#0A0D0C',   // page
        panel: '#111614',    // primary surface
        raised: '#171E1C',   // card on a surface
        inset: '#0D1211',    // wells, code blocks, inputs
        line: '#222B29',     // hairline
        'line-strong': '#2F3B39',

        ink: '#E9EFED',      // primary text
        'ink-2': '#A7B5B2',  // secondary
        'ink-3': '#7A8885',  // muted / captions — 5.2:1 on ground, 5.0:1 on panel (AA)

        // ---- the only chromatic family: risk
        crit: { DEFAULT: '#F2635A', dim: '#8E332D', bg: '#27100E' },
        high: { DEFAULT: '#E09A45', dim: '#8A5B21', bg: '#241A0D' },
        med: { DEFAULT: '#74A8D8', dim: '#3C5F7F', bg: '#111D28' },
        low: { DEFAULT: '#5CBE93', dim: '#2E6B52', bg: '#0E2119' },
        ok: { DEFAULT: '#5CBE93', dim: '#2E6B52', bg: '#0E2119' },
      },
      fontSize: {
        // tightened scale — a dense console needs small, precise steps
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.04em' }],
        xs: ['0.75rem', { lineHeight: '1.125rem' }],
        sm: ['0.8125rem', { lineHeight: '1.25rem' }],
        base: ['0.9375rem', { lineHeight: '1.5rem' }],
        lg: ['1.0625rem', { lineHeight: '1.6rem' }],
        xl: ['1.375rem', { lineHeight: '1.8rem', letterSpacing: '-0.01em' }],
        '2xl': ['1.75rem', { lineHeight: '2.1rem', letterSpacing: '-0.015em' }],
        '3xl': ['2.25rem', { lineHeight: '2.5rem', letterSpacing: '-0.02em' }],
      },
      borderRadius: { sm: '3px', DEFAULT: '5px', md: '6px', lg: '8px', xl: '12px' },
      boxShadow: {
        // No glows. Depth comes from a hairline plus a soft occlusion shadow,
        // the way a physical panel sits on a surface.
        panel: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -16px rgba(0,0,0,0.9)',
        pop: '0 12px 32px -12px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.04)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(4px)' }, '100%': { opacity: '1', transform: 'none' } },
        sweep: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(300%)' } },
        'fade-up-slow': { '0%': { opacity: '0', transform: 'translateY(14px)' }, '100%': { opacity: '1', transform: 'none' } },
        'orbit': { '0%': { 'offset-distance': '0%' }, '100%': { 'offset-distance': '100%' } },
      },
      animation: {
        'fade-up': 'fade-up .28s cubic-bezier(.2,.7,.3,1) both',
        sweep: 'sweep 1.6s cubic-bezier(.4,0,.2,1) infinite',
        'fade-up-slow': 'fade-up-slow 3s cubic-bezier(.16,.84,.22,1) both',
      },
    },
  },
  plugins: [],
};
