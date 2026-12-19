# 喻山一碗 · 实现说明

本文说明代码怎么组织、每个模块负责什么、数据存在哪里。部署方式见根目录 [README.md](../README.md)，产品设计见 [product/README.md](../product/README.md)。

## 技术选型

**零依赖、零构建。** 前端是原生 HTML + CSS + ES Modules，服务端是 Node.js 内置模块（`node:http`、`node:sqlite`、`node:fs`）。`package.json` 没有 `dependencies`，也没有任何打包配置 —— `src/` 里的文件就是浏览器直接加载的文件，改完刷新即生效。

选这套的理由：

- **部署只需要 Node 22.13+。** 没有 `npm install` 这一步，也没有构建产物需要同步。
- **前端没有框架。** 页面状态不多，hash 路由 + 模板字符串渲染够用，省掉运行时体积。
- **数据库用 Node 内置的 `node:sqlite`。** 避免引入 better-sqlite3 这类需要编译的原生模块。

## 目录结构

```
src/
├── *.html              三个页面：index（地图）、discover（发现）、journal（饭卡）
├── *.js                前端模块（19 个，约 5000 行）
├── *.css               样式（7 个，约 2600 行）
├── *.json              随仓库提供的数据（菜单、地图几何）
├── assets/             图片素材（1630 个文件，43 MB）
├── server/             服务端（8 个 .mjs，约 1400 行）
├── drizzle/            数据库迁移（4 个 .sql）
└── 启动喻山一碗.command  macOS 双击启动
```

`src/` 里的所有文件都是源码，没有编译产物。服务端和前端共处一层，因为有 3 个模块被两边同时 import（见下文「前后端共享代码」）。

## 前端模块

按体量从大到小，标注每个模块的职责。

| 模块 | 行数 | 职责 |
| --- | ---: | --- |
| `campus.js` | 1006 | 校园地图页主逻辑：食堂详情、步行导览、菜品弹窗、饭签 |
| `campus-map.js` | 845 | 自绘 Canvas 地图：投影、缩放拖拽、图钉、路线动画 |
| `dialogs.js` | 726 | 各类弹窗：登录注册、发帖、菜品评价、菜单纠错 |
| `journal.js` | 471 | 饭卡页：用餐记录、搜索筛选、CSV 导出、海报 |
| `dining-directory.js` | 369 | 发现页：校内餐饮 / 周边餐馆 / 美食榜单 / 我的收藏 |
| `app.js` | 346 | 发现页入口：hash 路由、搜索、收藏同步 |
| `data.js` | 264 | 社区帖子种子数据与分类常量 |
| `site-header.js` | 168 | 三页共用的页头、导航、登录弹窗 |
| `journal-reward.js` | 140 | 积分反馈动效：进度条填充、数字滚动、飘字、徽章翻转 |
| `journal-poster.js` | 127 | Canvas 绘制饭卡海报 |
| `journal-emblems.js` | 125 | 5 枚称号徽章（SVG） |
| `dining-empties.js` | 102 | 榜单空态插画（SVG） |
| `menu-data.js` | 88 | 菜单加载、价格格式化、预算筛选 |
| `favorites.js` | 74 | 收藏读写与跨标签页同步 |
| `journal-rules.js` | 47 | 积分与称号规则（前后端共用） |
| `dining-medals.js` | 45 | 榜单前三名奖牌（SVG） |
| `dining-places.js` | 44 | 周边餐馆与商圈数据 |
| `dish-activity.js` | 23 | 菜品浏览/收藏行为上报 |
| `journal-client.js` | 19 | 饭卡 API 请求封装 |

### 路由

前端用 hash 路由，不做 History API —— 静态文件直接由 Node 提供，不需要服务端改写路径。

| hash | 页面 |
| --- | --- |
| `#map` / 空 | 校园地图 |
| `#discover` | 发现美食 · 校内餐饮 |
| `#nearby` | 发现美食 · 周边餐馆 |
| `#ranking` | 发现美食 · 美食榜单 |
| `#saved` | 发现美食 · 我的收藏 |
| `#canteen/{hallId}` | 食堂详情 |
| `#canteen/{hallId}/dish/{dishId}` | 菜品详情 |

### 前后端共享代码

三个模块被前端和 `src/server/` 同时 import，改动时要注意两边都受影响：

- `data.js` — 分类常量、社区种子帖子（`src/server/api.mjs` 用）
- `menu-data.js` — 基础菜单（`src/server/dishes.mjs` 用）
- `journal-rules.js` — 积分与称号规则（`src/server/journal.mjs` 用）

这是零构建带来的直接结果：没有中间层可以复制一份给服务端，所以同一份文件必须同时能在浏览器和 Node 里跑。约束是**这些文件不能 import 任何 DOM 相关的东西**。

## 服务端

| 模块 | 行数 | 职责 |
| --- | ---: | --- |
| `api.mjs` | 301 | 社区帖子、评论、点赞、每日投票 |
| `campus-api.mjs` | 257 | 校区 API 总入口：会话、菜单、榜单、饭卡路由分发 |
| `dishes.mjs` | 247 | 菜品评价、菜单纠错、榜单算法 |
| `local.mjs` | 208 | HTTP 服务、静态文件、数据库初始化、迁移 |
| `journal.mjs` | 155 | 饭卡：记录用餐、积分结算、称号升级 |
| `import-menu.mjs` | 145 | 导入窗口价牌清单（命令行） |
| `review-menu.mjs` | 53 | 处理菜单纠错反馈（命令行） |
| `campus-model.mjs` | 19 | 食堂 ID 白名单、图片类型校验 |

