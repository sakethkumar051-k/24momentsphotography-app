import type { Metadata } from 'next';
import { Nunito_Sans, Outfit, Newsreader, JetBrains_Mono } from 'next/font/google';
import Providers from '@/components/Providers';
import './globals.css';

const inter = Nunito_Sans({
  subsets: ['latin'],
  variable: '--font-inter',
  adjustFontFallback: false,
});

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  weight: ['400', '500', '600', '700'],
});

const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-newsreader',
  adjustFontFallback: false,
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'Team 24 Moments — Admin',
  description: 'Photography studio administration panel',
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
