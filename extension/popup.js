const el = (id) => document.getElementById(id);

let busy = false;

function formatTime(timestamp) {
    if (!timestamp) return "尚未检测";
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "尚未检测";
    return date.toLocaleString();
}

function render(state) {
    if (!state) return;
    el("mode").textContent = state.mode === "fixed" ? "固定域名" : "自动镜像";
    el("target").textContent =
        (state.mode === "fixed" ? state.fixedHost : state.autoHost) || "（无）";
    el("checked").textContent = formatTime(state.checkedAt);

    const error = el("error");
    if (state.lastError) {
        error.textContent = "上次检测失败：" + state.lastError;
        error.hidden = false;
    } else {
        error.hidden = true;
        error.textContent = "";
    }

    if (state.mode === "fixed" && state.fixedHost) {
        el("host").value = state.fixedHost;
    }
}

function setBusy(value) {
    busy = value;
    ["refresh", "auto", "save"].forEach((id) => {
        el(id).disabled = value;
    });
}

async function send(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response) throw new Error("扩展后台没有响应");
    if (!response.ok) {
        render(response.state);
        throw new Error(response.error || "操作失败");
    }
    render(response.state);
    return response;
}

async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
        await action();
    } catch (error) {
        const box = el("error");
        box.textContent = String((error && error.message) || error);
        box.hidden = false;
    } finally {
        setBusy(false);
    }
}

el("refresh").addEventListener("click", () =>
    run(() => send({ type: "refresh" })),
);

el("auto").addEventListener("click", () =>
    run(() => send({ type: "setAuto" })),
);

el("save").addEventListener("click", () =>
    run(() => send({ type: "setFixed", host: el("host").value.trim() })),
);

el("host").addEventListener("keydown", (event) => {
    if (event.key === "Enter") el("save").click();
});

const manifest = chrome.runtime.getManifest();
el("version").textContent = "v" + manifest.version;
if (manifest.homepage_url) {
    el("homepage").href = manifest.homepage_url;
} else {
    el("homepage").remove();
}

send({ type: "status" })
    .then(render)
    .catch((error) => {
        const box = el("error");
        box.textContent = String((error && error.message) || error);
        box.hidden = false;
    });
