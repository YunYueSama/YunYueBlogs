import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ItemForm, textField, check, lines, orderField, unpack } from '@/components/admin/ItemForm';
const fields = [
  textField('name', '项目名', true),
  orderField,
  lines('description', '介绍'),
  textField('techStack', '技术栈（以逗号分隔）'),
  textField('repoUrl', '仓库链接'),
  textField('demoUrl', '演示链接'),
  check('featured', '设为精选'),
];
import { Drawer, Ordered, Visibility } from '@/components/admin/WorkControls';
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
      <Drawer title="添加项目">
        <ItemForm kind="projects" fields={fields} />
      </Drawer>
      <div className="studio-cards">
        {rows.map((row) => (
          <Ordered key={row.id} kind="projects" id={row.id}>
            <h2>{row.name}</h2>
            <p>{row.description}</p>
            <div className="tech-tags">
              {unpack(row.techStack, '，')
                .split('，')
                .filter(Boolean)
                .map((t) => (
                  <span key={t}>{t}</span>
                ))}
            </div>
            <div className="studio-links">
              {row.repoUrl && <a href={row.repoUrl}>GitHub ↗</a>}
              {row.demoUrl && <a href={row.demoUrl}>演示 ↗</a>}
            </div>
            <div className="studio-actions">
              <Visibility kind="projects" id={row.id} value={row.featured} label="首页精选" />
              <Drawer title={row.name} label="编辑">
                <ItemForm
                  kind="projects"
                  fields={fields}
                  item={{ ...row, techStack: unpack(row.techStack, '，') }}
                />
              </Drawer>
            </div>
          </Ordered>
        ))}
      </div>
    </>
  );
}
