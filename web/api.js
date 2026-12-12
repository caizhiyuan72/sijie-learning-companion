const PLAYER_ID_KEY = "sijie_v2_player_id";
const fallback =
  "lab-" +
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join("");
export function getPlayerId() {
  try {
    const id = localStorage.getItem(PLAYER_ID_KEY) || fallback;
    localStorage.setItem(PLAYER_ID_KEY, id);
    return id;
  } catch {
    return fallback;
  }
}
export const post = (key, body = {}, options = {}) =>
  apiFetch("/api/session/" + key, { ...options, method: "POST", body: { ...body, playerId: getPlayerId() } });
export async function apiFetch(path, options = {}) {
  const headers = {
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(path, {
    ...options,
    headers,
    ...(options.body !== undefined && typeof options.body !== "string"
      ? { body: JSON.stringify(options.body) }
      : {}),
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const err = new Error((data && data.error) || `请求失败（${res.status}）`);
    err.status = res.status;
    err.code = data?.code || "REQUEST_FAILED";
    throw err;
  }
  return data;
}

let toastTimer = null;
export function showToast(message, isError = false) {
  const el = document.getElementById("v2Toast");
  if (!el) return;
  el.hidden = false;
  el.textContent = message;
  el.className = `toast is-visible${isError ? " is-error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3400);
}

export function escapeHtml(str) {
  return String(str ?? "").replace(
    /[&<>'"]/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;",
      })[ch],
  );
}
