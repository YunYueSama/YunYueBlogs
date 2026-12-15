# Folia 源码参考与网页适配

播放器使用 [Folia-rust v0.1.4](https://github.com/Techuouo520/Folia-rust/tree/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer) 与 [folia-major](https://github.com/chthollyphile/folia-major/tree/72aba91dc2cb727eead2769a7adc7b8bb4021517/src/components/visualizer) 的部分源码。固定版本分别为 `73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a` 和 `72aba91dc2cb727eead2769a7adc7b8bb4021517`。本站沿用 Next.js / React 的播放器、音频与歌词解析，两个独立的浏览器 Worker 负责视觉效果。没有引入 iced、Electron、Pixi、原生音频引擎或上游字体。

## 源码与发布

© 2026 chthollyphile 及 Folia 上游贡献者。2026 年 12 月 15 日将以下代码适配到网站。Folia 移植部分按 [GNU AGPL-3.0-only](public/folia/LICENSE.txt) 提供，不提供担保。Powered by [Paper Shaders](https://shaders.paper.design) · Copyright 2026 Paper · [Apache-2.0](public/folia/Apache-2.0.txt) · [NOTICE](public/folia/Paper-NOTICE.txt)。音乐、歌词和封面不属于动效代码。

- [播放器组件](src/components/public/folia) 与 [样式](src/styles/folia-player.css) 适配 FloatingPlayerControls、TrackTitleNavigator、VisualizerMonet、monetRailLayout、AudioOverlay、CladdaghRingLine、claddaghLayout、partitaLayout 和 classic/Visualizer。useTrackTitlePreview 保留上游逻辑。浏览器使用 DOM 实测行高，保留全屏居中、移动端常显按钮、横向音量滑杆和本站的播放队列。
- [接入组件](src/components/public/MusicWorkspace.tsx)、[歌词](src/components/public/LyricScene.tsx)、[背景](src/components/public/MusicBackdrop.tsx)、[画布](src/components/public/FoliaSurface.tsx)、[歌词样式](src/styles/radio-lyrics.css) 和 [加载逻辑](src/components/public/lyric-motion.ts) 在本仓库提供。按 [站点说明](README.md) 安装锁定的依赖和构建。
- [基础 Worker 和着色器](public/folia/v1) 与 [隐现 Worker 和取色](public/folia/v2) 均为直接执行的源码。旧说明网址跳转至本文件。资源响应头提供源码和许可链接。

发布脚本随站点复制两个版本的运行模块及许可。隐现使用 v2 入口并复用 v1 的原版着色器，其他背景和歌词仍使用 v1。浏览器缓存一天，边缘缓存七天。升级时同步调整入口、缓存规则与发布清单，保留仍被旧页面使用的文件。回滚时恢复对应构建及资源目录，无需数据库迁移。

## 播放条

桌面歌词页播放时收起为进度条，悬停或键盘聚焦后展开。触屏及歌单保留展开状态。鼠标经过左右箭头可预览相邻曲名，随机播放不预报下一首。莫奈右上角的封面把手可水平移动 150 像素，双击或按 End 复位，偏移量仅保存在当前浏览器。

## 歌单和封面

阅读 [wall.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall.rs)、[wall_pan.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall_pan.rs) 与 [wall_hover.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall_hover.rs) 的封面分档、按需加载、拖动阈值和局部交互。

封面视图按搜索、工具栏和播放器之间的可用高度显示一到三整排。宽屏一排约八张，手机约三张，横向拖动浏览。切换歌单和歌词保留浏览位置与播放进度。进入「调整顺序」后才会移动歌曲，可拖动或使用方向键，也可取消本轮调整或恢复站点顺序。个人顺序仅保存在当前浏览器，后台维护全站默认顺序。浏览器不支持原生全屏时可在页内沉浸播放。封面按 96/256/480px 选择地址，支持缩放的来源使用其 CDN 参数；失败显示唱片占位，不无限重试。不宣称复制了 Folia 的原生解码内存预算。

## 歌词

参考 [registry.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/registry.rs) 和 [now_playing.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/now_playing.rs)，保留九种网页构图，分别为流光、云阶、静止、倾诉、回环、心象、雾笺、绘光、莫奈。

对照 [folia-visualizer/src/styles](https://github.com/Techuouo520/Folia-rust/tree/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/styles) 逐项调整。流光按词入场、回落，云阶的左右引导线按每行首词展开。倾诉突出倾斜的重音行，回环沿 45 度斜椭圆移动，心象按词组权重排布并避让。静止保留前后各一句。绘光用暖色光框，中日文短句优先从右到左竖排，长句和拉丁文本横排。莫奈左上角只显示歌名与专辑，保留当前词扫光、上下句层次和右侧海报。

[score.js](public/folia/v1/score.js) 按行接收以秒计的时间标记，不接收歌词正文、音频或取址信息。[motion.js](public/folia/v1/motion.js) 使用上游 monetLyricMotion、glowWordVariants、cadenzaEnvelopes、claddaghTimeline 和 lumiereTransitions 的逻辑。主线程用当前媒体时间查询预计算的装饰曲线，逐字填色独立读取原始时间。静止保留三句排版，不启动绘图或时序 Worker。莫奈按上游默认方形封面、阴影、歌词轨道和弹簧参数排版，手机隐藏海报。云阶按可用歌词高度分行。

雾笺用上游 NebbiaGlassMotion 和 NebbiaDropSpring 驱动玻璃上的水珠，用 Canvas 2D 绘制雾面，按笔顺和路径长度逐段擦开。逐词歌词直接使用时间标记，普通 LRC 的手写过程按本句时长分配，不能当作实际演唱时间。没有笔顺的字符使用本机字形。拖动时按对应媒体位置重画，减少动态、浏览器不支持解压或字库加载失败时保留可读的文本。

[AnimCJK 笔顺数据](https://github.com/Techuouo520/Folia-rust/tree/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/assets/nebbia) 取自 Folia 0.1.4 随附的独立数据文件，保持原始字节。文件放在 [public/nebbia](public/nebbia)，随附 [Arphic Public License](public/nebbia/ARPHICPL.TXT)、[权利说明](public/nebbia/COPYING.txt) 和 [来源说明](public/nebbia/NOTICE.txt)。

2026-12-15 新增常用笔顺包 `nebbia-strokes.4885b7b4.bin.gz`，同样按 Arphic Public License 发布。它保留公开歌词常用字和假名的原始笔画，按 Unicode 码位升序排列。905 条记录中有 3 个原版不含笔顺的字符，以零笔记录标明，使用本机字形。修改说明在 gzip 注释和来源说明中。

雾笺遇到汉字或假名时先读取约 81 KiB 的常用包，缺字时才补充约 1.31 MiB 的原版。两者按内容哈希长期缓存。更新子集时保留 NBST 表头和入选记录，重写记录数，注明修改日期和内容，再用 gzip 压缩。文件名使用压缩文件 SHA-256 的前八位，同步调整 `music-appearance.ts` 路径。回退时恢复同版文件及代码。

原文译文组成同一组，居中、缩放、换句一起发生；莫奈按当前句左边线配对，静止保留三句上下文。长译文在当前句附近换行，不放在播放器底部。小屏缩减构图幅度，设置页只渲染静态预览，未选场景不持续运行。

回环使用上游的字距、椭圆投影、深度与切线旋转算法。短译文沿同一轨道随原文移动，弧长不足以显示整句时使用横排换行。页面只计算当前句，减少动态时使用静态文字。

逐词只使用真实 YRC/KRC/增强 LRC 时间，预先解析词时间后读取 audio 媒体时钟；普通 LRC 逐行高亮，不按字符数量伪造词时间。暂停、隐藏和离开歌词视图时停止不必要的帧更新。系统减少动态效果时保留文字同步、取消装饰过渡。无时间戳列、翻译开关或“跟随播放”按钮，手动浏览最后一次操作三秒后自动恢复跟随。制作人员属于歌词，确认器乐时显示“纯音乐”。

## 背景与玻璃

五种背景为通用、莫奈、漫游、隐现、空。参考 [background.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/background.rs)、[monet_background.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/monet_background.rs) 与 [latent.wgsl](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/shaders/backgrounds/latent.wgsl) 的封面色彩、明度映射、柔焦和漂移关系。

[backdrop.js](public/folia/v1/backdrop.js) 按当前场景加载绘图模块。隐现、莫奈直接运行上游 WGSL。漫游使用 halftone-dots.wgsl，为符合浏览器对导数一致性的要求，把跳过采样改为采样后遮罩。通用用固定种子绘制 15 个形状和 20 个粒子。空使用 SoraBackground 的 WebGL 顶点、片元着色器绘制 150 颗星。莫奈的封面预处理和 240 秒漂移按 Rust 版适配。漫游仅使用默认网点效果。未移植完整原生体积光或全部场景滤镜。

[隐现](public/folia/v2/backdrop.js) 使用上游 LatentBackground 的 cover-theme 配色和频带响应，[colorPalette.js](public/folia/v2/colorPalette.js) 是上游 colorPalette.ts 去除类型后的代码，按封面 50 × 50 像素的颜色权重分组。支持 captureStream 的浏览器可在播放同源媒体时读取五个频带并绘制莫奈频谱。仅分析页面现有播放器的输出，频带留在本地。跨域音频和不支持该 API 的浏览器保留按时间变化的背景，跳过频谱。暂停、切走或减少动态时停止分析。

绘图只使用同源图片及支持匿名跨域的已知封面 CDN。封面与背景使用相同的请求模式。匿名请求失败时回到普通图片显示，保留二维背景，不增加图片中转。浏览器不支持 Worker、OffscreenCanvas 或所需 GPU 功能时使用 CSS 和 Canvas 2D。省流量或减少动态时不启动背景 Worker。浓度为 0.10–0.60，柔焦为 4–64，按类型记忆。画布上限约 92 万像素。莫奈和隐现最多每秒 16 帧，其余活动画面最多每秒 24 帧。漫游只在初次绘制或尺寸改变时计算网点。短时预览结束后，暂停、离屏或隐藏页停止连续绘制。

玻璃外壳与歌词对比分开控制，阅读和编辑区提高遮罩。触屏限制叠加模糊，优先使用透明度和 transform 过渡；不采用覆盖整站的实时折射画布。

## 加载与流量

参考 [audio_cache.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-omni/src/audio_cache.rs) 对有效地址复用与渐进下载的区分。本站保留单 audio、同曲请求合并、有限并发和过期地址刷新。歌单悬停 65ms、键盘焦点或点击意图可以准备地址，快速扫过会取消尚未触发的准备；节省流量和隐藏页抑制非必要准备。交互时机也参考 [instant.page](https://github.com/instantpage/instant.page/blob/ebf967327d39fc60c899794acbc90a3a6f1ac2a2/instantpage.js#L211)。

准备只请求元信息或取址 JSON，不下载整张歌单。实际有效 HTTPS 音频直连来源 CDN，需账号中转时走独立音频服务；样式切换不触发媒体请求。切换歌曲时迟到的候选不能覆盖当前选择，直连失败再使用可验证的账号备用。音源脚本仍只在服务器受限执行。

首次起播从点击计时，要求 playing 且媒体时间推进。报告冷浏览器、服务端地址缓存状态、P50/P95/最慢值及实际接收字节；三秒是目标，不把已缓存重播或页面预备好的地址当作全冷结果。平台存储、服务预算与浏览器传输分开记录。
