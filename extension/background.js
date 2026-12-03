import {
    MIRRORS_API,
    buildRedirectRules,
    collectCandidates,
    normalizeHost,
    pickReachable,
} from "./lib.mjs";

const REFRESH_ALARM = "bgm-redirector-refresh";
const REFRESH_MINUTES = 60;
const API_TIMEOUT = 8000;
const CACHE_TTL = 6 * 60 * 60 * 1000;

const DEFAULTS = {
    mode: "auto", // auto | fixed
    fixedHost: "",
    autoHost: "",
    autoTime: 0,
    checkedAt: 0,
    lastError: "",
    mirrorTotal: 0,
    mirrorsUpdatedAt: "",
};

async function getState() {
    const stored = await chrome.storage.local.get(DEFAULTS);
    return { ...DEFAULTS, ...stored };
}

async function patchState(patch) {
    await chrome.storage.local.set(patch);
    return getState();
}

// 规则只改 host，路径/查询/锚点由浏览器原样带过去
async function applyRules(host) {
    const rules = buildRedirectRules(host);
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existing.map((rule) => rule.id),
        addRules: rules,
    });
    return rules.length;
}

async function fetchMirrors() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_TIMEOUT);
    try {
        const response = await fetch(MIRRORS_API, {
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controller.signal,
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

async function refresh({ force = false } = {}) {
    const state = await getState();

    if (state.mode === "fixed") {
        await applyRules(state.fixedHost);
        return getState();
    }

    if (!force && state.autoHost && Date.now() - state.autoTime < CACHE_TTL) {
        await applyRules(state.autoHost);
        return getState();
    }

    try {
        const payload = await fetchMirrors();
        const candidates = collectCandidates(payload);
        const host = await pickReachable(candidates, { timeout: 4000 });
        if (!host) throw new Error("镜像列表里没有能访问的域名");

        await applyRules(host);
        return patchState({
            autoHost: host,
            autoTime: Date.now(),
            checkedAt: Date.now(),
            lastError: "",
            mirrorTotal: candidates.length,
            mirrorsUpdatedAt: (payload.meta && payload.meta.updatedAt) || "",
        });
    } catch (error) {
        const lastError = String((error && error.message) || error);
        await patchState({ lastError, checkedAt: Date.now() });
        // 探测失败时保留上一次可用的规则，避免直接把用户丢回被墙的官方站
        await applyRules(state.autoHost);
        return getState();
    }
}

async function switchToFixed(host) {
    const target = normalizeHost(host);
    if (!target) throw new Error("域名格式不正确，示例：bgm.lat");
    await patchState({ mode: "fixed", fixedHost: target, lastError: "" });
    await applyRules(target);
    return getState();
}

async function switchToAuto() {
    await patchState({ mode: "auto", autoTime: 0, lastError: "" });
    return refresh({ force: true });
}

function ensureAlarm() {
    chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: REFRESH_MINUTES });
}

chrome.runtime.onInstalled.addListener(() => {
    ensureAlarm();
    refresh({ force: true });
});

chrome.runtime.onStartup.addListener(() => {
    ensureAlarm();
    refresh({ force: true });
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === REFRESH_ALARM) refresh({ force: true });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
        try {
            switch (message && message.type) {
                case "status":
                    sendResponse({ ok: true, state: await getState() });
                    break;
                case "refresh":
                    sendResponse({
                        ok: true,
                        state: await refresh({ force: true }),
                    });
                    break;
                case "setFixed":
                    sendResponse({
                        ok: true,
                        state: await switchToFixed(message.host),
                    });
                    break;
                case "setAuto":
                    sendResponse({ ok: true, state: await switchToAuto() });
                    break;
                default:
                    sendResponse({ ok: false, error: "未知的请求类型" });
            }
        } catch (error) {
            sendResponse({
                ok: false,
                error: String((error && error.message) || error),
                state: await getState(),
            });
        }
    })();
    return true; // 保持消息通道，等待异步 sendResponse
});
