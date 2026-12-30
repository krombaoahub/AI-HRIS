import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

const iconClass = 'absolute inset-0 h-4 w-4 transition-all duration-500';

/**
 * Looks like a switch but is a plain button: its text changes with the theme, and the name of a
 * real switch must stay the same.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      aria-label={dark ? 'Dark mode, switch to light mode' : 'Light mode, switch to dark mode'}
      onClick={toggleTheme}
      className={cn(
        'inline-flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
    >
      {/* Both icons stay mounted so that one can turn away while the other turns in. */}
      <span aria-hidden="true" className="relative h-4 w-4 shrink-0">
        <Sun
          aria-hidden="true"
          className={cn(iconClass, dark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100')}
        />
        <Moon
          aria-hidden="true"
          className={cn(iconClass, dark ? 'rotate-0 scale-100' : '-rotate-90 scale-0 opacity-0')}
        />
      </span>
      <span className="min-w-[4.75rem] text-left">{dark ? 'Dark mode' : 'Light mode'}</span>
      <span
        aria-hidden="true"
        className={cn(
          'ml-auto inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors duration-300',
          dark ? 'bg-primary' : 'bg-input',
        )}
      >
        <span
          className={cn(
            'h-4 w-4 rounded-full bg-background shadow-sm transition-transform duration-300',
            dark && 'translate-x-4',
          )}
        />
      </span>
    </button>
  );
}
