import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva('w-full rounded-lg border px-4 py-3 text-sm [overflow-wrap:anywhere]', {
  variants: {
    variant: {
      default: 'bg-card text-foreground',
      destructive: 'border-destructive bg-destructive-subtle text-destructive-strong',
    },
  },
  defaultVariants: { variant: 'default' },
});

export const Alert = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
));
Alert.displayName = 'Alert';
