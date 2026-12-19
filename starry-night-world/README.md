# 走进星月夜

受梵高《星月夜》启发的 TypeScript / Three.js 交互式 3D 作品。独立程序化再创作。

浏览器操作：拖动环顾、滚轮靠近，支持自动飞行、自由漫游、暂停、环境音、全屏和 PNG 截图。自由漫游使用 WASD 移动，Q/E 升降，Shift 加速。手机支持拖动、双指缩放与方向按钮。

`dist/` 是完整静态网站。用任意静态服务器提供该目录，例如 `python -m http.server 5189 --directory dist`，然后打开 http://localhost:5189。所有运行时资源都在本地，无外部 CDN 请求。

## 构建与运行

安装 Node.js 后执行：

    npm ci
    npm run build
    npm start

打开终端中显示的本地地址。TypeScript 源码位于 src/main.ts。网页可直接从 dist/ 部署。

项目代码采用 MIT 许可。随项目分发的 Three.js r170 保留上游 MIT 许可，见 THIRD-PARTY-LICENSES.txt。
