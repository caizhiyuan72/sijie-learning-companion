import { apiFetch } from "../api.js";
import { icon } from "../art.js";

// Installed only for the local admin surface. The public build omits this module.
export function connectDialog(menu, status, initial) {
  const launch = document.createElement("button");
  launch.type = "button";
  launch.id = "openDeepSeek";
  launch.setAttribute("aria-haspopup", "dialog");
  menu.querySelector("div").prepend(launch);
  const dialog = document.createElement("dialog");
  dialog.id = "deepseek";
  dialog.setAttribute("aria-labelledby", "ds-title");
  dialog.innerHTML = `
    <div class="row">
      <h2 id="ds-title">${icon("spark")}DeepSeek 设置</h2>
      <button type="button" aria-label="关闭设置" class="close">${icon("close")}</button>
    </div>
    <p class="ds-model"></p>
    <form autocomplete="off">
      <div class="row">
        <label for="ds-key">API Key</label>
        <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer">获取密钥 ↗</a>
      </div>
      <input type="password" id="ds-key" placeholder="粘贴你的 DeepSeek API Key" autocomplete="off"
        spellcheck="false" autocapitalize="off" required maxlength="512" aria-describedby="ds-info" autofocus>
      <p id="ds-info">验证成功后，密钥仅保存在本机服务内存中。刷新网页仍可用，重启服务后清除。测试会发起一次简短的 API 请求。</p>
      <p role="status" aria-live="polite"></p>
      <button class="primary" type="submit">测试并启用</button>
      <button type="button" class="clear" hidden>清除临时密钥</button>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const key = form.querySelector("input");
  const result = form.querySelector('[role="status"]');
  const clear = form.querySelector(".clear");
  const submit = form.querySelector('[type="submit"]');
  const close = dialog.querySelector(".close");
  let pending = false;
  function update(s) {
    launch.textContent = s.configured ? "DeepSeek 设置" : "接入 DeepSeek";
    status.textContent = s.configured ? "AI 已配置" : "内置题库可用";
    const state = s.temporaryKey ? "临时密钥已启用" : s.configured ? "已使用服务端配置" : "尚未接入";
    dialog.querySelector(".ds-model").textContent = s.model + " · " + state;
    submit.textContent = s.configured ? "测试并更换密钥" : "测试并启用";
    clear.hidden = !s.temporaryKey;
  }
  update(initial);
  function open() {
    menu.open = false;
    result.textContent = "";
    dialog.showModal();
  }
  launch.onclick = open;
  close.onclick = () => dialog.close();
  dialog.oncancel = (event) => { if (pending) event.preventDefault(); };
  dialog.onclose = () => {
    form.reset();
    menu.querySelector("summary").focus();
  };
  async function change(remove) {
    if (pending) return;
    const apiKey = key.value.trim();
    if (!remove && !apiKey) return key.focus();
    pending = true;
    for (const control of [close, key, submit, clear]) control.disabled = true;
    result.className = "";
    result.textContent = remove ? "正在清除…" : "正在验证连接…";
    try {
      const s = await apiFetch("/api/ai/config", {
        method: remove ? "DELETE" : "POST",
        body: remove ? undefined : { apiKey },
        redirect: "error",
      });
      if (!s.localConfig || (!remove && !s.configured)) throw new Error();
      update(s);
      result.textContent = remove
        ? (s.configured ? "已清除临时密钥，恢复服务端配置。" : "已清除临时密钥。")
        : "连接成功。关闭设置即可开始做题。";
    } catch (error) {
      result.className = "error";
      result.textContent = error.code ? error.message : "暂时无法确认连接，请刷新后重试。";
    } finally {
      key.value = "";
      pending = false;
      for (const control of [close, key, submit, clear]) control.disabled = false;
      (result.className === "error" ? key : close).focus();
    }
  }
  form.onsubmit = (event) => { event.preventDefault(); change(false); };
  clear.onclick = () => change(true);
  const url = new URL(location.href);
  if (url.searchParams.get("settings") === "deepseek") {
    url.searchParams.delete("settings");
    history.replaceState(history.state, "", url);
    open();
  }
}
