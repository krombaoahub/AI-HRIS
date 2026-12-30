import { Briefcase } from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Card, CardContent } from '@/components/ui/card';

/** Centred card for the screens without a sidebar. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <main className="w-full max-w-sm space-y-4">
        <p className="flex items-center justify-center gap-2 text-xl font-bold">
          <Briefcase aria-hidden="true" className="h-6 w-6" />
          HRIS
        </p>
        <Card>
          <CardContent className="space-y-4 pt-4 sm:pt-5">{children}</CardContent>
        </Card>
        <div className="flex justify-center">
          <ThemeToggle />
        </div>
      </main>
    </div>
  );
}
