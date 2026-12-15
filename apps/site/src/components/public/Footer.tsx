import { Rss } from 'lucide-react';

export function Footer({ siteName, icp }: { siteName: string; icp?: string | null }) {
  const moe = /^萌ICP备(\d+)号$/.exec(icp || '');
  const recordUrl = moe ? 'https://icp.gov.moe/?keyword=' + moe[1] : 'https://beian.miit.gov.cn/';
  return (
    <footer className="shell-footer">
      <span>
        © {new Date().getFullYear()} {siteName}
      </span>
      <nav aria-label="页脚导航">
        <a href="/admin/login" target="_blank" rel="noopener noreferrer">
          站长登录
        </a>
        <a href="/rss.xml">
          <Rss size={15} />
          RSS
        </a>
        {icp && (
          <a href={recordUrl} target="_blank" rel="noreferrer">
            {icp}
          </a>
        )}
      </nav>
    </footer>
  );
}
