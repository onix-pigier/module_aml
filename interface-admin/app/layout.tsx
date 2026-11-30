import '@fontsource-variable/hanken-grotesk';
import '@fontsource/raleway/600.css';
import '@fontsource/raleway/700.css';
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Module AML — Administration des accumulateurs',
  description: 'Consultation des cumuls et réinitialisation tracée des accumulateurs (service conformité).',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
