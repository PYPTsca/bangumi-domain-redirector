# bgm 发布页镜像 API 速查

扩展的「自动镜像模式」依赖 [bgm 发布页](https://bangumi.wiki/) 的公开镜像接口。
本文件是该接口的摘要，原始文档见 <https://bangumi.wiki/api.html>。

## 端点

| 方法 | 路径                        | 用途                                   |
| ---- | --------------------------- | -------------------------------------- |
| GET  | `/api/v1/mirrors`           | 当前可用的镜像，按权重从高到低         |
| GET  | `/api/v1/mirrors/all`       | 全部镜像，含已标记失效的条目（带 `state`） |
| GET  | `/api/v1/status`            | 仅总数与在线/离线计数，无逐条域名      |
| GET  | `/api/openapi.json`         | OpenAPI 描述，可交给代码生成器         |

- `https://bangumi.wiki` 是接口源站；扩展把它写成常量 `MIRRORS_API`。
- **不需要 token，允许跨域**。扩展在 service worker 里直接 `fetch`，靠 `host_permissions`
  绕过跨域限制；页面内 `fetch` 也能读（响应带 CORS 头）。
- 响应带弱 ETag，附带 `If-None-Match` 会得到 `304`；
  `Cache-Control: public, max-age=15, stale-while-revalidate=45`。
- 公开读接口限速约每分钟 240 次，正常使用远远够用。

## `GET /api/v1/mirrors` 响应

```json
{
  "mirrors": [
    {
      "id": "bgm-lat",
      "name": "bgm.lat",
      "url": "https://bgm.lat",
      "base": "bgm.lat",
      "weight": 1000,
      "note": "本站维护的镜像，不是官方域名。",
      "recommended": true,
      "services": [
        { "id": "main", "name": "主站", "label": null, "hosts": ["bgm.lat", "www.bgm.lat"] },
        { "id": "next", "name": "next", "label": null, "hosts": ["next.bgm.lat"] },
        { "id": "api", "name": "api", "label": null, "hosts": ["api.bgm.lat"] },
        { "id": "lain", "name": "lain", "label": "图床", "hosts": ["lain.bgm.lat"] },
        { "id": "doujin", "name": "doujin", "label": null, "hosts": ["doujin.bgm.lat"] }
      ]
    }
  ],
  "categories": [
    { "id": "main", "name": "主站", "label": null, "available": 2 },
    { "id": "next", "name": "next", "label": null, "available": 2 }
  ],
  "meta": { "total": 2, "updatedAt": "2026-11-20T04:11:08.095Z" }
}
```

### 字段

| 字段                            | 说明                                                                   |
| ------------------------------- | ---------------------------------------------------------------------- |
| `mirrors[]`                     | 一个基域名一条，不按子域拆行；子域在 `services` 里                     |
| `mirrors[].weight`              | 越大越靠前，接口已按此降序返回                                          |
| `mirrors[].recommended`         | 推荐入口为 `true`                                                      |
| `mirrors[].services[].id`       | `main`（主站，含 apex 与 www）、`next`、`api`、`lain`（图床）、`doujin` |
| `mirrors[].services[].hosts`    | 该服务可用的具体域名                                                    |
| `categories[].available`        | 该分类可用镜像数；不含官方、不含已标记离线的                             |
| `meta.total`                    | 登记的镜像基域名数量                                                    |

### `/api/v1/mirrors/all` 额外字段

每条镜像多出 `state` 与 `checkedAt`。实测 `state` 取值包括 `unknown`、`offline`
（`/api/v1/status` 的 `status` 取值是 `operational` / `degraded` / `outage` / `checking` / `empty`）。
`checkedAt` 为 `null` 表示服务器还没探测过。

> 发布页明确说明：探测在境外服务器上进行，**不代表墙内可达**，可用性要以浏览器实测为准。
> 这正是扩展在跳转前用本机 `HEAD` 请求自行探测的原因。

## 扩展如何使用这份数据

1. 取 `mirrors`，按 `weight` 降序（防御性再排一次，不依赖接口顺序）。
2. 每项只取 `services[id="main"].hosts`；没有 `main` 时退回 `base`。
3. 去掉 `www.` 变体（与 apex 同源，少探测一次）和官方域名（`bangumi.tv` / `bgm.tv` / `chii.in`）。
4. 最多取 8 个候选，**并发** `HEAD https://<host>/` 探测（单次 4 秒超时），
   按权重顺序取第一个有响应的。
5. 目标写入 `chrome.storage.local`（6 小时内复用），并用 `declarativeNetRequest` 把 3 个官方
   域名的请求改写到它；每小时刷新一次。

