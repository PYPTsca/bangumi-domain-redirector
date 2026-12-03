// 纯逻辑部分，与 chrome API 无关，便于单独测试

export const OFFICIAL_DOMAINS = ["bangumi.tv", "bgm.tv", "chii.in"];
export const MIRRORS_API = "https://bangumi.wiki/api/v1/mirrors";
export const RULE_ID_BASE = 1000;

const MAX_CANDIDATES = 8;

export function normalizeHost(input) {
    const host = String(input === null || input === undefined ? "" : input)
        .trim()
        .toLowerCase()
        .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
        .replace(/[/?#].*$/, "")
        .replace(/:\d+$/, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : "";
}

export function isOfficialHost(host) {
    return (
        OFFICIAL_DOMAINS.indexOf(
            String(host || "")
                .toLowerCase()
                .replace(/^www\./, ""),
        ) > -1
    );
}

// 接口返回的 mirrors 已按 weight 降序，这里再排一次以免依赖接口顺序。
// 主站域名在 services[id="main"].hosts 里，没有则退回 base。
export function collectCandidates(payload, limit = MAX_CANDIDATES) {
    const mirrors = (payload && payload.mirrors) || [];
    const seen = new Set();
    const candidates = [];

    mirrors
        .slice()
        .sort((a, b) => (b.weight || 0) - (a.weight || 0))
        .forEach((mirror) => {
            let hosts = [];
            (mirror.services || []).forEach((service) => {
                if (service && service.id === "main" && service.hosts) {
                    hosts = hosts.concat(service.hosts);
                }
            });
            if (!hosts.length && mirror.base) hosts = [mirror.base];

            hosts
                .map(normalizeHost)
                .filter((host) => host)
                .filter((host) => host.indexOf("www.") !== 0)
                .forEach((host) => {
                    if (seen.has(host) || isOfficialHost(host)) return;
                    seen.add(host);
                    candidates.push(host);
                });
        });

    return candidates.slice(0, limit);
}

// 只关心能否连通：有任何响应都算可达，网络错误或超时才算失败
export async function probeHost(host, timeout = 4000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        await fetch(`https://${host}/`, {
            method: "HEAD",
            mode: "no-cors",
            cache: "no-store",
            signal: controller.signal,
        });
        return true;
    } catch (error) {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

// 并发探测，然后按权重顺序取第一个可达的，避免串行等待叠加
export async function pickReachable(candidates, { timeout = 4000 } = {}) {
    if (!candidates.length) return "";
    const results = await Promise.all(
        candidates.map((host) => probeHost(host, timeout)),
    );
    for (let i = 0; i < candidates.length; i++) {
        if (results[i]) return candidates[i];
    }
    return "";
}

// 把 3 个官方域名整体改写 host，路径/查询/锚点由浏览器保留
export function buildRedirectRules(host, idBase = RULE_ID_BASE) {
    const target = normalizeHost(host);
    if (!target) return [];
    return OFFICIAL_DOMAINS.map((domain, index) => ({
        id: idBase + index,
        priority: 1,
        action: {
            type: "redirect",
            redirect: { transform: { scheme: "https", host: target } },
        },
        condition: {
            requestDomains: [domain],
            resourceTypes: ["main_frame", "sub_frame"],
        },
    }));
}
