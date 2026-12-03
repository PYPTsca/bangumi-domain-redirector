import assert from "node:assert/strict";
import test from "node:test";

import {
    MIRRORS_API,
    OFFICIAL_DOMAINS,
    buildRedirectRules,
    collectCandidates,
    normalizeHost,
    pickReachable,
    probeHost,
} from "./lib.mjs";

const PAYLOAD = {
    mirrors: [
        {
            id: "low",
            base: "low.example",
            weight: 10,
            services: [{ id: "main", hosts: ["low.example"] }],
        },
        {
            id: "high",
            base: "high.example",
            weight: 999,
            services: [
                { id: "main", hosts: ["high.example", "www.high.example"] },
                { id: "lain", hosts: ["lain.high.example"] },
            ],
        },
        {
            id: "no-main",
            base: "nomian.example",
            weight: 50,
            services: [{ id: "next", hosts: ["next.nomian.example"] }],
        },
        {
            id: "official",
            base: "bgm.tv",
            weight: 9999,
            services: [{ id: "main", hosts: ["bgm.tv"] }],
        },
    ],
};

function mockFetch(handler) {
    const original = globalThis.fetch;
    globalThis.fetch = handler;
    return () => {
        globalThis.fetch = original;
    };
}

test("接口地址指向 bgm 发布页", () => {
    assert.equal(MIRRORS_API, "https://bangumi.wiki/api/v1/mirrors");
});

test("候选域名按权重排序，只取 main，去掉 www 与官方域名", () => {
    assert.deepEqual(collectCandidates(PAYLOAD), [
        "high.example",
        "nomian.example",
        "low.example",
    ]);
});

test("空响应不抛错", () => {
    assert.deepEqual(collectCandidates({}), []);
    assert.deepEqual(collectCandidates(null), []);
});

test("规则覆盖所有官方域名并改写 host", () => {
    const rules = buildRedirectRules("https://Bgm.Lat/path");
    assert.equal(rules.length, OFFICIAL_DOMAINS.length);
    assert.deepEqual(
        rules.map((rule) => rule.condition.requestDomains[0]),
        OFFICIAL_DOMAINS,
    );
    assert.deepEqual(rules[0].action, {
        type: "redirect",
        redirect: { transform: { scheme: "https", host: "bgm.lat" } },
    });
    assert.deepEqual(rules[0].condition.resourceTypes, [
        "main_frame",
        "sub_frame",
    ]);
    assert.equal(new Set(rules.map((rule) => rule.id)).size, rules.length);
});

test("非法域名不产生规则", () => {
    assert.deepEqual(buildRedirectRules("not a host"), []);
    assert.deepEqual(buildRedirectRules(""), []);
});

test("normalizeHost 处理协议、端口与路径", () => {
    assert.equal(normalizeHost("https://bgm.lat/x?y=1"), "bgm.lat");
    assert.equal(normalizeHost("bgm.lat:8080"), "bgm.lat");
    assert.equal(normalizeHost("  "), "");
});

test("probeHost 以 HEAD 请求探测，异常视为不可达", async () => {
    const seen = [];
    const restore = mockFetch(async (url, init) => {
        seen.push([url, init.method]);
        if (new URL(url).hostname === "down.example")
            throw new Error("blocked");
        return { ok: true, status: 200 };
    });
    try {
        assert.equal(await probeHost("up.example"), true);
        assert.equal(await probeHost("down.example"), false);
        assert.deepEqual(seen[0], ["https://up.example/", "HEAD"]);
    } finally {
        restore();
    }
});

test("pickReachable 跳过不可达项并按权重取第一个可达", async () => {
    const restore = mockFetch(async (url) => {
        const host = new URL(url).hostname;
        if (host !== "low.example") throw new Error("blocked");
        return { ok: true, status: 200 };
    });
    try {
        assert.equal(
            await pickReachable(collectCandidates(PAYLOAD)),
            "low.example",
        );
        assert.equal(await pickReachable([]), "");
    } finally {
        restore();
    }
});

test("全部不可达时返回空字符串", async () => {
    const restore = mockFetch(async () => {
        throw new Error("blocked");
    });
    try {
        assert.equal(await pickReachable(["a.example", "b.example"]), "");
    } finally {
        restore();
    }
});

test("探测并发执行，不随候选数量线性叠加", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const restore = mockFetch(async () => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight--;
        throw new Error("blocked");
    });
    try {
        await pickReachable(["a.example", "b.example", "c.example"]);
        assert.equal(maxInFlight, 3);
    } finally {
        restore();
    }
});
