import type { ReactNode } from 'react';
import { getPublicSettings } from '@/lib/site-settings';
import { Header } from '@/components/public/Header';
import { Footer } from '@/components/public/Footer';
import { FloatingDock } from '@/components/public/FloatingDock';
import { PlayerProvider } from '@/components/public/PlayerProvider';
import { getPublicTracks } from '@/components/public/music-server';
import { isQuality } from '@/components/public/music-types';
import '@/styles/shell.css';
import '@/styles/companions.css';
import '@/styles/robin.css';
import '@/styles/character-light.css';
import { Atmosphere } from '@/components/public/Atmosphere';
import { CharacterQuote } from '@/components/public/Quotes';

function dailyQuote(raw: string) {
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return '';
    const quotes = values
      .map((q) => (typeof q === 'string' ? q : q?.text))
      .filter((q): q is string => typeof q === 'string' && !!q.trim());
    return quotes[Math.floor((Date.now() + 8 * 3_600_000) / 86_400_000) % quotes.length] || '';
  } catch {
    return '';
  }
}
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const [tracks, settings] = await Promise.all([getPublicTracks(), getPublicSettings()]);
  return (
    <PlayerProvider
      tracks={tracks}
      defaultQuality={isQuality(settings?.musicQuality) ? settings.musicQuality : 'high'}
    >
      <Atmosphere />
      <a className="shell-skip" href="#public-content">
        跳到正文
      </a>
      <Header quote={dailyQuote(settings?.quotesJson || '[]')} />
      <div id="public-content" tabIndex={-1}>
        {children}
      </div>
      <CharacterQuote/>
      <Footer siteName={settings?.siteName || 'YunYueSama'} icp={settings?.icpBeian} />
      <FloatingDock />
    </PlayerProvider>
  );
}
