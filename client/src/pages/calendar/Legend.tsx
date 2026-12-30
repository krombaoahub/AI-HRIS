import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { KIND_STYLES } from './itemMeta';

const SAMPLES = [
  ['holiday', 'Holiday'],
  ['announcement', 'Announcement'],
  ['leave', 'Leave'],
  ['absence', 'On leave'],
] as const;

const sampleClass = 'flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium';

export function Legend() {
  return (
    <section aria-label="Legend">
      <ul className="flex flex-wrap gap-2">
        {SAMPLES.map(([kind, label]) => {
          const { icon: Icon, className } = KIND_STYLES[kind];
          return (
            <li key={kind} className={cn(sampleClass, className)}>
              <Icon aria-hidden="true" className="h-3 w-3" />
              {label}
            </li>
          );
        })}
        <li className={cn(sampleClass, KIND_STYLES.leave.className, 'border-2 border-dashed')}>
          <Clock aria-hidden="true" className="h-3 w-3" />
          Pending
        </li>
      </ul>
    </section>
  );
}
