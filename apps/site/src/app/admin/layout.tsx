import '@/styles/admin.css';
import '@/styles/studio.css';
export const metadata = { title: '创作间 · 云月', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
