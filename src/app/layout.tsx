import type { Metadata, Viewport } from 'next';
import { PwaRegistrar } from '@/components/pwa/PwaRegistrar';
import { getDictionary } from '@/i18n';
import './globals.css';

const dict = getDictionary('fr');

export const metadata: Metadata = {
  title: dict.brand.signature,
  description: dict.hero.subtitle,
  manifest: '/manifest.webmanifest',
  applicationName: dict.brand.name,
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: dict.brand.name,
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#0b0e14',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#d9b26f]/30 selection:text-[#14181f]">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
