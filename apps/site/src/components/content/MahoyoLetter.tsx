import type { ReactNode } from 'react';
import { toText } from 'hast-util-to-text';
import type { prepareMarkdown } from '@/lib/markdown';
import { CharacterSwitch, Listen } from './ReadingMusic';

const portraits = {
  苍崎青子: { theme: 'aoko', file: 'aoko-twilight-832c3b5a.webp' },
  久远寺有珠: { theme: 'alice', file: 'alice-snow-154ace8e.webp' },
  静希草十郎: { theme: 'soujuurou', file: 'souju-official-2022-cd5e8cde.webp' },
} as const;

// Split only complete, recognised blocks after the normal Markdown transformations.
// Edits which change the CV or song list structure stay readable as ordinary prose.
export function MahoyoLetter({ document }: { document: Awaited<ReturnType<typeof prepareMarkdown>> }) {
  const { children, serialize } = document;
  const parts: ReactNode[] = [];
  let from = 0;
  function flush(end: number) {
    if (end <= from) return;
    const html = serialize(children.slice(from, end));
    if (html.trim()) parts.push(<div key={from} dangerouslySetInnerHTML={{ __html: html }} />);
  }
  for (let index = 0; index < children.length; index++) {
    const node = children[index];
    if (node.type !== 'element') continue;
    if (node.tagName === 'h3') {
      const names = /^(.+?)（(.+?)）$/u.exec(toText(node));
      if (!names || !Object.hasOwn(portraits, names[1])) continue;
      const profile = portraits[names[1] as keyof typeof portraits];
      let next = index + 1;
      while (children[next]?.type === 'text' && !toText(children[next]).trim()) next++;
      const paragraph = children[next];
      if (paragraph?.type !== 'element' || paragraph.tagName !== 'p') continue;
      const voice = /^CV[：:]\s*([^，。\n]{1,16})$/iu.exec(toText(paragraph));
      if (!voice) continue;
      flush(index);
      parts.push(
        <section className="letter-character" data-palette={profile.theme} key={profile.theme + index}>
          <img loading="lazy" decoding="async" src={'/images/mahoyo/' + profile.file} alt="" />
          <div>
            <h3 id={String(node.properties.id)}>{names[1]}</h3>
            <p>
              <span lang="ja">{names[2]}</span> <span>CV　{voice[1]}</span>
            </p>
            <CharacterSwitch theme={profile.theme} />
            <Listen title={names[2]} variant="portrait" />
          </div>
        </section>,
      );
      from = next + 1;
      index = next;
    } else if (node.tagName === 'ul') {
      const items = node.children.filter((item) => item.type === 'element' && item.tagName === 'li');
      const titles = items.map(
        (item) =>
          item.type === 'element' &&
          item.children.length === 1 &&
          item.children[0].type === 'text' &&
          /^《([^》]+)》$/u.exec(toText(item))?.[1],
      );
      if (!titles.length || !titles.every(Boolean)) continue;
      flush(index);
      parts.push(
        <ul key={'music' + index} aria-label="随文听" className="letter-music">
          {titles.map(
            (title, i) =>
              title && (
                <li key={i}>
                  《{title}》<Listen title={title} variant="list" />
                </li>
              ),
          )}
        </ul>,
      );
      from = index + 1;
    } else if (node.tagName === 'p' && toText(node).trim() === '在山坡上的洋馆里，住着两位魔女。') {
      node.properties.className = ['letter-window'];
    } else if (
      node.tagName === 'p' &&
      toText(node).trim() === '某种意义上，我也在建造自己的久远寺邸。'
    ) {
      node.properties.className = ['letter-signature'];
    }
  }
  flush(children.length);
  return <div className="prose reader-prose mahoyo-letter">{parts}</div>;
}
