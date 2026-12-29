---
published: false
sitemap: false
---
# Ruo-Yu Guan 学术主页 · Codex 项目约定

从本仓库根目录工作。使用中文沟通，公开英文使用美式拼写。先读本文件、README.md 和 MAINTENANCE.md。尊重用户已有内容，默认只进行本地工作。不得擅自公开草稿、改动学术事实或变更发布设置。保留文件头的发布限制，正式构建不得包含本指引。

在此项目收到发布口令时，优先依据主页仓库的实际改动确定范围。涉及唱片时，先读相邻独立工程 `../cosmic-sound-archive/AGENTS.md` 及其当前状态。区分该工程与本仓库内的公开子目录 `./cosmic-sound-archive/`。若只需发布已有的已核实网页改动，无需重建独立工程。

## 发布口令与授权（2026-12-29，用户确认）

用户在当前任务中说“提交、推送、部署”或明确表达同一请求，即授权按下列步骤完成本次相关改动的核验、提交、推送、自动发布和线上复核。常规步骤无需逐项询问。仅阅读本文件、讨论发布、预览或引用这句话不触发发布。用户另有限制时以本轮要求为准。注意推送到 `master` 会自动上线。

- 唯一发布仓库为 `ruoyuguan/ruoyuguan.github.io`，目标 `origin/master`。主页、`/lab/` 和 `/cosmic-sound-archive/` 共用一次发布。只发布本任务可确认的改动。先看工作区、暂存区、未跟踪文件及未推送提交，核实分支和 `origin` 的读写地址，再 `git fetch origin master` 并比较 `HEAD`、`origin/master` 与 GitHub 实际分支。保护他人的修改和已暂存内容。
- 确认待推送的全部提交。必要时用独立工作树从最新 `master` 整合明确相关的改动。禁止全量暂存、强推、改写历史、清空工作区或自行改全局配置。没有新内容时先查是否有待推送提交、失败运行或未上线版本。已经同步且上线就核验后报告，不造空提交。仅当归属不明、冲突不能安全解决或权限确实缺失时，说明具体阻碍。

### 区分主页和唱片

- 主页正文、论文、CV、博客或仅改 Lab 展示说明，按原目录维护，不替换唱片或重算校验清单。Lab 展示数据在 `_data/lab.yml`，模板在 `_pages/lab.html`，导航在 `_data/navigation.yml`。主题维护 `_includes/styles/`，旧 `_sass/` 供查阅。保留现有模板与字体署名、隐私选择、未发布摄影和归档工具保护。
- 更新唱片时，先在独立工程确定本次版本并验证，再从经过审查的公开导出目录同步到主页仓库的 `cosmic-sound-archive/`。路径相对于唱片目录，保留子目录和大小写。按审核清单逐一处理新增、替换和撤下，核对授权、来源与文件类型。禁止整仓复制、盲目删除、符号链接、密钥、私人路径、母版、草稿、盲听材料、备份、测试记录和本地服务进入公开仓库。正式封面用 WebP。
- 唱片内的文件只要增加、删除、改名或字节变化，包括仅改文案或 CSS，都要从**已审核的公开版本**生成 `scripts/album.sha256` 并随唱片同一提交。每行小写 SHA-256、两个空格、相对路径。不能直接对未经核对的目标目录重新签名来消除错误。构建检查会同时比对源码与 `_site` 的文件集合和逐文件哈希。未来版本按实际公开清单验收，不固化历史文件数。

### 主页仓库内的发布前检查

读取 `MAINTENANCE.md`、`.github/workflows/pages.yml`、`scripts/validate_site.py`，以当前文件为准。修改报告信息时运行 `python3 -B talkmap.py`，如生成结果变化，一并提交 `talkmap/org-locations.js`。修改主页 JS 输入或依赖时重新构建并提交对应的 `assets/js/main.min.js`。变更依赖时同步 `package-lock.json` 或 `Gemfile.lock`。

在干净的待发布副本验证，避免覆盖用户本地依赖和预览。现行 CI 用 Node.js 24、Ruby 3.3、锁定的 Jekyll 4 和 Python 3。依次执行，任一步失败先诊断、修复、复测。

```sh
npm ci --ignore-scripts
npm audit --audit-level=high
npm run build:js
BUNDLE_FROZEN=true bundle install
node scripts/test_analytics_consent.mjs
python3 -B scripts/test_legacy_archives.py
python3 -B talkmap.py --check
JEKYLL_ENV=production bundle exec jekyll build --safe --trace
python3 -B scripts/validate_site.py _site
git diff --exit-code -- assets/js/main.min.js package-lock.json Gemfile.lock
```

另在浏览器检查实际改动、桌面和窄屏、导航、封面及返回。不要用 `--unpublished` 或草稿预览配置发布。不要提交 `_site/`、`_site-preview/` 或依赖目录。触及唱片时验证默认静音、三维与二维、轨道、播放连续性和混音链接。自动播放测试仅用静音或离线方式，不向设备发声。

### 推送、跟踪与交付

1. 明确列出本次文件并单独暂存，核对 `git diff --cached --check`、暂存差异、提交范围及待发布内容一致性。提交后记录完整 SHA，确认 `master` 和远端基线，再正常 `git push origin master`。其他分支和拉取请求只验证。
2. Settings → Pages 的发布源保持 **GitHub Actions**。跟踪该 SHA 的 **Academic site and Pages**，核对 **Build and verify** 和 **Publish verified artifact**。发布作业只使用检查通过的产物，若 `master` 已前进可能跳过旧提交。即使运行显示成功，也要核对 `github-pages` 环境实际成功部署的 SHA 和线上响应。
3. 逐项检查本次全部运行、每个作业完整日志和 GitHub 检查批注，区分警告、弃用、错误和普通安装说明。失败时查明原因，在授权范围内修复后重新验证并发布。临时故障可在当前 `master` 重跑完整流程。不得关闭检查或隐藏告警。回退用保留历史的修正提交。
4. 实测 `https://ruoyuguan.github.io/`、`/lab/`、`/cosmic-sound-archive/` 及本次变更页面。核实 HTTP 状态、内容、关键资源和链接。唱片更新逐项核对线上文件类型和 SHA-256。重新检查工作区、暂存区、未跟踪项、远端分支、领先与落后和未完成运行。用中文报告提交、Actions 与正式地址、验证结果、剩余警告、未测项及保留的无关改动。
