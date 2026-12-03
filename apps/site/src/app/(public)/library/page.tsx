import { Library } from '@/components/content/Library';
import { PageTitle } from '@/components/content/Common';
export const metadata = { title: '阅读收藏', robots: { index: false } };
export default function Page() {
  return (
    <div className="content-wrap collection-page">
      <PageTitle description="收藏仅保存在当前浏览器。">阅读收藏</PageTitle>
      <Library />
    </div>
  );
}
