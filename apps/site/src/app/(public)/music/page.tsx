import { MusicWorkspace } from '@/components/public/MusicWorkspace';
export const metadata = { title: '云端旋律' };
export default function MusicPage() {
  return <>
    {/* Establish TLS while the visitor chooses a song; no audio bytes are fetched. */}
    <link rel="preconnect" href="https://audio.yunyuesama.cn" />
    <MusicWorkspace />
  </>;
}
