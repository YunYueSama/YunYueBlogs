'use server';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/** Read known direct references only when a media detail is opened; never infer deletion safety. */
export async function mediaReferences(url: string) {
  await requireAdmin();
  if (!(await prisma.media.findFirst({ where: { url }, select: { id: true } }))) throw new Error('素材已变化，请刷新。');
  const [posts, journals, photos, albums, tracks, friends, shelf, settings] = await Promise.all([
    prisma.post.findMany({where:{OR:[{coverImage:url},{content:{contains:url}}]},select:{id:true,title:true},take:50}),
    prisma.journalEntry.findMany({where:{OR:[{images:{contains:url}},{content:{contains:url}}]},select:{id:true,title:true,type:true},take:50}),
    prisma.photo.findMany({where:{imageUrl:url},select:{id:true,title:true,albumId:true},take:50}),
    prisma.album.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.track.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.friendLink.findMany({where:{avatar:url},select:{id:true,name:true},take:50}),
    prisma.bangumiItem.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.siteSetting.findUnique({where:{id:'default'},select:{desktopHeroImg:true,mobileHeroImg:true,aboutContent:true}}),
  ]);
  return [
    ...posts.map(row=>({key:'post:'+row.id,label:'文章 · '+row.title,href:'/admin/posts/'+row.id})),
    ...journals.map(row=>({key:'journal:'+row.id,label:'手记 · '+(row.title||'短动态'),href:'/admin/journal'})),
    ...photos.map(row=>({key:'photo:'+row.id,label:'相册照片 · '+row.title,href:'/admin/photowall?album='+row.albumId})),
    ...albums.map(row=>({key:'album:'+row.id,label:'相册封面 · '+row.title,href:'/admin/photowall?album='+row.id})),
    ...tracks.map(row=>({key:'track:'+row.id,label:'歌曲封面 · '+row.title,href:'/admin/music?track='+row.id})),
    ...friends.map(row=>({key:'friend:'+row.id,label:'友链头像 · '+row.name,href:'/admin/friends'})),
    ...shelf.map(row=>({key:'shelf:'+row.id,label:'书架封面 · '+row.title,href:'/admin/bangumi'})),
    ...(settings && [settings.desktopHeroImg,settings.mobileHeroImg].includes(url)?[{key:'hero',label:'站点首图',href:'/admin/settings?tab=appearance'}]:[]),
    ...(settings?.aboutContent.includes(url)?[{key:'about',label:'关于正文',href:'/admin/settings?tab=author'}]:[]),
  ];
}
