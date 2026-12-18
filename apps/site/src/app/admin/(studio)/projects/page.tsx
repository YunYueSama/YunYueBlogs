import { StudioBar } from '@/components/admin/AdminShell';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { unpack } from '@/components/admin/content-options';
import { Ordered, Visibility, OrderScope } from '@/components/admin/WorkControls';
import { CollectionEditor } from '@/components/admin/CollectionEditor';
export default async function ProjectsPage() {
  await requireAdmin();
  const rows = await prisma.project.findMany({ orderBy: [{ order: 'asc' }, { id: 'asc' }] });
  return (
    <>
      <StudioBar>
        <CollectionEditor kind="projects" title="添加项目" label="添加项目" />
      </StudioBar>
      <h1 className="desk-title">
        作品项目<small>{rows.length} 个</small>
      </h1>

      <OrderScope entries={rows.map(({ id, order }) => ({ id, order }))}>
        <div className="studio-cards project-manager">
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
                <CollectionEditor kind="projects" initial={row} title={row.name} />
              </div>
            </Ordered>
          ))}
        </div>
      </OrderScope>
    </>
  );
}
