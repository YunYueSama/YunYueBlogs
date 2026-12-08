# 云月博客 · YunYueBlogs

云月博客以《魔法使之夜》的三位角色为主题，把阅读、音乐与站长创作间放在同一个 Next.js 应用中。站长可以从页脚登录，在线编辑和发布文章。[正式站](https://yunyuesama.cn) · [音乐页](https://yunyuesama.cn/music) · [English](README_en.md)

## 读者站与创作间

- **阅读**　文章、生活手记、作品、相册和 ACG 书架共用三套角色主题，导航提供一言，Robin 在当前页面内打开。
- **音乐**　封面墙、全屏播放器、九种歌词布局与五种背景可自由组合。在歌单中开启「调整顺序」即可拖动歌曲，播放队列会按新顺序播放，并保存在当前浏览器。支持原文与译文、有时间标记的逐字歌词及纯音乐提示。音乐工作台支持导入私有洛雪音源脚本、核对允许的域名、选曲试播和切换备用来源。
- **管理**　创作间提供文稿、素材、站点设置与账密管理。文章保存为草稿后可继续编辑，发布后刷新公开页面。站长可在「站点设置 → 管理账号与密码」修改登录名或密码。

## 从 GitHub 全新安装

使用 Node.js 22.12+（22.x）或 24.x、npm 和 Git。主应用位于 `apps/site`，初始化还会从独立的公开内容仓库读取文章、字体和角色素材。

```sh
git clone https://github.com/YunYueSama/YunYueBlogs.git
cd YunYueBlogs
git clone https://github.com/YunYueSama/YunYueBlog.git YunYueBlog
cd apps/site
npm ci
npm run setup
npm run build
npm start
```

打开 [本机读者站](http://localhost:3000)，点击页脚「站长登录」。空数据库按以下流程创建第一个站长账号。

1. 在本机用默认账号 `yunyue` 和初始密码 `123456` 登录。
2. 在首次登录弹窗中输入两遍自己的新密码，保存后直接进入创作间。密码至少 12 个字符，UTF-8 编码后最多 72 字节。
3. 公开默认密码允许第一个登录者设置站长密码，请在对外开放前完成这一步。直接在公网部署时，可在初始化前通过 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD` 指定私有初始账密。

升级已有站点时运行 `npm run db:migrate`，然后重新构建。迁移保留已有站长的账号、密码和启用状态。忘记密码时，在该实例的受信任环境中运行 `npm run admin:password`。它默认将生成的恢复密码写入 `prisma/data/initial-login.txt`。修改账密后，旧会话失效。

## 数据、部署与流量

本地默认使用 SQLite。Vercel 部署使用持久 PostgreSQL；正式站使用 Neon。图片可用本机持久目录、Vercel Blob 或配置好的 R2。第三方服务凭据存放在服务端环境变量中。[站点部署与运维](apps/site/README.md) · [配置示例](apps/site/.env.example)

音乐优先复用短时播放地址。同曲并发请求会合并，准备地址时不会预下载整首音频。可用 HTTPS 音源由浏览器直连音乐 CDN，酷狗账号备用可使用独立 Cloudflare 音频中转。中转会产生请求与传输用量，实际起播时间取决于上游、缓存和访客网络。[音乐实现与 Folia 参考](apps/site/FOLIA-REFERENCE.md)

## 代码与验证

| 目录 | 用途 |
| --- | --- |
| [apps/site](apps/site) | 当前读者站、创作间、API、数据库迁移与浏览器测试 |
| [apps/console/music-worker](apps/console/music-worker) | 独立音频传输服务 |
| [apps/console](apps/console) · [services/password-verifier](services/password-verifier) | 原 Cloudflare 控制台及兼容服务 |
| [my-blog-manager](my-blog-manager) | 旧版 Windows 本地管理端 |

在 `apps/site` 中运行 `npm test` 验证单元逻辑，运行 `npm run build` 后执行 `npm run test:e2e` 验证界面。端到端测试使用独立临时数据库和 Chrome。

## 参考与许可

界面与交互参考 [Folia-rust](https://github.com/Techuouo520/Folia-rust)、[spring_blogs](https://github.com/RRTiamo/spring_blogs) 和 [QWidgetSekai](https://github.com/Aegisir/QWidgetSekai)。洛雪接口参考 [lx-music-desktop](https://github.com/lyswhut/lx-music-desktop)。[第三方声明](services/password-verifier/THIRD_PARTY_NOTICES.md)

仓库自有内容遵循 [CC BY-NC 4.0](LICENSE)。第三方代码、字体、图片和游戏素材各自适用原许可。《魔法使之夜》相关权利属于 TYPE-MOON 及相关权利人。

## 云月创作间

从页脚「站长登录」进入后台。按 Ctrl / ⌘ + K 查找页面或最近文稿，按 Ctrl / ⌘ + 反斜杠收起桌面侧栏。文稿发布设置支持自动生成拼音地址和摘要。音乐工作台分为曲库管理和音源管理与搜索，曲库内拖动把手会调整站点歌单顺序。相册上传逐张显示状态，失败文件可以单独重试。
