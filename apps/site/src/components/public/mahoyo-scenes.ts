// 社区讨论用于选题；译句逐字核对澄空移植文本，出处固定到核对时的提交。
const translation = 'https://github.com/kurikomoe/WoH_CHS/blob/6328b99d37c9d9e89cb4a9fbac83f60789d599a9/switch/woh_chs_fixed.txt';
// 章节归属按 Switch 译文行与高清全语音版 Aniplex 脚本逐条比对。
// 中文采用译名；保留原版章节标题与脚本链接，避免把剧情概述当成章节名。
const chapters = {
  first: { label: '第1章《奇异之人》', original: 'Strange One', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter1.html' },
  spinning: { label: '第1.5章《回转的七天》', original: 'Seven Days of Spinning', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter1-5.html' },
  witches: { label: '第5章《魔法使之夜》（后篇）', original: 'Night of the witches II', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter5-II.html' },
  dog: { label: '第6章《比狗还简单》', original: 'Like a Dog', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter6.html' },
  real: { label: '第7章《竟然有如此愚蠢的事》（前篇）', original: 'Are you for real?', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter7.html' },
  holyNightI: { label: '第11章《魔法使之夜Ⅰ》', original: 'WITCH ON THE HOLY NIGHT I', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter11.html' },
  holyNightII: { label: '第12章《魔法使之夜Ⅱ》', original: 'WITCH ON THE HOLY NIGHT II', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter12.html' },
  stars: { label: '第13章《星之语》', original: 'A Tale of the Star', source: 'https://tri-hermes.org/Novels/Mahoyo/Chapter13.html' },
  ploys: { label: '番外《The Wonderful World of Ploys 3》', original: 'The Wonderful World of Ploys 3', source: 'https://tri-hermes.org/Novels/Mahoyo/Extra/Ploys.html#the-wonderful-world-of-ploys-3' },
} as const;
export const mahoyoScenes = [
  { id: 'blue', name: '苍崎青子', title: '第五魔法使', subtitle: '青色 · 苍崎青子', image: '/images/robin/aoko-mini-5e70c72d.webp', width: 89, height: 240,
    spell: '点亮青色回路', motif: '青色的光，沿着回路汇聚。',
    quotes: [
      { id: 'aoko-regret', text: '所谓的后悔呢。不是用来耽误人的，而是为了消失才存在的。', context: '故事末尾谈后悔', source: `${translation}#L19537`, chapter: chapters.stars },
      { id: 'aoko-audience', text: '所以人生不能懈怠。', context: '与草十郎谈人生', source: `${translation}#L16326`, chapter: chapters.holyNightI, community: 'https://game.3loumao.org/891503833', communityName: '小黑盒文章存档' },
      { id: 'aoko-miracle', text: '其过程本身是奇迹。', context: '魔术与魔法', source: `${translation}#L8132`, chapter: chapters.dog, community: 'https://fgo.wiki/w/月之背面:魔术', communityName: '社区术语考据' },
      { id: 'aoko-practice', text: '天赋并不出众，也不妨碍一次次练习、一次次重新开始。', context: '练习与失败', source: `${translation}#L865`, chapter: chapters.first, kind: '语意整理' },
      { id: 'aoko-choice', text: '选好自己的方向，再去承担选择带来的责任。', context: '自己的道路', source: `${translation}#L16305`, chapter: chapters.holyNightI, kind: '语意整理' },
      { id: 'aoko-courage', text: '即使无人喝彩，也认真完成自己决定要做的事。', context: '与草十郎谈人生', source: `${translation}#L16326`, chapter: chapters.holyNightI, kind: '语意整理' },
      { id: 'aoko-witness', text: '人生的第一个观众不是别人，就是自己啊。', context: '自己的观众', source: `${translation}#L16326`, chapter: chapters.holyNightI },
      { id: 'aoko-watch', text: '哦，有人看着啊。至少我自己还在看着。', context: '无人看见的坚持', source: `${translation}#L16322`, chapter: chapters.holyNightI },
      { id: 'aoko-finish', text: '只不过是我决定了，正因为没有意义，才要把所有能做的事情做完。', context: '完成自己的决定', source: `${translation}#L16307`, chapter: chapters.holyNightI },
      { id: 'aoko-exist', text: '这只是为了证明我现在存在于此。', context: '此刻的存在', source: `${translation}#L16306`, chapter: chapters.holyNightI },
      { id: 'aoko-impossible', text: '所谓伟大的魔法使，就是让当下不可能的事情成为可能的人。', context: '魔法的可能', source: `${translation}#L8135`, chapter: chapters.dog, kind: '语意整理' },
    ] },
  { id: 'garden', name: '久远寺有珠', title: '童话魔女', subtitle: '银紫 · 久远寺有珠', image: '/images/robin/alice-mini-a0ad67b3.webp', width: 117, height: 240,
    spell: '唤醒午睡之镜', motif: '镜面映出月光，童话在夜色中醒来。',
    quotes: [
      { id: 'alice-london-bridge', text: 'London Bridge is broken down,\nMy fair lady.', context: '桥之巨人的童谣', source: `${translation}#L1617`, chapter: chapters.spinning, language: 'en' },
      { id: 'alice-promise', text: '约定就是约定。', context: '对小鸟说的约定', source: `${translation}#L8493`, chapter: chapters.dog, community: 'https://www.bilibili.com/video/BV1fG4y117Ly/?p=35', communityName: 'B站澄空录屏' },
      { id: 'alice-dinner', text: '能让我省点功夫也是好事。', context: '洋馆的晚饭', source: `${translation}#L8797`, chapter: chapters.real, community: 'https://www.bilibili.com/video/BV1fG4y117Ly/?p=39', communityName: 'B站澄空录屏' },
      { id: 'alice-trust', text: '珍惜约定，有时也意味着愿意收起锋芒，给别人一次机会。', context: '约定与宽容', source: `${translation}#L8493`, chapter: chapters.dog, kind: '语意整理' },
      { id: 'alice-home', text: '不必急着打破安静；有人愿意留下，日常便会慢慢不同。', context: '洋馆的变化', source: `${translation}#L8798`, chapter: chapters.real, kind: '语意整理' },
      { id: 'alice-distance', text: '靠近一个人之前，也尊重对方想要独处的时刻。', context: '留一点距离', source: `${translation}#L19990`, chapter: chapters.ploys, kind: '语意整理' },
      { id: 'alice-keep-word', text: '至少今晚得睁一只眼闭一只眼。', context: '约定后的宽容', source: `${translation}#L8493`, chapter: chapters.dog },
      { id: 'alice-boundary', text: '不过，这之后的待遇就是另一回事了。', context: '自己的原则', source: `${translation}#L8498`, chapter: chapters.dog },
      { id: 'alice-observe', text: '安静地观察，也是一种认真对待身边变化的方式。', context: '洋馆的新日常', source: `${translation}#L8794`, chapter: chapters.real, kind: '语意整理' },
      { id: 'alice-curiosity', text: '有时让人心动的，并不是答案，而是忽然出现的新鲜事物。', context: '藏起来的好奇心', source: `${translation}#L8792`, chapter: chapters.real, kind: '语意整理' },
      { id: 'alice-accommodate', text: '习惯一个人的脚步声，是日常悄悄改变的开始。', context: '相处的痕迹', source: `${translation}#L8483`, chapter: chapters.dog, kind: '语意整理' },
    ] },
  { id: 'mountain', name: '静希草十郎', title: '山中少年', subtitle: '米金 · 静希草十郎', image: '/images/robin/souju-mini-eef9767c.webp', width: 107, height: 240,
    spell: '让夜风经过', motif: '他没有施放魔术。只是夜风经过了山路。',
    quotes: [
      { id: 'souju-love-question', text: '我，爱上了苍崎？　―――为什么？', context: '青子误会后的认真反问', source: `${translation}#L6622`, chapter: chapters.witches },
      { id: 'souju-like', text: '当然是因为喜欢你了。', context: '回答青子的追问', source: `${translation}#L5760`, chapter: chapters.witches, community: 'https://www.bilibili.com/video/BV1sQ4y1M7Rt/', communityName: 'B站片段讨论' },
      { id: 'souju-life', text: '杀人是不行的。', context: '草十郎的坚持', source: `${translation}#L17673`, chapter: chapters.holyNightII, community: 'https://www.sohu.com/a/225977569_565158', communityName: '社区评析' },
      { id: 'souju-city', text: '陌生的生活可以慢慢学，不必因为还没习惯就否定它。', context: '山与城市', source: `${translation}#L19569`, chapter: chapters.stars, kind: '语意整理' },
      { id: 'souju-kindness', text: '喜欢一个人，先从坦率地与她说话开始，不必计算回报。', context: '没有心机的交流', source: `${translation}#L9426`, chapter: chapters.real, kind: '语意整理' },
      { id: 'souju-journey', text: '走出熟悉的山以后，新的日常也可以成为值得珍惜的生活。', context: '已经下山', source: `${translation}#L19570`, chapter: chapters.stars, kind: '语意整理' },
      { id: 'souju-stay', text: '我明白。但我不走。', context: '选择留下', source: `${translation}#L5752`, chapter: chapters.witches },
      { id: 'souju-learn', text: '我做不到。不知道的话会更好，但是我已经知道了。', context: '知道之后的选择', source: `${translation}#L19248`, chapter: chapters.stars },
      { id: 'souju-stars', text: '在山上啊，星星真的仿佛触手可及。', context: '故乡的星空', source: `${translation}#L19562`, chapter: chapters.stars },
      { id: 'souju-future', text: '为了在将来，我不再觉得后悔是后悔。', context: '向前的理由', source: `${translation}#L19579`, chapter: chapters.stars },
      { id: 'souju-good', text: '如果最终都是会变成那样的话，那就必须要获得美好的东西才行。', context: '珍惜新的生活', source: `${translation}#L19578`, chapter: chapters.stars },
    ] },
] as const;
export type MahoyoSceneId = typeof mahoyoScenes[number]['id'];
export type MahoyoQuote = typeof mahoyoScenes[number]['quotes'][number];
export const mahoyoQuoteLanguage = (quote: MahoyoQuote) => 'language' in quote ? quote.language : 'zh-CN';
export const mahoyoQuoteAttribution = (quote: MahoyoQuote) => quote.chapter.label;

// 不重复上一条；允许在存储不可用时继续使用，随机数注入仅用于验证边界。
export function pickMahoyoQuote(quotes: readonly MahoyoQuote[], previous?: string, random = Math.random): MahoyoQuote {
  if (!quotes.length) throw new Error('语录池不能为空');
  const candidates = quotes.filter(quote => quote.id !== previous);
  const pool = candidates.length ? candidates : quotes;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[index];
}
