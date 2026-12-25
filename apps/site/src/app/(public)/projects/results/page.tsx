import Form from 'next/form';
import { ArrowUpRight, ExternalLink, FolderGit2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { Empty, PageTitle } from '@/components/content/Common';
import { externalUrl, jsonList, param, type Query } from '@/components/content/data';
import Link from '@/components/SiteLink';
import { ThemeSelect } from '@/components/ThemeSelect';
export const metadata = { title: '项目' };
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const filters = await searchParams,
    q = param(filters.q).trim().toLowerCase(),
    tag = param(filters.tag);
  const all = await prisma.project.findMany({
    orderBy: [{ featured: 'desc' }, { order: 'asc' }, { id: 'asc' }],
  });
  const projects = all.map((p) => ({ ...p, tags: jsonList<string>(p.techStack) }));
  const tags = [...new Set(projects.flatMap((p) => p.tags))];
  const filtered = projects.filter(
    (p) =>
      (!tag || p.tags.includes(tag)) &&
      [p.name, p.description, ...p.tags].join(' ').toLowerCase().includes(q),
  );
  return (
    <div className="content-wrap collection-page">
      <PageTitle description="从一行代码开始，把好奇心做成可以使用的东西。">项目</PageTitle>
      <Form action="/projects" prefetch={false} className="collection-filters">
        <label>
          <span>查找项目</span>
          <input type="search" name="q" defaultValue={q} placeholder="项目或技术栈" />
        </label>
        <label>
          <span>技术栈</span>
          <ThemeSelect label="技术栈" name="tag" defaultValue={tag}
            options={[['', '全部技术栈'], ...tags.map((t) => [t, t] as const)]} />
        </label>
        <button className="accent-button">筛选</button>
        <Link className="quiet-button" href="/projects">
          重置
        </Link>
      </Form>
      <div className="project-catalog">
        {filtered.map((p, index) => (
          <article key={p.id} className={p.featured && index === 0 ? 'project-lead' : undefined}>
            {p.featured && index === 0 && <small>精选项目</small>}
            <FolderGit2 size={28} />
            <h2>{p.name}</h2>
            <p>{p.description}</p>
            <div className="content-tags">
              {p.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
            <div className="project-links">
              {externalUrl(p.repoUrl) && (
                <a href={externalUrl(p.repoUrl)!} target="_blank" rel="noreferrer">
                  项目仓库 <ArrowUpRight size={16} />
                </a>
              )}
              {externalUrl(p.demoUrl) && (
                <a href={externalUrl(p.demoUrl)!} target="_blank" rel="noreferrer">
                  打开演示 <ExternalLink size={15} />
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
      {!filtered.length && <Empty>没有匹配的项目。</Empty>}
    </div>
  );
}
