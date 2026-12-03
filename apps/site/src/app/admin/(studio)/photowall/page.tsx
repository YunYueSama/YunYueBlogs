import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  ItemForm,
  RecordDetails,
  textField,
  check,
  lines,
  orderField,
  type ItemField,
} from '@/components/admin/ItemForm';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
const albumFields = [
  textField('title', '相册名', true),
  textField('slug', '地址标识', true),
  textField('coverUrl', '封面地址'),
  lines('description', '相册简介'),
  orderField,
  check('featured', '首页精选相册'),
];
export default async function PhotoMediaManager() {
  await requireAdmin();
  const albums = await prisma.album.findMany({
    include: { photos: { orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const photoFields: ItemField[] = [
    {
      key: 'albumId',
      label: '所属相册',
      type: 'select',
      required: true,
      options: albums.map((a) => [a.id, a.title]),
    },
    textField('title', '照片标题'),
    textField('imageUrl', '照片地址', true),
    lines('caption', '说明'),
    orderField,
  ];
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>相册管理</h1>
          <p>按主题整理照片，设置相册和照片的展示顺序。</p>
        </div>
      </header>
      <RecordDetails title="新建相册">
        <ItemForm kind="albums" fields={albumFields} />
      </RecordDetails>
      {albums.map((album) => (
        <RecordDetails key={album.id} title={album.title} note={album.photos.length + ' 张照片'}>
          <h2>相册设置</h2>
          <ItemForm kind="albums" fields={albumFields} item={album} />
          <h2>添加照片</h2>
          <MediaUploader albumId={album.id} limitMb={mediaUploadLimitMb()} />
          <RecordDetails title="引用已有图片">
            <ItemForm kind="photos" fields={photoFields} item={{ albumId: album.id }} />
          </RecordDetails>
          {album.photos.map((photo) => (
            <RecordDetails
              key={photo.id}
              title={photo.title || '未命名照片'}
              note={'排序 ' + photo.order}
            >
              <img className="studio-photo" src={photo.imageUrl} alt={photo.title} loading="lazy" />
              <ItemForm kind="photos" fields={photoFields} item={photo} />
            </RecordDetails>
          ))}
        </RecordDetails>
      ))}
    </>
  );
}
