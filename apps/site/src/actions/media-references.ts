'use server';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';

export async function mediaReferences(url: string) {
  await requireAdmin();
  if (!(await prisma.media.findUnique({ where: { url }, select: { id: true } }))) throw new Error('素材已变化，请刷新。');
  return references(prisma, url);
}

async function references(prisma: Prisma.TransactionClient, url: string) {
  const [posts, journals, photos, albums, tracks, friends, shelf, settings, avatar] = await Promise.all([
    prisma.post.findMany({where:{OR:[{coverImage:url},{content:{contains:url}}]},select:{id:true,title:true},take:50}),
    prisma.journalEntry.findMany({where:{OR:[{images:{contains:url}},{content:{contains:url}}]},select:{id:true,title:true,type:true},take:50}),
    prisma.photo.findMany({where:{imageUrl:url},select:{id:true,title:true,albumId:true},take:50}),
    prisma.album.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.track.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.friendLink.findMany({where:{avatar:url},select:{id:true,name:true},take:50}),
    prisma.bangumiItem.findMany({where:{coverUrl:url},select:{id:true,title:true},take:50}),
    prisma.siteSetting.findUnique({where:{id:'default'},select:{desktopHeroImg:true,mobileHeroImg:true,aboutContent:true}}),
    prisma.user.findFirst({where:{avatar:url},select:{id:true}}),
  ]);
  return [
    ...posts.map(row=>({key:'post:'+row.id,label:'文章 · '+row.title,href:'/admin/posts/'+row.id})),
    ...journals.map(row=>({key:'journal:'+row.id,label:'手记 · '+(row.title||'短动态'),href:'/admin/journal'})),
    ...photos.map(row=>({key:'photo:'+row.id,label:'相册照片 · '+row.title,href:'/admin/photowall?album='+row.albumId})),
    ...albums.map(row=>({key:'album:'+row.id,label:'相册封面 · '+row.title,href:'/admin/photowall?album='+row.id})),
    ...tracks.map(row=>({key:'track:'+row.id,label:'歌曲封面 · '+row.title,href:'/admin/music?track='+row.id})),
    ...friends.map(row=>({key:'friend:'+row.id,label:'友链头像 · '+row.name,href:'/admin/settings?tab=friends'})),
    ...(avatar ? [{key:'author',label:'站长头像',href:'/admin/settings?tab=author'}] : []),
    ...shelf.map(row=>({key:'shelf:'+row.id,label:'书架封面 · '+row.title,href:'/admin/bangumi'})),
    ...(settings && [settings.desktopHeroImg,settings.mobileHeroImg].includes(url)?[{key:'hero',label:'站点首图',href:'/admin/settings?tab=appearance'}]:[]),
    ...(settings?.aboutContent.includes(url)?[{key:'about',label:'关于正文',href:'/admin/settings?tab=author'}]:[]),
  ];
}

export async function setMediaDeleted(id: string, deleted: boolean) {
  await requireAdmin();
  const result = await prisma.$transaction(async tx => {
    const item = await tx.media.findUnique({where:{id},select:{url:true,deletedAt:true}});
    if (!item) return {ok:false, message:'找不到这张素材，请刷新列表。'};
    // A reference can be added while the confirmation is open. Recheck on save.
    // External links and unsaved drafts cannot be enumerated, so keep the files.
    if (deleted && (await references(tx,item.url)).length)
      return {ok:false, message:'素材被引用，请先到对应内容更换图片。'};
    if (Boolean(item.deletedAt) !== deleted)
      await tx.media.update({where:{id},data:{deletedAt:deleted ? new Date() : null}});
    return {ok:true, message:deleted ? '已移入回收站，可随时恢复。' : '已恢复到素材库。'};
  }, {isolationLevel:'Serializable'});
  if (result.ok) revalidatePath('/admin/media');
  return result;
}
