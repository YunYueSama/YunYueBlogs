# Folia 源码参考与网页适配

参考仓库 [Techuouo520/Folia-rust](https://github.com/Techuouo520/Folia-rust)，阅读固定版本 `8ad439f92a635ad1873e3f676951f774e2a85279`。Folia 是 Rust / iced / wgpu 原生应用，本项目沿用 Next.js / React，独立实现浏览器版本，没有移植它的渲染引擎、字体资源或着色器。

## 封面墙

- [`wall.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-ui/src/wall.rs)：128 单元、8 间隔，12×8 大区块含 12 个不同长宽的槽位；四套模板组成重复墙。封面裁切填充，左上序号，底部标题/歌手，当前曲描边。只处理视口加预留区域；封面任务最多 6 个，图片按 256/512/1024 分档，解码缓存与缩略图缓存分别限制 48/32 MiB。
- [`wall_pan.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-ui/src/wall_pan.rs)：二维相机、7px 拖动阈值、速度惯性，区分鼠标滚轮和触控板。
- [`wall_hover.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-ui/src/wall_hover.rs)：每块独立的浮起与封面显现过渡，不让整个墙持续动画。
- [`album_wall.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-ui/src/album_wall.rs)：同专辑图片可拼成马赛克，重复封面可取不同细节窗口；这是专辑视图逻辑，不等同于普通歌曲网格。

本站歌单改为占满面板的混排封面墙，方块、横幅、竖幅组合，独立 CSS 密集排版；支持二维拖动、点击防误触、最多 700ms 松手惯性。仍是有限歌单，无重复曲目、无限 Canvas、专辑展开拼图。封面懒加载，常用小图 256px、列表 96px，浏览器复用同 URL 缓存；不宣称复制了原生缓存内存预算。换页签保留位置，列表视图仍按原歌单顺序。

## 歌词与背景

阅读 [`folia-visualizer/src/registry.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-visualizer/src/registry.rs) 及对应模式的布局、文字和绘制模块，九种网页场景分别实现单句浮现、错落分行、静态三句、倾斜排字、椭圆文字、核心词云、雾面显字、竖排光束与封面诗笺。设置三列静态构图预览，未选场景不运行。

[`background.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-visualizer/src/background.rs) 的五种背景对应几何、封面柔色、条纹玻璃、渐变色域与星点。本站用 CSS 和与唱片共用的当前曲封面实现，沿用三个角色主题色。雾笺与绘光是轻量适配，不包含原版字体笔画擦除、体积光或音频频谱驱动的 GPU 效果。

逐词进度取播放器媒体时钟，预编译真实词时间；只有普通 LRC 时按行估时。只更新当前句的 DOM，暂停/后台/切歌单停止动态；静态模式不运行逐词帧循环，减少动态偏好保留文字同步。换句、尺寸变化时才测量长句布局，避免逐帧读写几何。

## 加载与流量取舍

字幕位置按 [registry.rs](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-visualizer/src/registry.rs) 和 [now_playing.rs](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-ui/src/now_playing.rs) 的独立字幕布局作了网页适配。七种单句场景将原文和译文组成一组，一起居中、换句和缩放，静止逐句配对，莫奈沿当前句左边线展示译文。

背景以 [monet_background.rs](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-visualizer/src/monet_background.rs) 的封面明度三段映射、6px 柔焦和 240 秒漂移为参考。[latent.wgsl](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-visualizer/shaders/backgrounds/latent.wgsl) 则把封面色与角色色叠成网格，加有序抖动纹理。网页复用正在展示的封面，一次缩采样为六个色块与一张小纹理，用 CSS 合成动效。通用的几何图形缓缓漂移，漫游的玻璃条纹横移，莫奈的封面与色层分别以 38 秒和 16 秒运动，隐现的封面色网与抖动纹理错相移动，空的星点缓移并渐隐。切换时预览 2.4 秒，播放时持续，离屏、后台或系统开启减少动态效果时停止。

阅读 [`audio_cache.rs`](https://github.com/Techuouo520/Folia-rust/blob/8ad439f92a635ad1873e3f676951f774e2a85279/crates/folia-omni/src/audio_cache.rs) 的短前缀、地址缓存、渐进下载与邻曲预取。原生应用使用磁盘缓存，不能把其再次播放速度当作网站首次网络起播的基线。

本站只预备当前/下一首地址，不预下载整曲；节省流量或隐藏页停止预取。样式和背景切换不触发取址或媒体下载。第三方适配器只在服务器运行窄协议，验证完整 320k 后返回 HTTPS CDN；CDN 失败独立回退账号源一次。直连音频不消耗本站 CF/Vercel 音频出口，账号回退仍可能走原 Worker。既有外部 CDN、第三方取址与地区网络会影响首次速度，必须分别报告冷点击、取址耗时和实际媒体字节。

### 歌单点播的请求时机

Folia 将地址准备与音频渐进下载分开。在网页端，歌单只准备取址 JSON，鼠标稳定停留 65 毫秒或按下主键时开始查询；快速扫过卡片时取消未触发的任务。键盘焦点使用同样的停留判断，触屏滑动沿用原生手势。播放沿用同一请求和音频元素。悬停、按下与移出的时机参考了 [instant.page 源码](https://github.com/instantpage/instant.page/blob/ebf967327d39fc60c899794acbc90a3a6f1ac2a2/instantpage.js#L211)。
