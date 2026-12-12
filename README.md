# 喻山一碗

华中科技大学珞喻路主校区的校园美食指南。可以在校园地图上找食堂、按预算查菜单、看同学评价、抽饭签，再把吃过的饭记进自己的饭卡。

零依赖、零构建：只需要 Node.js，不需要 `npm install`。

## 演示视频

[观看或下载「喻山一碗」演示（43 秒，1080p MP4）](product/demo.mp4)。视频依次展示校园地图、预算筛选、喻园饭签、榜单和饭卡。

项目材料见 [实现说明](src/README.md)、[产品需求文档（PRD）](product/README.md)和[用户流程图](product/user-flow.svg)。

## 快速开始

需要 **Node.js 22.13 或更新版本**（用到内置的 `node:sqlite`）。

```bash
git clone https://github.com/fuyoupeng2007/yushan-yiwan.git
cd yushan-yiwan
npm run dev
```

打开 <http://127.0.0.1:4173/>。按 Ctrl+C 停止。

macOS 也可以双击 `src/启动喻山一碗.command`。

也可以在 GitHub 通过 **Code → Download ZIP** 下载，解压后在项目根目录运行 `npm run dev`。

| 入口 | 本地地址 |
| --- | --- |
| 校园地图、食堂与步行路线 | [校园实图](http://127.0.0.1:4173/) |
| 搜菜、周边餐馆、榜单和收藏 | [发现美食](http://127.0.0.1:4173/discover.html#discover) |
| 今日四餐、历史记录和海报 | [我的饭卡](http://127.0.0.1:4173/journal.html) |

## 目录结构

```
├── README.md          本文件：如何部署
├── package.json       脚本入口（无依赖）
├── product/           PRD、用户流程图和演示视频
└── src/               全部源码
    ├── README.md      实现说明
    ├── *.html         三个页面
    ├── *.js *.css     前端模块与样式
    ├── *.json         菜单与地图数据
    ├── assets/        图片素材
    ├── server/        服务端
    └── drizzle/       数据库迁移
```

`src/` 里的文件就是浏览器直接加载的文件 —— 这个项目没有构建步骤，改完刷新即生效。

## 部署

### 环境要求

| 项目 | 要求 |
| --- | --- |
| Node.js | 22.13+（内置 `node:sqlite`） |
| 依赖 | 无 |
| 数据库 | SQLite，首次运行自动创建 |
| 磁盘 | 约 50 MB（含 43 MB 素材），用户上传的图片另计 |

### 启动

```bash
npm run dev
```

端口被占用时，macOS 或 Linux 可以运行 `PORT=4180 npm run dev`，PowerShell 可以先运行 `$env:PORT = '4180'` 再启动，随后把预览地址的端口换为 4180。

Linux 上需要长期运行时，可以用 systemd 托管。以下示例假设项目放在 `/srv/yushan-yiwan`，且 Node.js 22.13+ 安装在 `/usr/bin/node`。服务账号需要有项目读取权限，以及 `/var/lib/yushan` 的读写权限。

```bash
# systemd 示例：/etc/systemd/system/yushan.service
[Unit]
Description=喻山一碗
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/srv/yushan-yiwan
Environment=PORT=4173
Environment=FOOD_HOST=127.0.0.1
Environment=FOOD_DATA_DIR=/var/lib/yushan
ExecStart=/usr/bin/node src/server/local.mjs
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

将配置存为 `/etc/systemd/system/yushan.service` 后执行：

```bash
sudo install -d -o www-data -g www-data -m 750 /var/lib/yushan
sudo systemctl daemon-reload
sudo systemctl enable --now yushan
curl -fsS http://127.0.0.1:4173/api/campus/session
```

空会话应返回 `{"user":null}`。启动失败时，用 `journalctl -u yushan -n 50` 查看日志。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `4173` | 监听端口 |
| `FOOD_HOST` | `127.0.0.1` | 监听地址 |
| `FOOD_DATA_DIR` | `<项目根>/.local-food` | 数据库与上传图片的存放目录 |

### 从另一台电脑访问演示

服务默认绑定回环地址。评审在另一台电脑上访问 Linux 演示机时，可以通过 SSH 把服务转发到自己电脑的回环地址，再打开同一个本地预览链接。

```bash
ssh -N -L 4173:127.0.0.1:4173 user@demo-host
```

完整演示需要运行 Node 服务来提供账号、评价、榜单和饭卡 API。当前同源校验以 HTTP 为准，适用本地和 SSH 转发演示。部署到公网 HTTPS 前需要适配代理后的来源校验和会话 Cookie。

### 数据备份

运行时数据全部在 `FOOD_DATA_DIR`（默认 `.local-food/`）：

| 内容 | 位置 |
| --- | --- |
| 账号、帖子、评价、榜单记录、用餐记录 | `food.sqlite` |
| 用户上传的实拍与价牌照片 | `food-photos/` |

备份就是复制这个目录。SQLite 开启了 WAL，**备份时建议先停服务**，否则 `food.sqlite-wal` 里可能有未落盘的数据：

```bash
systemctl stop yushan
tar czf yushan-data-$(date +%F).tar.gz /var/lib/yushan
systemctl start yushan
```

### 升级

```bash
git pull
systemctl restart yushan
```

数据库迁移在启动时自动应用，不需要手动执行。

## 维护命令

这两个命令都读写同一个 `FOOD_DATA_DIR`，如果服务设了环境变量，命令也要设成一样的。

### 处理菜单纠错反馈

用户在菜品详情页反馈涨价、换窗口或「现场没看见」，可以附价牌照片。维护者核实后处理：

```bash
npm run menu-review -- list                      # 查看待处理反馈
npm run menu-review -- photo <编号> <保存路径>    # 取出附图
npm run menu-review -- approve <编号>             # 核实通过，价格/窗口会同步到全站
npm run menu-review -- reject <编号>              # 驳回
```

### 导入窗口价牌

每张原始菜单照片配一个 JSON 清单，`hallId` 可从 `src/campus-menu.json` 查询：

```json
{
  "hallId": "yunyuan",
  "image": "./韵苑一楼.jpg",
  "capturedAt": "2026-12-08",
  "source": "现场窗口菜单",
  "entries": [
    {
      "entryId": "window-1-row-1",
      "dishName": "牛肉拉面",
      "floor": "一楼",
      "window": "拉面窗口",
      "meal": "早餐",
      "category": "粉面与馄饨",
      "unit": "碗",
      "price": 9,
      "region": "图片左上方第 1 行",
      "status": "draft"
    }
  ]
}
```

```bash
npm run import-menu -- path/to/manifest.json
```

核对菜名、规格和价格后把 `status` 改成 `verified`，用相同的 `entryId` 重新导入即可更新。相同照片和记录会去重，命令会输出新增、更新和复核的数量。

## 功能概览

### 校园地图

- **校园实图。** 缩放、拖动或查看全景，按东、中、西区筛选食堂，搜索食堂或地标。位置或归属待核的信息单独列出。
- **从这里找餐。** 选校园地标或点「我在这」，加预算上限，按实际步道距离看附近食堂和可选菜品。
- **步行导览。** 切换起点，暂停、继续和重播步道动画，也可以打开高德步行导航。底图随项目提供，启动后可离线查看。

### 菜单与饭签

- **窗口菜单。** 食堂页按餐段、楼层、类别和预算筛选，支持搜索菜名或窗口。优先显示同学实拍，其次是有明确标识的 AI 示意图。
- **预算筛选。** 按可估算总价的正餐筛选。少量缺价菜品按西区同类菜价补录，实际价格以窗口为准。称重、起价和仅有历史价格的记录不参与。
- **喻园饭签。** 按片区、食堂、品类和预算挑候选，饮品、小食和配菜可手动加入。抽中后可看详情、收藏、打开路线或记入用餐。

### 发现、榜单和社区

| 入口 | 功能 |
| --- | --- |
| 校内餐饮 | 浏览各片区食堂和校内店铺，搜索菜名、食堂或窗口 |
| 周边餐馆 | 浏览商圈与门店，打开地图搜索和资料来源 |
| 美食榜单 | 热度榜、口碑榜、新生指南，点菜名进入对应窗口 |
| 我的收藏 | 收藏食堂、菜品、餐馆和帖子。菜品、食堂与餐馆收藏在同一浏览器的标签页间同步 |
| 同学饭单 | 发布带照片、菜名、位置、价格与评分的探店分享，也可以点赞、收藏和评论 |
| 食堂笔记 | 登录后可在食堂页发布图文笔记或短评，查看带来源链接的探店摘要 |
| 菜品评价 | 回答「还会再点吗」，可附短评和实拍，每道菜每账号一票 |

**热度榜**按近 7 天的独立浏览加三倍新增收藏排序，至少 3 个不同浏览器参与才上榜。
**口碑榜**用近 90 天的「还会再点吗」回答，至少 5 位同学评价才上榜，并按评价人数向全站平均校正。

### 我的饭卡

登录后可以从菜品详情、饭签结果或饭卡页记录用餐。今日四餐可直接选餐段补记，同一天同一餐段记多道菜只算一顿。

| 行为 | 积分 |
| --- | ---: |
| 记录一顿 | 10 |
| 首次吃到一种新类别（「其他」除外） | 15 |
| 首次标记一道菜单菜品为发现 | 8 |

称号依次为东九冲饭选手（0 分）、窗口熟面孔（35 分）、紫菘食堂向导（100 分）、光谷饭局发起人（200 分）、华科干饭活地图（350 分）。

饭卡可以按日期、菜名、地点、类别和餐段查找记录，也可以编辑或移除记录。称号册会显示积分来源和升级进度。可以生成最近 7 天或 30 天的 PNG 海报（默认隐藏昵称），通过支持系统分享的浏览器分享，也可以复制摘要或导出全部用餐记录为 CSV。

## 数据来源

- 食堂身份、楼层和校内地标参考[华科总务后勤处食堂服务](https://hq.hust.edu.cn/ysfw/stfw.htm)和[学校迎新网](https://freshman.hust.edu.cn/yjsszyxw/rxgl/xncydh.htm)。
- 底图使用有署名的 OpenStreetMap 数据（页面已有 ODbL 署名）。
- `src/campus-verified-menus.json` 收录来自团队 98 张去重价牌的菜单记录，覆盖 10 个食堂。
- 运行所需的 Logo、菜单菜图和社区示例配图随 [src/assets/](src/assets/) 提供。菜品详情优先展示同学实拍，示意图会标注「AI 示意图」。账号、数据库和用户上传图片由运行环境独立保存。

菜单标价、供应和可走的食堂入口以现场为准。

## 演示顺序

1. 在校园实图选择「紫菘门」和「10 元以内」，看附近食堂，再点「步行去这里」。
2. 在「发现美食」搜索「牛肉水饺」，查看东三窗口的价格、图片和评价。
3. 用「今天吃什么」抽一签，从结果打开菜品或记入用餐。
4. 登录后打卡并标记一道发现，在「我的饭卡」查看今日四餐、积分和称号，再生成海报。

## 文档

- [实现说明](src/README.md) — 模块划分、数据结构、设计系统
- [产品文档](product/README.md) — PRD、用户流程图
