# 云月博客 · YunYueBlogs

云月博客以《魔法使之夜》的三位角色为主题，把阅读、音乐与站长创作间放在同一个 Next.js 应用中。站长可以从页脚登录，在线编辑和发布文章。[正式站](https://yunyuesama.cn) · [音乐页](https://yunyuesama.cn/music) · [English](README_en.md)

## 读者站与创作间

- **阅读**　文章、生活手记、作品、相册和 ACG 书架共用三套角色主题，导航提供一言，Robin 在当前页面内打开。
- **音乐**　小方封面歌单、全屏播放器、九种歌词布局与五种背景可自由组合，背景浓度与模糊度分别记忆。开启「调整顺序」即可拖动歌曲，顺序保存在当前浏览器。真实逐词时间驱动高亮，普通 LRC 逐行同步，原译文配对，器乐显示“纯音乐”。音乐工作台支持导入私有洛雪音源文件、选曲试播和账号回退。
- **管理**　六工作区为工作台、创作、音乐、书架、素材、站点。列表分页，编辑器与素材按需读取；文章支持本地预览、草稿恢复、版本冲突比对、本页批量操作和旧地址跳转。资料、歌词与音源一次保存。站点内可管理公开资料、主题与账密。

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

音乐优先复用短时播放地址。同曲并发请求会合并，准备地址时不会预下载整首音频。可用 HTTPS 音源由浏览器直连音乐 CDN，酷狗账号备用可使用独立 Cloudflare 音频中转。中转会产生请求与传输用量，实际起播时间取决于上游、缓存和访客网络。

配置酷狗账号后，网站会在取址仅返回试听时核实并领取当日免费权益，普通会员奖励会尝试正常升级为 SVIP；不代替官方 App 的额外资格要求。只有领取记录和有效 SVIP 均确认才显示续领完成。音源管理页可查看到期时间并手动复核。受理成功但权益未生效、超时结果未知时只继续查验，不重复提交；平台明确拒绝后，可由站长在该页面重新核实，或到官方 App 完成所需操作。

Vercel 部署需设置服务端随机 `CRON_SECRET`，`vercel.json` 安排每日北京时间 00:10 的续领任务（平台可能延迟执行）；配置账号但未设置此密钥时仍有播放时恢复。自托管可用自己的每日调度器携带 `Authorization: Bearer <CRON_SECRET>` 调用 `/api/cron/music-membership`。免费领取/升级不保证平台始终授予 SVIP。每个账号每天的查验结果、提交状态和短期执行锁保存在 `KugouMembership`，不保存 Cookie，记录保留供核对。发布此功能前执行 `npm run db:migrate`；回退应用保留该兼容表即可，无需删除权益记录。

## 代码与验证

| 目录 | 用途 |
| --- | --- |
| [apps/site](apps/site) | 当前读者站、创作间、API、数据库迁移与浏览器测试 |
| [apps/console/music-worker](apps/console/music-worker) | 独立音频传输服务 |
| [apps/console](apps/console) · [services/password-verifier](services/password-verifier) | 原 Cloudflare 控制台及兼容服务 |
| [my-blog-manager](my-blog-manager) | 旧版 Windows 本地管理端 |

在 `apps/site` 中运行 `npm test` 验证单元逻辑，运行 `npm run build` 后执行 `npm run test:e2e` 验证界面。端到端测试使用独立临时数据库和 Chrome。

## 参考与许可

播放器部分界面与动效移植自 [Folia](https://github.com/chthollyphile/folia-major) 和 [Folia-rust](https://github.com/Techuouo520/Folia-rust)。[适配源码与许可](apps/site/FOLIA-REFERENCE.md)（AGPL-3.0-only） · [Paper Shaders](https://shaders.paper.design)（Apache-2.0） · [AnimCJK](apps/site/public/nebbia/NOTICE.txt)。

界面与交互参考 [spring_blogs](https://github.com/RRTiamo/spring_blogs) 和 [QWidgetSekai](https://github.com/Aegisir/QWidgetSekai)。洛雪接口参考 [lx-music-desktop](https://github.com/lyswhut/lx-music-desktop)。[第三方声明](services/password-verifier/THIRD_PARTY_NOTICES.md)

首页冬日书房为生成插画。雪夜亮灯和熄灯、藏书室、斜阳客厅、暖灯客厅、阳光房及冬日后院取自[熱帯整理的久远寺邸场景视频](https://www.bilibili.com/video/BV1zL4y1x7g6/)，用于对应页面的插图。角色主题参考 [2022 年全语音版](https://typemoon.com/products/mahoyo/)与 Steam 版。

仓库自有内容遵循 [CC BY-NC 4.0](LICENSE)。第三方代码、字体、图片和游戏素材各自适用原许可。《魔法使之夜》相关权利属于 TYPE-MOON 及相关权利人。

## 云月创作间

点击页脚「站长登录」，在新标签页打开后台。桌面侧栏显示当前工作区的子菜单，手机上点击左上角打开导航。按 Ctrl / ⌘ + K 查找页面或最近文稿，按 Ctrl / ⌘ + S 保存文章。

- 工作台可以续写最近的草稿，直接写手记或上传图片。创作区集中管理文稿、手记和项目。编辑文章时可以切换写作、双栏和预览，发布设置支持自动生成拼音地址和摘要。
- 在「作品项目」填写公开仓库链接，点击「从 GitHub 填写资料」补全空白项。已有内容仅在点击替换后更新，保存后才会公开。后台缓存 GitHub 接口成功返回的资料 15 分钟。接口限流时会尝试从公开仓库页面读取项目名和介绍，保留原技术栈。
- 在「音乐 → 曲库」里按曲名、歌手和上架状态筛选，点选一首后编辑资料或歌词。后台排序调整全站默认顺序，读者的个人排序保持不变。
- 在「音乐 → 音源管理」里选择音源，再从该音源支持的曲库中搜索、试听和加入歌单。星海和多曲库洛雪文件可选酷狗、网易云、QQ 音乐、酷我、咪咕，实际列表以文件声明为准。导入私有文件时只授权取址必需的 HTTPS 域名。点击文件行可独立试播或设为首选。已有曲目指定的音源优先于站点首选，备用账号可在「前台播放策略」调整。
- 素材库支持上传、复制地址、查询引用和回收站恢复。删除前检查站内引用，保留原文件和链接。相册可单独管理、排序、设封面和移动照片。
- 在「图床」配置云月图床上传凭据并启用。默认沿用部署存储，切换后只影响新图片。升级前请按[站点升级说明](apps/site/README.md#升级发布与恢复)执行数据库迁移。
- 手记、项目、相册、曲目和站点设置支持 Ctrl / ⌘ + S 保存。书架可筛选未配置封面的条目。站点设置按分组保存，账号与密码单独管理。
