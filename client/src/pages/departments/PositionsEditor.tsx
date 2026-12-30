import { X } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** An input that adds to a list of positions, and the list with a button to remove each. */
export function PositionsEditor({
  positions,
  draft,
  error,
  disabled,
  onDraftChange,
  onAdd,
  onRemove,
}: {
  positions: string[];
  draft: string;
  error?: string;
  disabled: boolean;
  onDraftChange: (draft: string) => void;
  onAdd: () => void;
  onRemove: (position: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  function add() {
    if (disabled) return;
    onAdd();
    input.current?.focus();
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    // Enter adds the position instead of submitting the form.
    event.preventDefault();
    add();
  }

  return (
    <div className="grid gap-2">
      <Field label="Positions" error={error}>
        {(props) => (
          <div className="flex flex-wrap gap-2">
            <Input
              {...props}
              ref={input}
              className="flex-1 basis-40"
              autoComplete="off"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={handleKey}
            />
            <Button variant="outline" disabled={disabled} onClick={add}>
              Add position
            </Button>
          </div>
        )}
      </Field>
      {positions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No positions yet.</p>
      ) : (
        <ul aria-label="Added positions" className="divide-y rounded-md border bg-card">
          {positions.map((position) => (
            <li key={position} className="flex items-center justify-between gap-2 py-1.5 pl-3 pr-2">
              <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{position}</span>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                aria-label={`Remove ${position}`}
                disabled={disabled}
                onClick={() => {
                  onRemove(position);
                  input.current?.focus();
                }}
              >
                <X aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
