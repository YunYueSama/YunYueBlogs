import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ItemForm, textField, check, lines, unpack, type ItemField } from '@/components/admin/ItemForm';
const fields: ItemField[] = [
  {
    key: 'type',
    label: '类型',
    type: 'select',
    default: 'moment',
    options: [
      ['moment', '短动态'],
      ['essay', '长随笔'],
    ],
  },
  textField('slug', '地址标识', true),
  textField('title', '标题（长随笔必填）'),
  textField('mood', '心情'),
  lines('content', '正文', true),
  lines('excerpt', '摘要'),
  lines('images', '图片链接（每行一张）'),
  check('published', '公开到生活页'),
];
import { QuickJournal } from '@/components/admin/QuickJournal';
import { Drawer, Visibility } from '@/components/admin/WorkControls';
export default async function JournalPage() {
  await requireAdmin();
  const rows = await prisma.journalEntry.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>生活手记</h1>
          <p>写下一个瞬间，或把故事展开成随笔。</p>
        </div>
      </header>
      <QuickJournal />
      <div className="studio-timeline">
        {rows.map((row) => (
          <article key={row.id} className="studio-panel">
            <small>
              {row.createdAt.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })} ·{' '}
              {row.type === 'essay' ? '长随笔' : '短动态'}
            </small>
            {row.title && <h2>{row.title}</h2>}
            <p className="line-clamp">{row.content}</p>
            <div className="studio-links">
              {unpack(row.images, '\n')
                .split('\n')
                .filter(Boolean)
                .map((img, i) => (
                  <img key={i} src={img} alt="" width="64" height="64" loading="lazy" />
                ))}
            </div>
            <div className="studio-actions">
              <Visibility kind="journal" id={row.id} value={row.published} label="公开" />
              <Drawer title="编辑手记" label="编辑">
                <ItemForm
                  kind="journal"
                  fields={fields}
                  item={{ ...row, images: unpack(row.images, '\n') }}
                />
              </Drawer>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
