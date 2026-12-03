import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  ItemForm,
  RecordDetails,
  textField,
  check,
  lines,
  unpack,
  type ItemField,
} from '@/components/admin/ItemForm';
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
      <RecordDetails title="添加手记">
        <ItemForm kind="journal" fields={fields} />
      </RecordDetails>
      {rows.map((row) => (
        <RecordDetails
          key={row.id}
          title={row.title || row.content.slice(0, 45)}
          note={`${row.type === 'essay' ? '长随笔' : '短动态'} · ${row.published ? '已公开' : '草稿'}`}
        >
          <ItemForm kind="journal" fields={fields} item={{ ...row, images: unpack(row.images, '\n') }} />
        </RecordDetails>
      ))}
    </>
  );
}
