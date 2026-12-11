import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SadSong Studio — Instagram Reels Sad Song Video Editor',
  description:
    'Upload Reels, mute original audio, pick Telugu/Tamil/Hindi sad songs with an Instagram-style waveform editor, and export in full quality.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090f] text-zinc-100 antialiased selection:bg-pink-500/30">
        {children}
      </body>
    </html>
  );
}
