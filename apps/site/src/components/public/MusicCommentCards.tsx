'use client';

import { useState } from 'react';
import { Heart } from 'lucide-react';
import { commentParts } from './comment-emotes';

export type ListenerComment = {
  id: string;
  name: string;
  avatar: string;
  date: string;
  text: string;
  likes: number;
};

function CommentEmote({ part }: { part: ReturnType<typeof commentParts>[number] }) {
  const [failed, setFailed] = useState(false);
  if (part.image && !failed)
    return (
      <img
        className="comment-emote"
        src={part.image}
        alt={part.text}
        title={part.text}
        width="24"
        height="24"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  return part.emoji ? (
    <span className="comment-unicode-emote" role="img" aria-label={part.text} title={part.text}>
      {part.emoji}
    </span>
  ) : (
    <>{part.text}</>
  );
}
function CommentCard({
  comment,
  source,
  featured,
}: {
  comment: ListenerComment;
  source: 'netease' | 'kugou';
  featured: boolean;
}) {
  const [failedAvatar, setFailedAvatar] = useState('');
  return (
    <article className={'listening-comment' + (featured ? ' featured' : '')}>
      <div className="comment-author">
        {comment.avatar && failedAvatar !== comment.avatar ? (
          <img
            src={comment.avatar}
            alt=""
            width="32"
            height="32"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedAvatar(comment.avatar)}
          />
        ) : (
          <span className="comment-avatar" aria-hidden="true">
            {comment.name.slice(0, 1)}
          </span>
        )}
        <strong>{comment.name}</strong>
        {comment.date && <time dateTime={comment.date}>{comment.date}</time>}
      </div>
      <p>
        {commentParts(comment.text, source).map((part, i) =>
          part.image || part.emoji ? <CommentEmote key={i} part={part} /> : part.text,
        )}
      </p>
      <span className="comment-likes">
        <Heart size={14} />
        {comment.likes.toLocaleString('zh-CN')} 人共鸣
      </span>
    </article>
  );
}

export default function MusicCommentCards({
  comments,
  source,
  featured,
}: {
  comments: ListenerComment[];
  source: 'netease' | 'kugou';
  featured: boolean;
}) {
  return (
    <div className="comment-grid">
      {comments.map((comment) => (
        <CommentCard key={comment.id} comment={comment} source={source} featured={featured} />
      ))}
    </div>
  );
}
