import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './global.css';
import { AppHeader } from '@/components/AppHeader';
import { AuthGate } from '@/components/AuthGate';
import { TooltipProvider } from '@/components/ui';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Architecture Diagramming Platform',
  description: 'Draw architecture diagrams linked to the asset inventory, with change approval.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      {/* Browser extensions (e.g. Grammarly) add attributes to <body> before React loads. This silences that
          warning for <body>'s own attributes only; mismatches inside the page are still reported. */}
      <body suppressHydrationWarning>
        <TooltipProvider>
          <div className="app-root">
            <AppHeader />
            <AuthGate>{children}</AuthGate>
          </div>
        </TooltipProvider>
      </body>
    </html>
  );
}
