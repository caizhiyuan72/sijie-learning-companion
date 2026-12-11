/**
 * Shared client API helpers, anonymous lab player ID (zero-login!),
 * and subtle toast notifications.
 */

const PLAYER_ID_KEY = "sijie_v2_player_id";
const NICKNAME_KEY = "sijie_v2_nickname";

export function getPlayerId() {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = `lab-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return "lab-guest";
  }
}

export function getSavedNickname() {
  try {
    return localStorage.getItem(NICKNAME_KEY) || "";
  } catch {
    return "";
  }
}

export function saveNickname(name) {
  try {
    localStorage.setItem(NICKNAME_KEY, String(name || "").trim().slice(0, 20));
  } catch {}
}

export async function apiFetch(path, options = {}) {
  const headers = {
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(path, {
    ...options,
    headers,
    ...(options.body !== undefined && typeof options.body !== "string"
      ? { body: JSON.stringify(options.body) }
      : {})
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
  el.textContent = message;
  el.className = `toast is-visible${isError ? " is-error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = "toast";
  }, 3400);
}

export function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>'"]/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  })[ch]);
}
