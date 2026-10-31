import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import Providers from '@/components/Providers';
import './globals.css';

// Bundle fonts so production builds never depend on Google font responses.
const inter = localFont({ src: './fonts/nunito-sans.woff2', variable: '--font-inter', weight: '200 1000', display: 'swap', adjustFontFallback: false });
const outfit = localFont({ src: './fonts/outfit.woff2', variable: '--font-outfit', weight: '100 900', display: 'swap', adjustFontFallback: false });
const newsreader = localFont({
  src: [
    { path: './fonts/newsreader.woff2', weight: '200 800', style: 'normal' },
    { path: './fonts/newsreader-italic.woff2', weight: '200 800', style: 'italic' },
  ],
  variable: '--font-newsreader', display: 'swap', adjustFontFallback: false,
});
const jetbrainsMono = localFont({ src: './fonts/jetbrains-mono.woff2', variable: '--font-mono', weight: '100 800', display: 'swap', adjustFontFallback: false });

export const metadata: Metadata = {
  title: 'Team 24 Moments — Admin',
  description: 'Photography studio administration panel',
  icons: {
    icon: [{ url: '/brand-logo.png', type: 'image/png' }],
    apple: [{ url: '/brand-logo.png', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#0A0A0B',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${outfit.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans min-h-screen bg-[#0A0A0B]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
