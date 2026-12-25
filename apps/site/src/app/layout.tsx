import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getPublicSettings } from '@/lib/site-settings';
import './globals.css';

export const revalidate = 1800;
export async function generateMetadata(): Promise<Metadata> {
  const site = await getPublicSettings();
  const name = site?.siteName || 'YunYueSama の 神隐之地';
  return {
    title: { default: name, template: `%s · ${name}` },
    description: site?.subtitle,
    icons: { icon: '/brand/favicon.png' },
  };
}

// Runs before paint. Existing readers keep their saved character on the very first visit after migration.
const themeColors: Record<string, string> = { aoko: '#F5F8F6', alice: '#171522', soujuurou: '#F3EEE3' };
const restoreTheme = `try{
  const s=localStorage, root=document.documentElement;
  if(s.getItem('yunyue:motion')==='off') root.dataset.still='';
  if(s.getItem('yunyue:glass')==='on') root.dataset.glass='';
  let t=s.getItem('yunyue-theme')||s.getItem('yunyue-character-theme-v1');
  const m={blue:'aoko',garden:'alice',mountain:'soujuurou',souju:'soujuurou'},colors=${JSON.stringify(themeColors)};
  t=m[t]||t||m[s.getItem('mahoyo-bookmark-v1')]||(s.getItem('theme')==='dark'?'alice':'');
  if(Object.hasOwn(colors,t)){root.dataset.theme=t;document.querySelector('meta[name="theme-color"]').content=colors[t]}
}catch{}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const site = await getPublicSettings();
  return (
    <html lang="zh-CN" data-theme={site?.defaultTheme || 'aoko'} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content={themeColors[site?.defaultTheme || 'aoko']} />
        <script dangerouslySetInnerHTML={{ __html: restoreTheme }} />
        {/* Install before Next's history listener, which otherwise unmounts a dirty editor before it can cancel. */}
        <script dangerouslySetInnerHTML={{ __html: "if(!window.navigation)window.addEventListener('popstate',e=>window.__studioTraverseGuard?.(e),true)" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
