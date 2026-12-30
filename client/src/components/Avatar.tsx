import type { Employee } from '@app/shared';
import { useState } from 'react';
import { avatarUrl } from '@/api/employees';
import { cn } from '@/lib/utils';

const SIZES = {
  sm: { pixels: 32, className: 'h-8 w-8 text-xs' },
  md: { pixels: 40, className: 'h-10 w-10 text-sm' },
  lg: { pixels: 96, className: 'h-24 w-24 text-2xl' },
  xl: { pixels: 160, className: 'h-40 w-40 text-5xl' },
};

interface AvatarProps {
  person: Pick<Employee, 'id' | 'name' | 'avatarVersion'>;
  size?: keyof typeof SIZES;
  className?: string;
}

/** The first character of the first and of the last word. */
function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const chosen = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  // Array.from keeps surrogate pairs whole.
  return chosen.map((word) => Array.from(word)[0].toUpperCase()).join('');
}

/** Decorative: always place it beside the name, and never inside a button or link. */
export function Avatar({ person, size = 'sm', className }: AvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url =
    person.avatarVersion === null ? null : avatarUrl(person.id, person.avatarVersion);
  const { pixels, className: sizeClassName } = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted font-semibold text-foreground',
        sizeClassName,
        className,
      )}
    >
      {url !== null && url !== failedUrl ? (
        <img
          key={url}
          src={url}
          alt=""
          width={pixels}
          height={pixels}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        initials(person.name)
      )}
    </span>
  );
}
