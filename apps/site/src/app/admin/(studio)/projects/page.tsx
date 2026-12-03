import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  ItemForm,
  RecordDetails,
  textField,
  check,
  lines,
  orderField,
  unpack,
} from '@/components/admin/ItemForm';
const fields = [
  textField('name', '项目名', true),
  orderField,
  lines('description', '介绍'),
  textField('techStack', '技术栈（以逗号分隔）'),
  textField('repoUrl', '仓库链接'),
  textField('demoUrl', '演示链接'),
  check('featured', '设为精选'),
];
export default async function ProjectsPage() {
  await requireAdmin();
  const rows = await prisma.project.findMany({ orderBy: [{ order: 'asc' }, { id: 'asc' }] });
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>作品项目</h1>
          <p>维护作品介绍、技术栈与访问入口。</p>
        </div>
      </header>
      <RecordDetails title="添加项目">
        <ItemForm kind="projects" fields={fields} />
      </RecordDetails>
      {rows.map((row) => (
        <RecordDetails key={row.id} title={row.name} note={row.featured ? '精选' : ''}>
          <ItemForm
            kind="projects"
            fields={fields}
            item={{ ...row, techStack: unpack(row.techStack, '，') }}
          />
        </RecordDetails>
      ))}
    </>
  );
}
