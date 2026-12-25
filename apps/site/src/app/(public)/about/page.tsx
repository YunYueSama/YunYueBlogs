import { imageProps } from '@/lib/image-variants';
import { prisma } from '@/lib/prisma';
import { Markdown } from '@/components/content/Markdown';
import { usableImage } from '@/components/content/data';
import { Github, Mail } from 'lucide-react';
import '@/styles/legacy-reading.css';
export const metadata = { title: '关于' };
export default async function Page() {
  const [site, author] = await Promise.all([
    prisma.siteSetting.findUnique({where:{id:'default'},select:{siteName:true,aboutContent:true,githubUrl:true,contactEmail:true}}),
    prisma.user.findFirst({orderBy:{id:'asc'},select:{nickname:true,avatar:true,bio:true}}),
  ]);
  const name=author?.nickname || site?.siteName || '云月';
  const avatar=usableImage(author?.avatar)?author!.avatar:'/images/yunyue-avatar.webp';
  return <div className="content-wrap about-page legacy-about">
    <header className="author-masthead">
      <div className="author-portrait">
        <img {...imageProps(avatar,480,'(max-width:767px) 280px, 420px')} width={480} height={480} alt={name+'头像'} />
        <span>文字背后的人</span>
      </div>
      <div className="author-introduction">
        <span className="author-label">来自 {name} 的一封信</span>
        <h1>关于我与这里<span>很高兴，<br/>在这里遇见你。</span></h1>
        <p>我是 {name}。<br/>{author?.bio || '写代码，也在收集故事、音乐和日常里的小小奇迹。'}</p>
        <div className="author-links">
          {site?.githubUrl && <a href={site.githubUrl} target="_blank" rel="noreferrer"><Github size={17} aria-hidden="true"/>GitHub</a>}
          {site?.contactEmail && <a href={'mailto:'+site.contactEmail}><Mail size={17} aria-hidden="true"/>写一封信</a>}
        </div>
      </div>
    </header>
    <div className="author-letter">
      <aside><span>关于我</span>
        <img className="letter-photo" src="/manor/sunroom-55b24e1c.webp" width={640} height={361} alt="阳光透过洋馆的玻璃窗" loading="lazy" /><p>保持好奇，<br/>保持动手，<br/>也保持自己的节奏。</p></aside>
      <article>{site?.aboutContent && <Markdown source={site.aboutContent}/>}</article>
    </div>
  </div>;
}
