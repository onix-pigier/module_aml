import '@fontsource-variable/hanken-grotesk';
import '@fontsource/raleway/600.css';
import '@fontsource/raleway/700.css';
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Module AML — Exploitation',
  description: 'Outil d’exploitation du module AML : cumuls et réinitialisation tracée, alertes, transactions signalées, liste noire.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
