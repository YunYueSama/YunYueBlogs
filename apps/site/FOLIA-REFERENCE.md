# Folia 源码参考与网页适配

参考 [Techuouo520/Folia-rust](https://github.com/Techuouo520/Folia-rust) 的 [v0.1.4](https://github.com/Techuouo520/Folia-rust/releases/tag/v0.1.4) 固定版本 `73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a`（AGPL-3.0）。Folia 是 Rust / iced / wgpu 原生应用。本站使用 Next.js / React 独立实现网页交互，没有移植其渲染引擎、字体或着色器；原生应用的缓存命中速度不能作为网页首次网络起播的实测值。

## 歌单和封面

阅读 [wall.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall.rs)、[wall_pan.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall_pan.rs) 与 [wall_hover.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/wall_hover.rs) 的封面分档、按需加载、拖动阈值和局部交互。

封面视图按搜索、工具栏和播放器之间的可用高度显示一到三整排。宽屏一排约八张，手机约三张，横向拖动浏览。切换歌单和歌词保留浏览位置与播放进度。进入「调整顺序」后才会移动歌曲，可拖动或使用方向键，也可取消本轮调整或恢复站点顺序。个人顺序仅保存在当前浏览器，后台维护全站默认顺序。浏览器不支持原生全屏时可在页内沉浸播放。封面按 96/256/480px 选择地址，支持缩放的来源使用其 CDN 参数；失败显示唱片占位，不无限重试。不宣称复制了 Folia 的原生解码内存预算。

## 歌词

参考 [registry.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/registry.rs) 和 [now_playing.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-ui/src/now_playing.rs)，保留九种网页构图：流光、云阶、静止、倾诉、回环、心象、雾笺、绘光、莫奈。

布局参考 folia-visualizer/src/styles 下各样式的实现。流光与云阶按媒体时钟抬字和发光。云阶加交错引导角，倾诉按句长分行并突出重音行。回环按字宽沿斜椭圆分布，心象先放主词再按词框避让。静止只换三句，雾笺自带雨夜，绘光以横排窗口和光束显示，莫奈将歌手与标题放在左侧歌词上方，右侧是方形画框，窄于 768 像素或横屏高度不足时省略画框。

原文译文组成同一组，居中、缩放、换句一起发生；莫奈按当前句左边线配对，静止保留三句上下文。长译文在当前句附近换行，不放在播放器底部。小屏缩减构图幅度，设置页只渲染静态预览，未选场景不持续运行。

逐词只使用真实 YRC/KRC/增强 LRC 时间，预先解析词时间后读取 audio 媒体时钟；普通 LRC 逐行高亮，不按字符数量伪造词时间。暂停、隐藏和离开歌词视图时停止不必要的帧更新。系统减少动态效果时保留文字同步、取消装饰过渡。无时间戳列、翻译开关或“跟随播放”按钮，手动浏览最后一次操作三秒后自动恢复跟随。制作人员属于歌词，确认器乐时显示“纯音乐”。

## 背景与玻璃

五种背景为通用、莫奈、漫游、隐现、空。参考 [background.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/background.rs)、[monet_background.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/src/monet_background.rs) 与 [latent.wgsl](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-visualizer/shaders/backgrounds/latent.wgsl) 的封面色彩、明度映射、柔焦和漂移关系。

通用按曲目固定 15 个形状和 20 个粒子。空在深色底绘制 150 颗漂移星。莫奈按亮度映射三段颜色，采用 240 秒漂移。漫游采用默认网点分色，未提供原生五种滤镜的完整调参。隐现使用同一张封面的六块低分辨率采样合成流动色网与独立变化的有序抖动。网页不读取跨域封面像素，不新增代理。静止和雾笺不加载共享绘制场景，选择的背景在切回其他样式或歌单时生效。浓度限制为 0.10–0.60，模糊为 4–64px，每类型记忆并可恢复默认。切换时短时预览，播放时运行；离屏、隐藏页和减少动态设置会停止背景动画。色网绘制上限 16 帧每秒，星点、雨滴和几何上限 24 帧每秒，逐词时间线独立。雾笺和绘光采用浏览器绘制，未实现原生的笔画擦除、体积光或实时音频频谱。

玻璃外壳与歌词对比分开控制，阅读和编辑区提高遮罩。触屏限制叠加模糊，优先使用透明度和 transform 过渡；不采用覆盖整站的实时折射画布。

## 加载与流量

参考 [audio_cache.rs](https://github.com/Techuouo520/Folia-rust/blob/73f5431e7daf9ad6ec5a1f1b07f7380c45b2845a/crates/folia-omni/src/audio_cache.rs) 对有效地址复用与渐进下载的区分。本站保留单 audio、同曲请求合并、有限并发和过期地址刷新。歌单悬停 65ms、键盘焦点或点击意图可以准备地址，快速扫过会取消尚未触发的准备；节省流量和隐藏页抑制非必要准备。交互时机也参考 [instant.page](https://github.com/instantpage/instant.page/blob/ebf967327d39fc60c899794acbc90a3a6f1ac2a2/instantpage.js#L211)。

准备只请求元信息或取址 JSON，不下载整张歌单。实际有效 HTTPS 音频直连来源 CDN，需账号中转时走独立音频服务；样式切换不触发媒体请求。切换歌曲时迟到的候选不能覆盖当前选择，直连失败再使用可验证的账号备用。音源脚本仍只在服务器受限执行。

首次起播从点击计时，要求 playing 且媒体时间推进。报告冷浏览器、服务端地址缓存状态、P50/P95/最慢值及实际接收字节；三秒是目标，不把已缓存重播或页面预备好的地址当作全冷结果。平台存储、服务预算与浏览器传输分开记录。
