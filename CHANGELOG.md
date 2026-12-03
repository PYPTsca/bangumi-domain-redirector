---Log of user-facing changes. 中文说明优先。---

## 1.0.0

首个版本

### 新增

- **网络层重定向**：用 `declarativeNetRequest` 在 DNS 解析之前把 `bangumi.tv` / `bgm.tv` /
  `chii.in`（`requestDomains` 自动覆盖 `www.`）的 `main_frame` / `sub_frame` 改写到镜像域名，
  官方域名被墙时也能跳转。只改 host，路径、查询、锚点保留，并强制 `https`。
- **自动镜像模式**（默认）：读取 bgm 发布页 `GET /api/v1/mirrors`，按 `weight` 取主站域名，
  **并发**探测后选第一个可达的；每小时 `alarms` 刷新，浏览器启动时也刷新。
- **固定域名模式**：不请求镜像 API，适合网络异常时手动兜底。
- 弹窗：显示模式 / 当前镜像 / 上次检测（含失败原因），支持重新检测、切回自动、保存固定域名。
- 探测全部失败时保留上一次可用的规则，避免把用户丢回被墙的官方站。
- 多尺寸图标（16/32/48/128），清单补齐 `short_name`、`homepage_url`、`icons`、`default_icon`。
- 逻辑抽到 `lib.mjs`，附 `node --test` 用例（候选筛选、规则构建、探测与回退、并发）。

### 移除

- 未使用的 16×16 favicon（图标改由 `image/thinking-face.png` 生成）。

### 文档

- README 重写为扩展项目说明（安装、使用、原理、权限、存储、FAQ、项目结构、开发）。
- `docs/extension.md` 说明安装、原理、权限、限制与验收步骤。
- `docs/mirrors-api.md` 更新为扩展的使用方式。
