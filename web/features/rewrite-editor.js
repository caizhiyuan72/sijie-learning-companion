import { post, showToast } from "../api.js";

// Remounting a stage while a batch is pending should reuse the same request.
const pending = new Map();
const invitations = {
  换个问法: "同样的线索，还能问什么？",
  增加条件: "多加一条限制，结果会变吗？",
  减少条件: "藏起一条线索，小阶还能判断吗？",
  反向出题: "让小阶倒着想，哪些量要互换？",
  改变情境: "换个场景，小阶还能认出来吗？",
  设计陷阱: "小阶最容易漏看哪一点？",
};
const fingerprint = (s) =>
  s
    .normalize("NFKC")
    .replace(/[\s。，、！？,.!?]/g, "")
    .replace(/[−–]/g, "-");

export function mountIdeas(root, p, send, values, invalid) {
  const q = (s) => root.querySelector(s);
  const x = p.exam,
    idea = q("#idea"),
    swap = q(".idea-example"),
    restore = q(".restore-idea");
  const preview = q(".create-idea"),
    more = q(".edit-again");
  const storageKey = "rewrite:" + p.sessionId;
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(storageKey));
  } catch {}
  const drafts = saved?.drafts || {},
    history = saved?.history || {};
  // A goal opens a different proposal without consuming the student's trap draft.
  if (x.proposal && saved?.version !== p.version) {
    const m = x.proposal.mode;
    if (drafts[m] !== undefined && drafts[m].trim() !== x.proposal.request) {
      (history[m] ??= []).push(drafts[m]);
      delete drafts[m];
    }
  }
  // Migrate the previous single draft, including an intentionally cleared field.
  if (x.modes.includes(saved?.mode) && typeof saved.request === "string") drafts[saved.mode] = saved.request;
  let mode = saved?.version === p.version || !x.proposal ? saved?.mode : x.proposal.mode;
  if (!x.modes.includes(mode)) mode = x.proposal?.mode || "";
  let batch = saved?.batch,
    timer,
    edit = 0,
    waiting = false,
    submitting = false;
  const base = () => JSON.stringify([p.version, values()]);
  const save = () => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ version: p.version, mode, drafts, history, batch }),
      );
    } catch {
      /* Keep this page editable even when storage is full. */
    }
  };
  const local = (m) => x.ideas[x.modes.indexOf(m)];
  const current = (m) =>
    drafts[m] ?? batch.current[m] ?? (m === x.proposal?.mode ? x.proposal.request : local(m)) ?? "";
  function status() {
    const dirty = x.proposal && (mode !== x.proposal.mode || idea.value.trim() !== x.proposal.request);
    if (more) {
      if (q(".forecast")) q(".forecast").hidden = dirty;
      q('[data-action="confirm-challenge"]').disabled = !!dirty || submitting;
      if (dirty) more.open = true;
    }
    restore.disabled = submitting;
    restore.hidden = !history[mode]?.length;
    swap.disabled = waiting || submitting || !!invalid();
    swap.textContent = waiting ? "正在想…" : "↻ 换个建议";
    preview.disabled = submitting || !!invalid() || !idea.value.trim() || !!(x.proposal && !dirty);
    q(".idea-info").textContent =
      invalid() ||
      (waiting
        ? "可以继续写，你的改法会保留。"
        : drafts[mode] !== undefined
          ? "已保存你的改法"
          : batch.current[mode] && batch.current[mode] !== local(mode)
            ? "AI 建议 · 可以直接改"
            : x.proposal?.mode === mode
              ? "在当前题目上继续改"
              : !batch.ready
                ? "正在想更多改法…"
                : "本地建议 · 自由改题需要 AI");
  }
  function render() {
    for (const b of root.querySelectorAll("[data-mode]"))
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    q(".rewrite").hidden = !mode;
    if (q(".number-idea")) q(".number-idea").hidden = !!mode;
    if (q(".targets")) q(".targets").hidden = !!mode;
    q('label[for="idea"]').textContent = invitations[mode] || "你想怎么考小阶？";
    idea.value = current(mode);
    status();
    save();
  }
  function take(m) {
    const list = batch.pool[m] || [];
    while (list.length) {
      const text = list.shift();
      if (
        batch.seen.includes(fingerprint(text)) ||
        (waiting && current(m) && fingerprint(current(m)) === fingerprint(text))
      )
        continue;
      batch.seen = [...batch.seen.slice(-39), fingerprint(text)];
      batch.current[m] = text;
      return true;
    }
    return false;
  }
  async function load(single) {
    const target = batch;
    if (!idea.isConnected || invalid() || (!single && target.ready)) return;
    const request = {
      action: "rewrite-ideas",
      sessionId: p.sessionId,
      version: p.version,
      ...values(),
      ...(single ? { mode: single, avoid: target.seen.slice(-10) } : {}),
    };
    const id = JSON.stringify(request);
    if (!pending.has(id))
      pending.set(
        id,
        post("step", request, { signal: AbortSignal.timeout?.(21000) })
          .catch(() => ({}))
          .finally(() => pending.delete(id)),
      );
    const { ideas } = (await pending.get(id)) || {};
    if (!idea.isConnected || target !== batch) return;
    if (!single && target.ready) return;
    if (!single) target.ready = true;
    for (const m of single ? [single] : x.modes) {
      const list = ideas?.[m];
      if (Array.isArray(list)) target.pool[m] = list.filter((s) => typeof s === "string");
      if (
        !single &&
        m === mode &&
        !waiting &&
        !submitting &&
        m !== x.proposal?.mode &&
        drafts[m] === undefined &&
        document.activeElement !== idea
      ) {
        if (take(m)) idea.value = current(m);
      }
    }
    save();
    status();
  }
  function reset(delay = 0) {
    clearTimeout(timer);
    edit++;
    waiting = false;
    if (batch?.key !== base()) batch = { key: base(), current: {}, pool: {}, seen: [], ready: p.solo };
    if (mode && !batch.current[mode] && drafts[mode] === undefined && mode !== x.proposal?.mode) take(mode);
    render();
    if (!more || more.open) timer = setTimeout(() => load(), delay);
  }
  for (const b of root.querySelectorAll("[data-mode]"))
    b.onclick = () => {
      if (submitting || mode === b.dataset.mode) return;
      edit++;
      waiting = false;
      mode = b.dataset.mode;
      if (!batch.current[mode] && drafts[mode] === undefined && mode !== x.proposal?.mode) take(mode);
      render();
      if (mode) {
        clearTimeout(timer);
        load();
      }
    };
  idea.oninput = () => {
    edit++;
    waiting = false;
    drafts[mode] = idea.value;
    status();
    save();
  };
  restore.onclick = () => {
    idea.value = history[mode].pop();
    idea.oninput();
    idea.focus();
  };
  swap.onclick = async () => {
    const stamp = ++edit,
      m = mode,
      previous = idea.value;
    waiting = true;
    status();
    const cached = batch.ready;
    if (!cached) await load();
    if (stamp !== edit || !idea.isConnected) return;
    let changed = take(m);
    if (!changed && cached && !p.solo) {
      await load(m);
      if (stamp !== edit || !idea.isConnected) return;
      changed = take(m);
    }
    if (!changed && local(m) && previous !== local(m) && !batch.seen.includes(fingerprint(local(m)))) {
      batch.seen.push(fingerprint(local(m)));
      batch.current[m] = local(m);
      changed = true;
    }
    waiting = false;
    if (changed) {
      if (drafts[m] !== undefined) history[m] = [...(history[m] || []).slice(-9), previous];
      delete drafts[m];
      render();
    } else {
      status();
      showToast("暂时没有新建议，保留了你的改法。");
    }
  };
  async function generate(data) {
    if (invalid()) return showToast(invalid(), true);
    clearTimeout(timer);
    edit++;
    waiting = false;
    submitting = true;
    idea.readOnly = true;
    preview.textContent = "正在改题并复核…";
    status();
    save();
    await send("rewrite-problem", { ...values(), ...data });
    if (!idea.isConnected) return;
    submitting = false;
    idea.readOnly = false;
    preview.textContent = "预览新题 →";
    status();
  }
  preview.onclick = () =>
    generate({ mode, request: idea.value, source: drafts[mode] === undefined ? "suggestion" : "edited" });
  for (const btn of root.querySelectorAll("[data-goal]"))
    btn.onclick = () => generate({ goalId: Number(btn.dataset.goal) });
  if (more)
    more.ontoggle = () => {
      if (more.open) load();
    };
  reset();
  return () => reset(700);
}
