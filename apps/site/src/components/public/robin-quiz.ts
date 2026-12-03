export type RobinQuestion = {
  id: string;
  question: string;
  choices: string[];
  answer: number;
  hint: string;
  explanation: string;
  source: string;
  sourceLabel: string;
};
const lesson1 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=27',
  sourceLabel: '三千问 · 第 1 节',
};
const lesson2 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=28',
  sourceLabel: '三千问 · 第 2 节',
};
const lesson3 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=29',
  sourceLabel: '三千问 · 第 3 节',
};
const lesson4 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=30',
  sourceLabel: '三千问 · 第 4 节',
};
const lesson5 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=31',
  sourceLabel: '三千问 · 第 5 节',
};
const lesson6 = {
  source: 'https://www.bilibili.com/video/BV1MR4y1C7BA/?p=32',
  sourceLabel: '三千问 · 第 6 节',
};
// 番外实际讲解的设定改编成选择题；不转录对白，也不把网页题型说成原作题型。
export const robinQuestions: RobinQuestion[] = [
  {
    id: 'ploy-familiar-work',
    question: '魔术师专心研究时，使魔主要替主人做什么？',
    choices: ['继承魔术并成为下一代师父', '搜集材料、侦察和应对外部威胁', '替主人决定研究方向'],
    answer: 1,
    hint: '主人待在工房里，总得有人照看外面的事。',
    explanation: '使魔承担研究之外的辅助工作，让魔术师能专注于工房内的研究。',
    ...lesson1,
  },
  {
    id: 'ploy-apprentice',
    question: '有珠如何区分弟子与使魔？',
    choices: ['弟子承担继承并超越师父的责任', '弟子只是体型更大的使魔', '使魔才是魔术的继承者'],
    answer: 0,
    hint: '关键不是谁更听话，而是谁能把技艺传下去。',
    explanation: '弟子是继承者；使魔的性能在制造时决定，不能因此担当继承者。',
    ...lesson1,
  },
  {
    id: 'ploy-small-animals',
    question: '普通使魔常用小动物制作，主要是为什么？',
    choices: ['小动物天生掌握魔术', '只有鸟类能听懂命令', '体型小，维持所需的魔力较少'],
    answer: 2,
    hint: '想一想维持一个大家伙需要多少能量。',
    explanation: '较大的使魔需要更多魔力，小动物的维持成本更低，也能自行补充能量。',
    ...lesson1,
  },
  {
    id: 'ploy-special-cases',
    question: '像罗宾这样具有人类般智能的使魔，在讲解中属于哪一类？',
    choices: ['所有使魔的标准形态', '特殊情况', '魔术师的弟子'],
    answer: 1,
    hint: '会插嘴的知更鸟，可不是随处都能找到。',
    explanation: '有珠将具有人类般智能的使魔和战斗用自动人偶作为特殊情况讲解。',
    ...lesson1,
  },
  {
    id: 'ploy-specialization',
    question: '使魔能不能在某个特定功能上胜过主人？',
    choices: [
      '可以，专长突出不等于整体能力更强',
      '不可以，任何能力都必须更弱',
      '可以，所以必然能继承主人的魔术',
    ],
    answer: 0,
    hint: '擅长一件事，和样样擅长可不是一回事。',
    explanation: '有珠说明，使魔可以强化某项功能；不能据此把它视为全面强于主人。',
    ...lesson1,
  },
  {
    id: 'ploy-first-room',
    question: '第一节里，罗宾把讲解现场搬到了哪里？',
    choices: ['学生会办公室', '有珠的房间', '魔术协会的教室'],
    answer: 1,
    hint: '嘉宾没有去摄影棚，那就去找嘉宾。',
    explanation: '第一节的讲解在有珠房间进行，是罗宾临时把现场搬过去的。',
    ...lesson1,
  },
  {
    id: 'ploy-common-animals',
    question: '有珠举出的普通使魔例子是哪一组？',
    choices: ['猫、鸟、老鼠', '龙、巨人、独角兽', '只有知更鸟'],
    answer: 0,
    hint: '这些都是生活中能见到的小动物。',
    explanation: '讲解以猫、鸟、老鼠为例，说明普通的小动物也常被制作成使魔。',
    ...lesson1,
  },
  {
    id: 'ploy-power-supply',
    question: '普通使魔的运作，大多依赖谁提供的魔力？',
    choices: ['路过的行人', '魔术协会统一供给', '制造或使用它的魔术师'],
    answer: 2,
    hint: '使魔的维持成本，也要由主人考虑。',
    explanation: '多数普通使魔依靠术者提供的魔力运作，这也是体型和耗能需要权衡的原因。',
    ...lesson1,
  },
  {
    id: 'ploy-automata',
    question: '讲解中，为战斗特化的自动人偶更接近什么？',
    choices: ['传授魔术的老师', '负责守卫的哨兵', '普通宠物'],
    answer: 1,
    hint: '它的任务重点在防卫，而非日常跑腿。',
    explanation: '有珠将战斗特化的自动人偶比作哨兵，视为偏离普通使魔原理的特殊制品。',
    ...lesson1,
  },
  {
    id: 'ploy-inheritance',
    question: '有珠的童话怪物魔术体系从何而来？',
    choices: ['在学校从零发明', '由魔术协会统一教授', '通过母亲传承而来'],
    answer: 2,
    hint: '这门魔术与她的家系有关。',
    explanation: '第二节说明，这是一套通过母亲传承的独立魔术体系，并非有珠从零创造。',
    ...lesson2,
  },
  {
    id: 'ploy-bloodline',
    question: '把童话怪物的制作方法公开，就能让所有魔术师使用吗？',
    choices: ['可以，只需背熟步骤', '不行，使用与玛茵斯特血统有关', '可以，只需得到罗宾的许可'],
    answer: 1,
    hint: '知道方法，并不代表具备使用条件。',
    explanation: '罗宾指出，这套魔术需要玛茵斯特（Meinster）血统，公开方法也不能让人人使用。',
    ...lesson2,
  },
  {
    id: 'ploy-carroll',
    question: '有珠母亲喜爱的哪位作家，影响了童话怪物的风格？',
    choices: ['路易斯·卡罗尔', '儒勒·凡尔纳', '阿瑟·柯南·道尔'],
    answer: 0,
    hint: '沿着兔子洞，去找那个不可思议的世界。',
    explanation: '有珠母亲喜爱路易斯·卡罗尔，这份喜好影响了童话怪物，也与 Alice 的名字有关。',
    ...lesson2,
  },
  {
    id: 'ploy-second-location',
    question: '第二节的讲解现场换成了什么地方？',
    choices: ['电影院', '车站', '幼儿园'],
    answer: 2,
    hint: '有珠这次换上了与小朋友很相衬的装扮。',
    explanation: '第二节把场景换到幼儿园，罗宾还对有珠融入其中的模样发表了一番意见。',
    ...lesson2,
  },
  {
    id: 'ploy-pot',
    question: '罗宾看到有珠用什么制作童话怪物，误以为是在做糖果？',
    choices: ['锅', '打印机', '望远镜'],
    answer: 0,
    hint: '很有童话里魔女做东西的感觉。',
    explanation: '有珠在锅里制作童话怪物，罗宾由此误会它们是不是糖果。',
    ...lesson2,
  },
  {
    id: 'ploy-name-parts',
    question: '第二节解释名称时，Ploy Kickshaw 是怎样组成的？',
    choices: ['罗宾的两个外号', 'Ploy 与 Kickshaw 两个词组合', '魔术协会颁发的称号'],
    answer: 1,
    hint: '黑板上的拼写本身就是线索。',
    explanation: '有珠分别讲解 Ploy 和 Kickshaw，再说明这个名称由两者组合而成。',
    ...lesson2,
  },
  {
    id: 'ploy-personal-tuning',
    question: '魔女继承前代的童话怪物后，会怎样处理它们？',
    choices: ['必须原封不动地保存', '全部交给魔术协会', '按自己的喜好调整'],
    answer: 2,
    hint: '传承中也会留下新一代魔女的趣味。',
    explanation: '魔女会按自身喜好调整前代的童话怪物，所以有珠母亲的爱好也影响了它们。',
    ...lesson2,
  },
  {
    id: 'ploy-aoko-crafting',
    question: '第一节谈到制作使魔时，青子的情况是怎样的？',
    choices: ['不擅长制作使魔', '能随手制造童话怪物', '只制作会说话的知更鸟'],
    answer: 0,
    hint: '她擅长亲自出手，但制作的细活是另一回事。',
    explanation: '讲解提到青子不擅长制作使魔；有珠在这一领域则有自己的专长。',
    ...lesson1,
  },
  {
    id: 'ploy-battle-style',
    question: '青子与有珠的战斗方式，哪种对比符合第一节的讲解？',
    choices: ['两人都只在后方指挥', '青子直接战斗，有珠依靠使魔', '青子依靠使魔，有珠直接战斗'],
    answer: 1,
    hint: '一位亲自上场，另一位把手里的棋子派出去。',
    explanation: '青子偏向直接战斗，有珠则通过使魔应对战斗，术者各有自己的作战方式。',
    ...lesson1,
  },
  {
    id: 'ploy-shogi-king',
    question: '以将棋比喻有珠的战斗时，她自己这枚“王”被形容为具有哪种棋子的能力？',
    choices: ['飞车', '角行', '步兵'],
    answer: 2,
    hint: '强大的棋子很多，不意味着指挥者本人也擅长正面进攻。',
    explanation:
      '讲解以将棋作比喻：有珠拥有强大的使魔，但作为“王”的自身只有步兵的能力。这里是战斗方式的比喻。',
    ...lesson1,
  },
  {
    id: 'ploy-spare-time',
    question: '第二节里，有珠说自己有空时会做什么？',
    choices: ['制作童话怪物', '为魔术协会写教科书', '教罗宾制作糖果'],
    answer: 0,
    hint: '锅里做出的东西，是她的魔术制品。',
    explanation: '有珠在空闲时制作童话怪物；罗宾看到制作过程，才有了关于糖果的误会。',
    ...lesson2,
  },
  {
    id: 'ploy-twins-dice',
    question: '第三节里的双胞胎童话怪物，依据什么变换形态？',
    choices: ['当天的天气', '骰子掷出的点数', '主人点了哪一种寿司'],
    answer: 1,
    hint: '他们聊起了游戏与掷骰子。',
    explanation: '这对双胞胎通过骰子的点数变换形态，掷出一点时可以变成人类。',
    ...lesson3,
  },
  {
    id: 'ploy-diddle-night',
    question: '有珠把夜之飨宴（Diddle Diddle）放入地面，主要会带来什么变化？',
    choices: ['让夜色加深，增强童话的意义', '让所有使魔变成寿司', '把黑夜立刻变成白昼'],
    answer: 0,
    hint: '它与有珠擅长的夜晚相连。',
    explanation: '夜之飨宴让夜色加深，夜晚越深，有珠的魔术与童话越有意义；它使用一次便会损坏。',
    ...lesson3,
  },
  {
    id: 'ploy-nameless-map',
    question: '第三节讲解中，无名之森需要配合哪一组东西使用？',
    choices: ['锅与糖果', '钟表与钥匙', '午睡之镜上的地图与棋子'],
    answer: 2,
    hint: '将范围标在镜面上，再把棋子放上去。',
    explanation: '将镜面作为三咲市的地图并放置棋子，对应区域便成为无名之森，用来让进入范围的人离开。',
    ...lesson3,
  },
  {
    id: 'ploy-mirror-guard',
    question: '午睡之镜平时主要负责什么？',
    choices: ['替青子记账', '侦察三咲市的敌情与守卫宅邸', '给罗宾挑选电影'],
    answer: 1,
    hint: '它的工作既在城市，也在有珠的住处。',
    explanation: '午睡之镜通常用于城市侦察和宅邸防卫；偶尔失控时，也会开启把宅邸里的人引入其中的门。',
    ...lesson3,
  },
  {
    id: 'ploy-dumpty-rhyme',
    question: '第三节最后介绍的蛋形童话怪物，取材于哪首童谣？',
    choices: ['Humpty Dumpty', 'London Bridge', 'Sing a Song of Sixpence'],
    answer: 0,
    hint: '墙上的蛋摔碎后，国王的人马也无法把它恢复。',
    explanation: '这枚蛋取材于 Humpty Dumpty，讲解围绕破碎后难以复原的童谣展开。',
    ...lesson3,
  },
  {
    id: 'ploy-sixpence-box',
    question: '第四节里的六便士之歌（Six Sing Chocolates），外形更接近什么？',
    choices: ['一块桥墩', '一瓶香水', '会弹出东西的盒子'],
    answer: 2,
    hint: '有珠用 Jack-in-the-box 来说明它。',
    explanation: '六便士之歌被介绍为盒中玩偶一类的童话怪物，外观看似普通，却相当实用。',
    ...lesson4,
  },
  {
    id: 'ploy-robin-name',
    question: '第四节里，罗宾原形的标签上写着哪个名字？',
    choices: ['Lost Robin Rondo', 'Flat Snark', 'Thames Troll'],
    answer: 0,
    hint: '那是知更鸟自己的童话怪物之名。',
    explanation: '有珠指出标签上的名字是 Lost Robin Rondo，罗宾这才发现看到的是自己的原形。',
    ...lesson4,
  },
  {
    id: 'ploy-robin-song',
    question: 'Lost Robin Rondo 的童谣原型，围绕哪个问题展开？',
    choices: ['谁修好了伦敦桥？', '谁杀死了知更鸟？', '谁把月亮偷走了？'],
    answer: 1,
    hint: '它是一首与葬礼、追问凶手相关的童谣。',
    explanation: '第四节将罗宾与“谁杀死了知更鸟”的童谣联系起来，并提到相关的前篇与后续故事。',
    ...lesson4,
  },
  {
    id: 'ploy-mystic-word',
    question: '第四节讨论魔眼与词语组合时，关键思路是什么？',
    choices: ['只改变词语的字体', '让罗宾背出全部童谣', '混合不同含义，形成新的词与规则'],
    answer: 2,
    hint: '有珠用卡罗尔的混成词举例。',
    explanation: '讲解以词义组合为例：不同含义混合成新的词，从而改变魔眼运用的规则。',
    ...lesson4,
  },
  {
    id: 'ploy-first-keepsake',
    question: '有珠为什么一直留着自己最初制作、并不适合战斗的童话怪物？',
    choices: ['它有纪念意义', '它是三大童话怪物之一', '魔术协会禁止丢弃'],
    answer: 0,
    hint: '不实用的东西，也可以因为回忆而留下。',
    explanation: '有珠把最初的失败作品留下作纪念，罗宾随后看到它像胸针一样的外形。',
    ...lesson4,
  },
  {
    id: 'ploy-great-three-origin',
    question: '第五节介绍的三大童话怪物，最初由谁制作？',
    choices: ['青子与罗宾共同制作', '第一代魔女', '现代魔术协会'],
    answer: 1,
    hint: '这些杰作从最早的一代传承下来。',
    explanation: '三大童话怪物是第一代魔女制作并传承下来的三件杰作。',
    ...lesson5,
  },
  {
    id: 'ploy-thames-song',
    question: '桥之巨人（Thames Troll）取材于哪首童谣？',
    choices: ['Humpty Dumpty', 'Who Killed Cock Robin', 'London Bridge'],
    answer: 2,
    hint: '歌里反复提到一座桥的倒塌与重建。',
    explanation: '桥之巨人以 London Bridge 为原型，形态也与童谣中桥梁材料的变化有关。',
    ...lesson5,
  },
  {
    id: 'ploy-thames-forms',
    question: '第五节说明，桥之巨人共有几种形态？',
    choices: ['四种', '一种', '六种'],
    answer: 0,
    hint: '除了木与石，还有两个阶段。',
    explanation: '桥之巨人有四种形态，反映童谣与不同时代的桥梁材料。',
    ...lesson5,
  },
  {
    id: 'ploy-thames-alice-limit',
    question: '有珠在第五节说，自己能把桥之巨人发挥到哪个阶段？',
    choices: ['最终形态', '第二形态的石桥阶段', '只能使用木桥阶段'],
    answer: 1,
    hint: '她明确说自己只能用到前两个阶段。',
    explanation: '有珠最多能使用第二形态，也就是石桥阶段，并未能运用它的全部形态。',
    ...lesson5,
  },
  {
    id: 'ploy-thames-compatibility',
    question: '有珠解释自己难以使用桥之巨人后续形态时，提到了什么原因？',
    choices: ['罗宾弄丢了骰子', '山上没有月光', '她对人类文明不感兴趣，与它不太相合'],
    answer: 2,
    hint: '她心中的桥停留在木与石。',
    explanation: '有珠认为自己与桥之巨人相性不佳，对人类文明的兴趣有限，心中的桥只能到木与石。',
    ...lesson5,
  },
  {
    id: 'ploy-snark-oil',
    question: '第六节中，Flat Snark 为什么又被称作“月之油”？',
    choices: ['因为它的本体是液体', '因为它只负责给路灯加油', '因为罗宾给它起了食物的名字'],
    answer: 0,
    hint: '这个别称与本体的性质有关。',
    explanation: '第六节开场说明，Flat Snark 的本体是液体，因此有“月之油”的别称。',
    ...lesson6,
  },
  {
    id: 'ploy-before-names',
    question: '为童话怪物正式起名之前，有珠如何区分它们？',
    choices: ['统一叫作罗宾', '按强度、重要程度或当时喜好编号', '按魔术协会的学号排序'],
    answer: 1,
    hint: '这套排列会随着她的心情变化。',
    explanation: '有珠以前用编号区分童话怪物，并会随强度、重要程度或个人喜好改变顺序。',
    ...lesson6,
  },
  {
    id: 'ploy-number-one',
    question: '第六节回忆旧编号时，哪个童话怪物始终排在第一位？',
    choices: ['桥之巨人', 'Flat Snark', '夜之飨宴（Diddle Diddle）'],
    answer: 2,
    hint: '这是有珠魔术基础中的一件。',
    explanation: '其他童话怪物的次序会变，但夜之飨宴一直是第一号。',
    ...lesson6,
  },
  {
    id: 'ploy-goblin-perfume',
    question: '第六节回忆中，使用 Goblin Fron 香水会造成什么效果？',
    choices: ['整整一天只能说脏话与俚语', '立刻学会所有童谣', '永远变成知更鸟'],
    answer: 0,
    hint: '这个借用经历促成了给童话怪物起名字的想法。',
    explanation: '那瓶香水让使用者一天内只能说脏话与俚语，编号混淆带来的麻烦促使朋友为童话怪物起名。',
    ...lesson6,
  },
  {
    id: 'ploy-snark-recreate',
    question: '第六节里，关于重新制作 Flat Snark，有珠给出的回答是什么？',
    choices: ['只要重新买一瓶油就能完成', '在如今的时代已经无法重新制作', '罗宾可以随时复制一个'],
    answer: 1,
    hint: '它被谈论为已难以重现的古老制品。',
    explanation: '有珠说明，Flat Snark 在当今时代已经无法重新制作，并不是能轻易补充的消耗品。',
    ...lesson6,
  },
];
export type RobinRound = { ids: string[]; answers: Record<string, number>; index: number };
export const ROBIN_ROUND_TTL = 30 * 60 * 1000;
export function restoreRobinTimedRound(value: unknown, now = Date.now()): RobinRound | null {
  if (!value || typeof value !== 'object') return null;
  const saved = value as { savedAt?: unknown; round?: unknown };
  if (
    typeof saved.savedAt !== 'number' ||
    !Number.isFinite(saved.savedAt) ||
    saved.savedAt > now ||
    now - saved.savedAt >= ROBIN_ROUND_TTL
  )
    return null;
  const round = restoreRobinRound(saved.round);
  return round && round.index < round.ids.length ? round : null;
}
export function newRobinRound(random = Math.random): RobinRound {
  // 先抽节数，再从各节抽一题，避免前两节题量较多而挤掉后续设定。
  const lessons = [...new Set(robinQuestions.map((q) => q.source))];
  for (let i = lessons.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [lessons[i], lessons[j]] = [lessons[j], lessons[i]];
  }
  const ids = lessons.slice(0, 5).map((source) => {
    const choices = robinQuestions.filter((q) => q.source === source);
    return choices[Math.floor(random() * choices.length)].id;
  });
  return { ids, answers: {}, index: 0 };
}
export function restoreRobinRound(value: unknown): RobinRound | null {
  if (!value || typeof value !== 'object') return null;
  const state = value as RobinRound;
  if (
    !Array.isArray(state.ids) ||
    state.ids.length !== 5 ||
    new Set(state.ids).size !== 5 ||
    state.ids.some((id) => !robinQuestions.some((q) => q.id === id)) ||
    !Number.isInteger(state.index) ||
    state.index < 0 ||
    state.index > 5 ||
    !state.answers ||
    typeof state.answers !== 'object'
  )
    return null;
  const answers: Record<string, number> = {};
  for (const [id, answer] of Object.entries(state.answers)) {
    const question = robinQuestions.find((q) => q.id === id);
    if (
      !state.ids.includes(id) ||
      !question ||
      !Number.isInteger(answer) ||
      answer < 0 ||
      answer >= question.choices.length
    )
      return null;
    answers[id] = answer;
  }
  if (
    state.ids.slice(0, state.index).some((id) => answers[id] === undefined) ||
    state.ids.slice(state.index + 1).some((id) => answers[id] !== undefined)
  )
    return null;
  return { ids: [...state.ids], answers, index: state.index };
}
export function robinScore(round: RobinRound) {
  return round.ids.filter((id) => robinQuestions.find((q) => q.id === id)?.answer === round.answers[id])
    .length;
}
