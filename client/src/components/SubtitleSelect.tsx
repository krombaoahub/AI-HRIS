import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import type { ControlProps } from './Field';

export interface SubtitleOption {
  value: string;
  label: string;
  subtitle?: string;
}

const TYPING_PAUSE_MS = 500;
/** The tallest list, `max-h-60`, with its margin. */
const LIST_SPACE_PX = 248;

/** A dialog cuts off what sticks out of it, so the list opens to the side with more room. */
function opensUpward(button: HTMLElement | null): boolean {
  if (!button) return false;
  const { top, bottom } = button.getBoundingClientRect();
  const dialog = button.closest('[role="dialog"]')?.getBoundingClientRect();
  const above = top - Math.max(dialog?.top ?? 0, 0);
  const below = Math.min(dialog?.bottom ?? window.innerHeight, window.innerHeight) - bottom;
  return below < LIST_SPACE_PX && above > below;
}

/**
 * A select whose options have a second line, which a native one cannot show.
 * Focus stays on the button; `aria-activedescendant` names the highlighted option.
 */
export function SubtitleSelect({
  options,
  value,
  onChange,
  disabled = false,
  ...props
}: ControlProps & {
  options: SubtitleOption[];
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [expanded, setOpen] = useState(false);
  const open = expanded && !disabled;
  const [upward, setUpward] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const list = useRef<HTMLUListElement>(null);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const listId = `${props.id}-list`;
  const optionId = (index: number) => `${props.id}-option-${index}`;

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  function show(index = selected) {
    if (!open) setUpward(opensUpward(button.current));
    setActive(index);
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    setOpen(false);
  }

  /** Moves to the next option that starts with the letters typed in quick succession. */
  function typeAhead(key: string) {
    const now = Date.now();
    const { text, at } = typed.current;
    const search = (now - at < TYPING_PAUSE_MS ? text : '') + key.toLowerCase();
    typed.current = { text: search, at: now };
    const from = (open ? active : selected) + (search.length === 1 ? 1 : 0);
    const order = options.map((_, step) => (from + step) % options.length);
    const match = order.find((index) => options[index].label.toLowerCase().startsWith(search));
    show(match ?? (open ? active : selected));
  }

  function handleKey(event: KeyboardEvent) {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || (event.altKey && !key.startsWith('Arrow'))) return;
    if (key === 'Tab') {
      if (open) choose(active);
      return;
    }
    const last = options.length - 1;
    const targets: Partial<Record<string, number>> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    const target = targets[key];
    if (key === 'Enter' || key === ' ') {
      if (open) choose(active);
      else show();
    } else if (target !== undefined) {
      // Opening with an arrow key starts at the selected option.
      show(!open && key.startsWith('Arrow') ? selected : target);
    } else if (key === 'Escape' && open) {
      setOpen(false);
    } else if (key.length === 1) {
      typeAhead(key);
    } else {
      return;
    }
    event.preventDefault();
  }

  return (
    <div className="relative">
      <button
        {...props}
        ref={button}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={handleKey}
        // Firefox clicks a button when Space is released.
        onKeyUp={(event) => event.key === ' ' && event.preventDefault()}
        onBlur={() => setOpen(false)}
        className="flex h-9 w-full items-center rounded-md border border-input bg-card py-1 pl-3 pr-9 text-left text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive md:text-sm"
      >
        <span className="truncate">{options[selected]?.label}</span>
      </button>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-muted-foreground"
      />
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-labelledby={props.id}
          // Keeps focus on the button, so that its blur does not close the list first.
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'absolute inset-x-0 z-10 max-h-60 overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-lg',
            upward ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === selected}
              onClick={() => choose(index)}
              onMouseMove={() => index !== active && setActive(index)}
              className={cn(
                'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5',
                index === active && 'bg-accent text-accent-foreground',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{option.label}</span>{' '}
                {option.subtitle && (
                  <span className="block text-xs text-muted-foreground">{option.subtitle}</span>
                )}
              </span>
              {index === selected && (
                <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
