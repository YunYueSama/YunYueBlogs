import Script from 'next/script';
import { MusicWorkspace } from '@/components/public/MusicWorkspace';

export const metadata = { title: '云端旋律' };
const relay = 'https://audio.yunyuesama.cn';

export default function MusicPage() {
  const usesRelay = process.env.MUSIC_STREAM_ORIGIN === relay;
  return <>
    {usesRelay && <>
      <link rel="preconnect" href={relay} />
      <Script id="warm-music-relay" strategy="afterInteractive">{`
        if (document.visibilityState === 'visible' && navigator.onLine && !navigator.connection?.saveData) {
          // Match the native audio request's connection pool. HEAD transfers no media or body.
          fetch('${relay}/health', {
            method: 'HEAD', mode: 'no-cors', credentials: 'include', referrerPolicy: 'no-referrer'
          }).catch(() => {});
        }
      `}</Script>
    </>}
    <MusicWorkspace />
  </>;
}
