import { post, getPlayerId, showToast } from "../api.js";
const key = () => "name:" + getPlayerId();
function savedName() {
  try {
    return localStorage.getItem(key());
  } catch {
    return null;
  }
}
function resetTab() {
  sessionStorage.removeItem("draft");
  history.replaceState(null, "", location.pathname);
  location.reload();
}
export function identity(menu) {
  window.addEventListener("storage", (ev) => {
    if (ev.key === "sijie_v2_player_id" && ev.oldValue) resetTab();
  });
  const launch = document.createElement("button");
  launch.id = "identity";
  menu.querySelector("div").prepend(launch);
  const dialog = document.createElement("dialog");
  dialog.id = "name-dialog";
  dialog.innerHTML = `<form><h2>我的课堂身份</h2><p>昵称或学号仅用于老师区分作答记录。留空也能练习，请勿填写联系方式。</p>
 <input aria-label="昵称或学号" placeholder="昵称或学号（选填）" maxlength="20" autocomplete="off">
 <div class="row"><button type="button">取消</button><button class="primary">保存</button></div><p role="status"></p></form>
 <details><summary>共用设备，切换同学</summary><p>将开始一份新的学习足迹。这台设备将不能直接打开当前同学的记录。</p><button>切换到新同学</button></details>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input"),
    status = dialog.querySelector("[role=status]");
  function update() {
    launch.textContent = savedName() || "设置昵称或学号";
  }
  update();
  launch.onclick = () => {
    menu.open = false;
    input.value = savedName() || "";
    status.textContent = "";
    dialog.showModal();
  };
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const { name } = await post("profile", { name: input.value.trim() });
      localStorage.setItem(key(), name);
      update();
      dialog.close();
      document.querySelector(".identify")?.remove();
      showToast(name ? "已保存课堂身份" : "继续匿名练习");
    } catch (err) {
      status.textContent = err.message;
    }
  };
  dialog.querySelector("details button").onclick = () => {
    localStorage.removeItem(key());
    localStorage.removeItem("sijie_v2_player_id");
    resetTab();
  };
}
export function promptIdentity(root) {
  if (savedName() !== null) return;
  const node = document.createElement("button");
  node.className = "identify";
  node.textContent = "课堂练习？填写昵称或学号（选填）";
  node.onclick = () => document.querySelector("#identity").click();
  root.querySelector(".composer").after(node);
}
