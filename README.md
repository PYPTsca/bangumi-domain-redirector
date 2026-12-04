<div align="center">

   <h2>Bangumi Domain Redirector</h2>
   <img alt="icon" src="./image/thinking-face.png" width="120">

  <p>把番组计划（Bangumi）官方域名重定向到你常用的镜像站，支持手动填写的和自动检测的镜像站</p>

  ![GitHub License](https://img.shields.io/github/license/PYPTsca/bangumi-domain-redirector)
  ![GitHub Release](https://img.shields.io/github/v/release/PYPTsca/bangumi-domain-redirector)

</div>

## 安装

1. 从 [Releases](https://github.com/PYPTsca/bangumi-domain-redirector/releases/) 下载扩展压缩包；
2. 在浏览器的扩展页面打开开发者模式；
3. 将压缩包拖入浏览器完成安装

## 使用

点工具栏图标：

| 控件                     | 作用                                                   |
| ------------------------ | ------------------------------------------------------ |
| 模式 / 跳转到 / 上次检测 | 当前状态；检测失败时会在下方红字显示原因               |
| 重新检测                 | 忽略缓存，立刻重新拉取镜像列表并探测                   |
| 切回自动                 | 从固定域名切回自动镜像，并立即检测一次                 |
| 固定域名 + 保存          | 填官方域名或镜像域名，切到固定域名模式（不请求 API）   |

## 功能

- **自动镜像模式**（默认）：读取 [bgm 发布页](https://bangumi.wiki/) 的
  `GET /api/v1/mirrors`，并发探测各镜像主站，按权重选中第一个可访问的并跳转。
- **固定域名模式**：始终跳到指定域名；完全不请求镜像 API，适合网络异常时手动兜底。
- 只改 host，路径、查询参数、锚点原样保留，并强制 `https`。
- 每小时自动刷新镜像可用性，浏览器启动时也刷新一次。
- 探测全部失败时**保留上一次可用的规则**，不会把用户丢回被墙的官方站。
- 状态、重新检测、模式切换都在工具栏弹窗里。

规则只匹配这 3 个官方域名，不影响其他网站。

## 工作方式

1. 拉取 `https://bangumi.wiki/api/v1/mirrors`（字段说明见 [docs/mirrors-api.md](./docs/mirrors-api.md)）。
2. 按 `weight` 从高到低取每个镜像的 `services[id="main"].hosts`，去掉 `www.` 变体与官方域名。
3. **并发**发 `HEAD https://<host>/` 探测（4 秒超时），按权重取第一个可达的；
   有任何响应就算可达，网络错误或超时才跳过。
4. 通过 `chrome.declarativeNetRequest.updateDynamicRules` 写入 3 条规则：
   把官方域名的 `main_frame` / `sub_frame` 请求用 `redirect.transform` 改写成 `https://<镜像域名>`。
5. 结果存入 `chrome.storage.local`，并用 `chrome.alarms` 每小时刷新。
6. 探测全部失败时保留上一次可用的规则；如果从未成功过，则清空规则，页面表现与未安装时一致。

首次检测（或缓存过期）时，官方站会短暂显示后跳转，这是异步探测的代价；之后按缓存直接跳转。

## 权限

| 权限                           | 原因                                                                 |
| ------------------------------ | -------------------------------------------------------------------- |
| `declarativeNetRequest`        | 写入重定向规则（只重定向，不读取请求内容）                           |
| `storage`                      | 保存模式、当前镜像、检测时间                                         |
| `alarms`                       | 每小时刷新镜像可用性                                                 |
| `host_permissions: <all_urls>` | 镜像域名由接口动态下发，无法在清单里写死；重定向目标也需要主机权限   |

扩展不注入内容脚本、不读取页面数据。若只想用固定域名，可以把 `host_permissions` 改成具体的
域名列表，并删掉自动模式相关代码。

## 本地存储

`chrome.storage.local`：

| 键                 | 说明                              |
| ------------------ | --------------------------------- |
| `mode`             | `auto`（默认）或 `fixed`          |
| `fixedHost`        | 固定域名模式下的目标域名          |
| `autoHost`         | 自动模式选中的镜像域名            |
| `autoTime`         | 选中时间，用于 6 小时缓存         |
| `checkedAt`        | 最近一次检测时间（含失败）        |
| `lastError`        | 最近一次检测失败原因，成功时清空  |
| `mirrorTotal`      | 本次参与探测的候选数量            |
| `mirrorsUpdatedAt` | 接口返回的 `meta.updatedAt`       |

## 常见问题

**跳过去要重新登录？**
镜像站和官方站是不同域名，Cookie / 登录态不共享，需要在目标域名下重新登录。

**为什么会先闪一下官方站？**
首次检测或缓存过期时要等探测结果，属于异步流程；之后同一浏览器按缓存直接跳转。

**镜像全挂了怎么办？**
扩展会保留上一次可用的镜像规则并显示错误原因；也可以点「重新检测」，或用「固定域名」手动指定一个已知可用的域名。

**支持 Firefox / Safari 吗？**
目前只提供 Chromium 版本（Chrome、Edge、Brave 等）。Firefox 的 MV3 后台形态不同，需要单独适配。

**为什么不直接把官方域名写进 hosts？**
镜像站通常没有为官方域名签发证书，改 hosts 会在 TLS 握手时报错；扩展在浏览器层重定向没有这个问题。

## 项目结构

```plain-text
bangumi-domain-redirector/
├── extension/                          # 扩展本体（加载这个目录）
│   ├── manifest.json
│   ├── background.js                   # 探测 + 写入 declarativeNetRequest 规则
│   ├── lib.mjs                         # 候选筛选、探测、规则构建
│   ├── lib.test.mjs                    # node --test 用例
│   ├── popup.html / popup.js           # 状态、模式切换、固定域名
│   └── icons/                          # 16/32/48/128 图标
├── docs/
│   ├── extension.md                    # 安装、原理、权限、限制、验收
│   └── mirrors-api.md                  # 镜像 API 摘要
├── image/
│   └── thinking-face.png               # 图标源图（420×420）
├── CHANGELOG.md
├── LICENSE
└── README.md
```

## 开发

无构建步骤，改完在 `chrome://extensions` 里点扩展的「重新加载」即可。

```bash
node --test extension/lib.test.mjs   # 逻辑测试
node --check extension/popup.js      # 语法检查（background.js 是 ESM，复制成 .mjs 再检查）
```

## 许可证与鸣谢

MIT，见 [LICENSE](./LICENSE)。

镜像数据来自 [bgm 发布页](https://bangumi.wiki/) 的公开接口。

图标来自 [VickScarlet](https://syaro.io/bgm-face/)

---

> [!WARNING]
> 镜像数据来自非官方的 bgm 发布页，与 Bangumi 官方无隶属关系。
