import type { ReactNode } from 'react';

export const metadata = { title: 'Caramel' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
