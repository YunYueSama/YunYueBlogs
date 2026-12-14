# YunYueBlogs

A personal blog, music player and publishing studio in one Next.js application. Readers can browse articles, journals, projects, albums and an ACG bookshelf, switch between three character themes, and open Robin without leaving the page. The music room includes nine lyric layouts, five background modes, bilingual lyrics and a fullscreen player. Turn on playlist reordering to drag tracks into playback order. The browser remembers your queue. [Live site](https://yunyuesama.cn) · [中文](README.md)

## Run locally

Install Git and Node.js 22.12+ (22.x) or 24.x. The second repository supplies the public content, fonts and artwork used during setup.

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

Open [localhost:3000](http://localhost:3000) and follow the footer login link. On a **fresh installation**, sign in as `yunyue` with the temporary password `123456`. Enter your new password twice in the dialog and save to open the studio. Complete this locally before making the site public, since the first person to sign in with the published credentials can set the owner's password. For an installation accessible from the internet, supply a private `ADMIN_PASSWORD` before setup. You can also customize `ADMIN_USERNAME`.

Existing accounts remain active on upgrade. Run `npm run db:migrate` before rebuilding. Site settings provide an account page for changing your username or password. Both operations invalidate existing sessions. For recovery, run `npm run admin:password` on the server.

## Deployment and development

The studio has six workspaces: Overview, Writing, Music, Bookshelf, Media and Site. Lists use server pagination; editors, media pickers and Markdown previews load on demand. Articles support local drafts, version conflict resolution, page-scoped bulk changes and redirects for previous public URLs. Track metadata, source selection and lyrics save together. The public music room uses compact square cover cards and remembers bounded opacity/blur settings per background. Word highlighting requires real timing data; plain LRC remains line-synchronized.

The December 9 migrations add public author links and article redirects. Back up and verify recovery before migration. Application rollback keeps the additive fields and redirect table; never replace production data with a development database. The release staging command excludes local settings, backups, test outputs and private documentation. Local Noto Serif SC subsets retain their OFL license.

The current application lives in [apps/site](apps/site). Local installations use SQLite by default. Vercel deployments require persistent PostgreSQL. Media storage can use a local persistent directory, Vercel Blob or R2. The studio can import private LX-compatible sources and preview a track before switching providers. Supported music CDNs deliver audio directly; an optional Cloudflare relay handles account-backed playback. [Site operations](apps/site/README.md) · [Environment variables](apps/site/.env.example)

Run `npm test` in `apps/site` for unit tests. After a production build use `npm run test:e2e` for Chrome tests with an isolated database. The legacy console, Windows manager and compatibility services remain in their own directories.

## Credits and license

The player adapts interface and motion code from [Folia](https://github.com/chthollyphile/folia-major) and [Folia-rust](https://github.com/Techuouo520/Folia-rust). [Source and notices](apps/site/FOLIA-REFERENCE.md) (AGPL-3.0-only) · [Paper Shaders](https://shaders.paper.design) (Apache-2.0) · [AnimCJK](apps/site/public/nebbia/NOTICE.txt).

Visual and interaction references include [spring_blogs](https://github.com/RRTiamo/spring_blogs), [QWidgetSekai](https://github.com/Aegisir/QWidgetSekai) and [lx-music-desktop](https://github.com/lyswhut/lx-music-desktop). Project-owned content is licensed under [CC BY-NC 4.0](LICENSE). Third-party code, fonts and artwork retain their original terms. Witch on the Holy Night assets belong to TYPE-MOON and their respective rights holders. [Third-party notices](services/password-verifier/THIRD_PARTY_NOTICES.md)
