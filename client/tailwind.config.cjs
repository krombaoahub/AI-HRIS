const token = (name) => `hsl(var(--${name}))`;
const status = (name) => ({
  DEFAULT: token(name),
  subtle: token(`${name}-subtle`),
  strong: token(`${name}-strong`),
});
const pair = (name) => ({ DEFAULT: token(name), foreground: token(`${name}-foreground`) });

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: token('border'),
        input: token('input'),
        ring: token('ring'),
        background: token('background'),
        foreground: token('foreground'),
        primary: { ...pair('primary'), hover: token('primary-hover') },
        secondary: pair('secondary'),
        success: status('success'),
        warning: status('warning'),
        destructive: { ...pair('destructive'), ...status('destructive') },
        muted: pair('muted'),
        accent: pair('accent'),
        popover: pair('popover'),
        card: pair('card'),
      },
      ringOffsetColor: { DEFAULT: token('background') },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