### API 端点

| 端点 | 说明 |
| --- | --- |
| `GET /api/campus/session` | 当前登录账号 |
| `POST /api/campus/register`、`/api/campus/login`、`/api/campus/logout` | 账号注册及会话管理 |
| `GET /api/campus/menu/{hallId}` | 食堂菜品目录数据 |
| `GET\|POST /api/campus/posts/{hallId}` | 读取或发布食堂笔记 |
| `GET /api/campus/menu-updates` | 已核实的菜单变更 |
| `GET /api/campus/rankings` | 热度榜 / 口碑榜 |
| `GET\|POST /api/campus/dish-reviews/{id}` | 菜品评价 |
| `POST /api/campus/dish-activity/{id}` | 上报浏览 / 收藏 |
| `GET\|POST /api/campus/journal[/{action}]` | 饭卡记录与统计 |
| `GET /api/feed` | 社区帖子、评论和互动聚合数据 |
| `POST /api/posts`、`/api/comments`、`/api/reactions`、`/api/vote` | 发布帖子、评论、互动与每日投票 |

### 安全边界

- 静态文件路径做前缀校验（`local.mjs` 的 `fullPath.startsWith(...)`），防止 `../` 越权读取。
- 校园 API 的 POST 请求校验 `Origin` 和 `Sec-Fetch-Site`，要求从站点的 HTTP 同源页面发起。
- 服务默认只监听 `127.0.0.1`，不对外暴露。

## 数据

### 随仓库提供（只读）

| 文件 | 大小 | 内容 |
| --- | ---: | --- |
| `campus-verified-menus.json` | 900 KB | 1874 条菜品，来自团队实地拍摄的 98 张去重价牌，覆盖 10 个食堂 |
| `campus-menu.json` | 60 KB | 16 个食堂、72 条公开资料菜品，以及待定位线索 |
| `campus-geo.json` | 433 KB | 地图几何：建筑、主路、街道、步道、图钉坐标 |

菜单共 1906 道、11 个类别。地图是自绘 Canvas，数据源 OpenStreetMap（页面已有 ODbL 署名）。

缺价条目的补录价格通过 `referencePrice` 和 `referenceUnit` 存储。菜单优先采用原有价格或核实后的更新，缺价时使用补录值。预算筛选只纳入能换算成单份总价的正餐。

### 运行时生成（不进仓库）

`.local-food/` 在项目根目录（不在 `src/` 内），首次运行自动建库：

- `food.sqlite` — 账号、帖子、评价、榜单记录、用餐记录
- `food-photos/` — 用户上传的实拍与价牌照片

设置 `FOOD_DATA_DIR` 可以换位置。

### 数据库迁移

`src/drizzle/` 下 4 个 SQL 文件按编号顺序执行：

| 文件 | 内容 |
| --- | --- |
| `0000_food.sql` | 社区：帖子、评论、反应、每日投票 |
| `0001_campus.sql` | 校区：账号、会话、食堂、菜品、菜单条目 |
| `0002_dishes.sql` | 菜品行为：浏览、收藏、评价、纠错 |
| `0003_journal.sql` | 饭卡：用餐记录、发现标记 |

`local.mjs` 启动时自动应用未执行的迁移。

## 设计系统

CSS 自定义属性定义在 `src/site.css` 的 `:root`，全站共用。

| 类别 | 取值 |
| --- | --- |
| 品牌色 | 墨绿 `#183d32`、柿红 `#a7432a`、米纸 `#f6f6ec` |
| 柿红语义 | `--accent-price`（价格）、`--accent-rank`（榜首） |
| 字号 | 六档，辅助文字不低于 12px |
| 圆角 | 四档 6 / 10 / 14 / 20px |
| 边框 | 三档 soft / mid / strong |
| 阴影 | 卡片、浮层各一档 |
| 字体 | 正文 PingFang SC，标题 Source Han Serif SC |

**手绘风 SVG 插画**统一用同一套色：墨绿 `#233e32`、柿红 `#a7432a`、金 `#d9a04e`、米纸 `#fbf6e8`、叶绿 `#4a7a5c`。涉及 `journal-emblems.js`（称号徽章）、`dining-empties.js`（空态）、`dining-medals.js`（奖牌）、`assets/mark.svg`（logo）。

### 动效

- 全站动效都尊重 `prefers-reduced-motion: reduce`。
- 积分反馈用 Web Animations API 和 `requestAnimationFrame` 手动插值，不用 CSS 动画 —— 进度条是 `<progress>` 元素，无法对填充部分做 `transform`，只能插值 `value` 属性。

## 收藏机制

收藏存在 `localStorage`，键名格式 `hust-food-directory-bookmarks:{type}:{id}`，`type` 是 `dish` / `hall` / `place`。用 `storage` 事件做跨标签页同步，所以同一浏览器的多个标签页会同步收藏状态。

账号数据和浏览器收藏是**两套独立存储**：收藏不需要登录，换浏览器就看不到。

## 已知约束

- **单机部署。** SQLite 使用 WAL，写事务串行执行。演示按一个 Node 进程和一个持久化数据目录部署。
- **上传大小。** 服务端在读取 JSON 请求时校验各入口的请求体上限，图片另有格式和大小校验。
- **榜单需要数据积累。** 热度榜要 3 个不同 visitor、口碑榜要 5 条评价才上榜，新库初始是空态（有专门的空态插画和引导）。
