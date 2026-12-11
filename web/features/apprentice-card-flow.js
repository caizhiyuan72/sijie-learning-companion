import { apiFetch, escapeHtml, getPlayerId, showToast } from "../api.js";
import { mountSandboxHost } from "../sandboxes/sandbox-host.js";
import { renderBlindSpotCard } from "./blind-spot-summary.js";

const STAGE_META = Object.freeze([
  { id: 0, label: "审题直觉" },
  { id: 1, label: "教我做题" },
  { id: 2, label: "给小阶找茬" },
  { id: 3, label: "变式验收" }
]);

/**
 * ApprenticeCardFlow — Original Sijie Screen-by-Screen 4-Stage Stepper Flow:
 *   Stage 1: 审题直觉 (15s no-penalty bet + optional monochrome SVG sandbox)
 *   Stage 2: 教我做题 (step-by-step interactive guided solving + stuck-point AI tutor)
 *   Stage 3: 给小阶找茬 (3-step XiaoJie draft bug hunt + full solution confirmation)
 *   Stage 4: 变式验收 (XiaoJie variant test & patch loop + optional condition mutation)
 *
 * Each stage occupies ONE clean .stage-card screen; finishing a stage switches
 * cleanly to the next screen, matching original Sijie's focused step rhythm.
 */
export function renderApprenticeCardFlow(root, { payload, onBackHome, onNextPuzzle, onBlindSpotUpdate }) {
  const guidedSteps = payload.guidedTeachSteps || [];
  const stuckHints = payload.stuckPointHints || [];

  const st = {
    currentStage: 0, // 0..3
    maxReachedStage: 0,
    // Stage 1
    betPicked: null,
    // Stage 2 ("教我做题")
    activeGuideIndex: 0,
    completedGuideSteps: new Set(),
    guideFeedback: {}, // stepIndex -> { ok, text }
    selectedStuckId: null,
    tutorReply: null,
    tutorLoading: false,
    // Stage 3 ("给小阶找茬")
    selectedStep: null,
    selectedChipId: null,
    bugFeedback: "",
    bugCaught: false,
    bugAttempts: 0,
    // Stage 4 ("变式验收与改题")
    selectedRules: new Set(),
    teachResult: null,
    mutateOpen: false,
    mutateValue: String(payload.mutationSuggestion?.defaultValue ?? ""),
    mutateResult: null,
    blindSpotSummary: null
  };

  function goToStage(nextIdx) {
    st.currentStage = Math.max(0, Math.min(3, nextIdx));
    st.maxReachedStage = Math.max(st.maxReachedStage, st.currentStage);
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
  }

  function render() {
    root.innerHTML = `
      <section class="sijie-shell" aria-label="学习实验台">
        <aside class="sijie-sidebar" aria-label="当前题目与要素">
          <div class="eyebrow">当前题目 · ${payload.aiPowered ? "DeepSeek 实时编排" : "确定性引擎"}</div>
          <div class="task-meta">${escapeHtml(payload.routeLabel || "初中数学")}</div>
          <h2 style="font-size:22px;margin-top:4px;">${escapeHtml(payload.title)}</h2>
          <p class="task-copy" style="font-size:15.5px;margin:12px 0 16px;">${escapeHtml(payload.rawProblem)}</p>

          <div class="fact-stack" aria-label="剥皮要素卡">
            ${(payload.strippedElements || []).map(el => `
              <div class="fact-box">
                <span>${escapeHtml(el.label)}</span>
                <p>${escapeHtml(el.value)}</p>
              </div>
            `).join("")}
          </div>

          <div class="goal-box">
            <span>关联思维提醒</span>
            <p>${escapeHtml(payload.matchedMisconceptionId)} · ${escapeHtml(payload.matchedMisconceptionName)}</p>
          </div>

          ${payload.confidenceWarning ? `
            <div class="thinking-boundary" style="margin-top:16px;">
              <strong>审校提示</strong>
              <p>${escapeHtml(payload.confidenceWarning)}</p>
            </div>
          ` : ""}
        </aside>

        <section class="sijie-workspace">
          <div class="workspace-head">
            <div>
              <h2 style="font-size:24px;margin:0;">${escapeHtml(STAGE_META[st.currentStage].label)}</h2>
            </div>
            <button type="button" class="ghost small-button" id="backHomeBtn">换一题 / 回到首页</button>
          </div>

          <ol class="stepper stepper-4" aria-label="学习进度">
            ${STAGE_META.map((m, idx) => {
              const cls = idx === st.currentStage ? "is-current" : idx < st.currentStage || idx <= st.maxReachedStage && idx < st.currentStage ? "is-done" : idx <= st.maxReachedStage ? "is-done" : "";
              return `<li class="${cls}" data-jump-stage="${idx}" style="${idx <= st.maxReachedStage ? "cursor:pointer;" : ""}"><span>${idx + 1}</span><b>${escapeHtml(m.label)}</b></li>`;
            }).join("")}
          </ol>

          <div id="activeStageContainer"></div>
          <div id="flowBlindSpotSlot"></div>
        </section>
      </section>
    `;

    root.querySelector("#backHomeBtn").addEventListener("click", () => onBackHome());

    // Allow clicking any already-reached stage in stepper to review
    root.querySelectorAll("[data-jump-stage]").forEach(li => {
      li.addEventListener("click", () => {
        const target = Number(li.dataset.jumpStage);
        if (target <= st.maxReachedStage && target !== st.currentStage) {
          goToStage(target);
        }
      });
    });

    const stageHost = root.querySelector("#activeStageContainer");
    if (st.currentStage === 0) renderStage1(stageHost);
    else if (st.currentStage === 1) renderStage2TeachMe(stageHost);
    else if (st.currentStage === 2) renderStage3BugHunt(stageHost);
    else renderStage4VerifyAndMutate(stageHost);

    if (st.blindSpotSummary?.readyForReview) {
      renderBlindSpotCard(root.querySelector("#flowBlindSpotSlot"), st.blindSpotSummary);
    }
  }

  /* ==================== Stage 1: 审题直觉与微沙盒 ==================== */
  function renderStage1(host) {
    const betDone = st.betPicked !== null;
    host.innerHTML = `
      <article class="stage-card">
        <div class="stage-number">阶段一 · 审题与直觉押注</div>
        <div class="apprentice-note">
          <strong>同桌学徒 · 小阶</strong>
          ${escapeHtml(payload.prefaceContract)}
        </div>

        <h3 style="font-size:18px;margin:0 0 4px;">${escapeHtml(payload.intuitionBet.question)}</h3>
        <p style="margin:0;font-size:13.5px;color:var(--muted);">${escapeHtml(payload.intuitionBet.reassuranceNote)}</p>

        <div class="bet-options">
          ${payload.intuitionBet.options.map((opt, idx) => `
            <button type="button" class="bet-option-btn ${st.betPicked === idx ? "is-picked" : ""}" data-bet-idx="${idx}">
              ${escapeHtml(opt)}
            </button>
          `).join("")}
        </div>

        <div id="stage1SandboxSlot" hidden></div>

        <div class="form-actions">
          <span class="helper">${betDone ? "已记录你的直觉，接下来一步步拆解这道题。" : "先凭直觉点选一个选项（猜错不扣分）。"}</span>
          <button type="button" class="primary" id="toStage2Btn" ${betDone ? "" : "disabled"}>进入下一阶段：教我做题</button>
        </div>
      </article>
    `;

    if (betDone && payload.sandbox?.type && payload.sandbox.type !== "none") {
      mountSandboxHost(host.querySelector("#stage1SandboxSlot"), payload.sandbox);
    }

    host.querySelectorAll("[data-bet-idx]").forEach(btn => {
      btn.addEventListener("click", () => {
        st.betPicked = Number(btn.dataset.betIdx);
        renderStage1(host);
      });
    });

    host.querySelector("#toStage2Btn")?.addEventListener("click", () => goToStage(1));
  }

  /* ==================== Stage 2: 教我做题（分步拆解 + 点选卡点求助） ==================== */
  function renderStage2TeachMe(host) {
    const allGuidedDone = guidedSteps.length > 0 && st.completedGuideSteps.size >= guidedSteps.length;

    host.innerHTML = `
      <article class="stage-card">
        <div class="stage-number">阶段二 · 教我做题</div>
        <h3 style="font-size:19px;margin:0 0 6px;">跟着关键步骤，一起把这道题完整解出来</h3>
        <p class="stage-intro" style="margin:4px 0 18px;font-size:14px;">每一步点选你认同的思路即可推进；哪一步卡住了，可以直接在下方点选卡点向 AI 求助。</p>

        <div id="guidedStepsList">
          ${guidedSteps.map((step, idx) => {
            const done = st.completedGuideSteps.has(idx);
            const unlocked = idx <= st.activeGuideIndex || done;
            if (!unlocked) return "";
            const fb = st.guideFeedback[idx];
            return `
              <div class="guided-step-card ${done ? "is-done" : ""}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                  <strong style="font-size:14.5px;color:var(--ink);">${escapeHtml(step.title)}</strong>
                  <span style="font-size:12.5px;color:${done ? "var(--success)" : "var(--muted)"};font-weight:700;">${done ? "已理清" : "当前步骤"}</span>
                </div>
                <p style="margin:0 0 10px;font-size:14px;color:var(--text);">${escapeHtml(step.prompt)}</p>

                ${!done ? `
                  <div class="option-chips">
                    ${step.options.map(opt => `
                      <button type="button" class="option-chip-btn" data-guide-step="${idx}" data-guide-opt="${escapeHtml(opt.id)}">
                        ${escapeHtml(opt.label)}
                      </button>
                    `).join("")}
                  </div>
                ` : `
                  <div class="guided-takeaway">${escapeHtml(step.takeaway || fb?.text || "")}</div>
                `}

                ${fb && !done ? `
                  <div class="evaluation-box is-retry" style="margin:10px 0 0;">
                    <p style="margin:0;color:var(--ink);font-size:13.8px;">${escapeHtml(fb.text)}</p>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>

        ${allGuidedDone ? `
          <div class="evaluation-box" style="margin:14px 0;">
            <strong style="display:block;font-size:14px;color:var(--primary-dark);margin-bottom:6px;">本题已完整解出${payload.finalAnswer ? `：${escapeHtml(payload.finalAnswer)}` : ""}</strong>
            <ol style="margin:6px 0 0;padding-left:20px;font-size:14px;color:var(--ink);">
              ${payload.fullSolutionSteps.map(s => `<li style="margin-bottom:4px;">${escapeHtml(s)}</li>`).join("")}
            </ol>
          </div>
        ` : ""}

        <!-- Stuck-point interactive tutor (reuses Sijie point-selection help philosophy) -->
        <div class="tutor-help-box">
          <div style="font-size:14px;font-weight:800;color:var(--ink);margin-bottom:8px;">这一步有疑问？点选你的卡点，让思阶讲清楚：</div>
          <div class="option-chips">
            ${stuckHints.map(h => `
              <button type="button" class="option-chip-btn ${st.selectedStuckId === h.id ? "is-selected" : ""}" data-stuck-id="${escapeHtml(h.id)}">
                ${escapeHtml(h.label)}
              </button>
            `).join("")}
          </div>

          <div class="sijie-mutate-row">
            <input id="customQuestionInput" type="text" maxlength="100" placeholder="也可以直接写一句你卡住的地方（选填）">
            <button type="button" class="secondary" id="askTutorBtn" ${st.tutorLoading ? "disabled" : ""}>
              ${st.tutorLoading ? "正在整理讲解…" : "帮我讲这一步"}
            </button>
          </div>

          ${st.tutorReply ? `
            <div class="apprentice-note" style="margin:12px 0 0;">
              <strong>思阶分步讲解（${st.tutorReply.source === "deepseek" ? "DeepSeek" : "本题提示"}）</strong>
              <div>${escapeHtml(st.tutorReply.hint)}</div>
              ${st.tutorReply.nextCheck ? `<div style="margin-top:4px;font-size:13px;color:var(--muted);">${escapeHtml(st.tutorReply.nextCheck)}</div>` : ""}
            </div>
          ` : ""}
        </div>

        <div class="form-actions" style="justify-content:space-between;">
          <button type="button" class="ghost" id="backToStage1Btn">返回上一步</button>
          <button type="button" class="primary" id="toStage3Btn">
            ${allGuidedDone ? "我学会了，进入下一阶段：给小阶找茬" : "思路明白了，直接进入：给小阶找茬"}
          </button>
        </div>
      </article>
    `;

    host.querySelectorAll("[data-guide-opt]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.guideStep);
        const optId = btn.dataset.guideOpt;
        const step = guidedSteps[idx];
        const opt = step?.options.find(o => o.id === optId);
        if (!opt) return;
        if (opt.isCorrect) {
          st.completedGuideSteps.add(idx);
          st.guideFeedback[idx] = { ok: true, text: opt.explanation };
          if (idx + 1 > st.activeGuideIndex && idx + 1 < guidedSteps.length) {
            st.activeGuideIndex = idx + 1;
          }
        } else {
          st.guideFeedback[idx] = { ok: false, text: opt.explanation || "再核对一下题目中的数量关系，换另一个思路试试。" };
        }
        renderStage2TeachMe(host);
      });
    });

    host.querySelectorAll("[data-stuck-id]").forEach(btn => {
      btn.addEventListener("click", () => {
        st.selectedStuckId = btn.dataset.stuckId;
        renderStage2TeachMe(host);
      });
    });

    host.querySelector("#askTutorBtn")?.addEventListener("click", async () => {
      const customQ = host.querySelector("#customQuestionInput")?.value.trim() || "";
      if (!st.selectedStuckId && !customQ) {
        return showToast("请先点选上方一个卡点，或写一句你的疑问。", true);
      }
      st.tutorLoading = true;
      renderStage2TeachMe(host);
      try {
        st.tutorReply = await apiFetch("/api/session/guide-hint", {
          method: "POST",
          body: {
            sessionId: payload.sessionId,
            stuckPointId: st.selectedStuckId || "",
            question: customQ,
            stepIndex: st.activeGuideIndex + 1
          }
        });
      } catch (err) {
        showToast(err.message, true);
      } finally {
        st.tutorLoading = false;
        renderStage2TeachMe(host);
      }
    });

    host.querySelector("#backToStage1Btn")?.addEventListener("click", () => goToStage(0));
    host.querySelector("#toStage3Btn")?.addEventListener("click", () => goToStage(2));
  }

  /* ==================== Stage 3: 给小阶找茬（独立界面） ==================== */
  function renderStage3BugHunt(host) {
    host.innerHTML = `
      <article class="stage-card">
        <div class="stage-number">阶段三 · 给小阶找茬</div>
        <h3 style="font-size:19px;margin:0 0 6px;">现在轮到你当裁判：点出小阶草稿中翻车的一步</h3>
        <p class="stage-intro" style="margin:4px 0 16px;font-size:14px;">同桌学徒小阶刚做完这道题，草稿里藏了 1 个高频暗雷。点选可疑步骤并挑出理由指证它。</p>

        <div class="draft-list">
          ${payload.buggyDraft.map(step => {
            const isSel = st.selectedStep === step.stepIndex;
            const isRevealedBug = st.bugCaught && step.isBuggyStep;
            return `
              <button type="button" class="draft-row-btn ${isRevealedBug ? "is-caught" : isSel ? "is-selected" : ""}" data-draft-step="${step.stepIndex}">
                <span class="draft-step-no">${step.stepIndex}</span>
                <span>${escapeHtml(step.content)}${isRevealedBug ? "（漏洞位置）" : ""}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${st.selectedStep !== null && !st.bugCaught ? `
          <div style="margin-top:12px;">
            <div style="font-size:13.5px;font-weight:700;color:var(--muted);margin-bottom:6px;">
              已选中第 ${st.selectedStep} 步，请选择最核心的理由：
            </div>
            <div class="option-chips">
              ${payload.bugReasonOptions.map(opt => `
                <button type="button" class="option-chip-btn ${st.selectedChipId === opt.id ? "is-selected" : ""}" data-reason-chip="${escapeHtml(opt.id)}">
                  ${escapeHtml(opt.label)}
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        ${st.bugFeedback ? `
          <div class="evaluation-box ${st.bugCaught ? "" : "is-retry"}" style="margin:14px 0;">
            <p style="margin:0;color:var(--ink);font-size:14px;">${escapeHtml(st.bugFeedback)}</p>
          </div>
        ` : ""}

        ${st.bugCaught ? `
          <details class="sijie-details" open>
            <summary>核对本题规范解答${payload.finalAnswer ? `（${escapeHtml(payload.finalAnswer)}）` : ""}</summary>
            <ol>
              ${payload.fullSolutionSteps.map(step => `<li>${escapeHtml(step)}</li>`).join("")}
            </ol>
          </details>
        ` : ""}

        <div class="form-actions" style="justify-content:space-between;">
          <button type="button" class="ghost" id="backToStage2Btn">返回上一步</button>
          <button type="button" class="primary" id="toStage4Btn">
            ${st.bugCaught ? "进入下一阶段：小阶变式验收" : "跳过找茬，进入变式验收"}
          </button>
        </div>
      </article>
    `;

    host.querySelectorAll("[data-draft-step]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (st.bugCaught) return;
        st.selectedStep = Number(btn.dataset.draftStep);
        st.selectedChipId = null;
        st.bugFeedback = "";
        renderStage3BugHunt(host);
      });
    });

    host.querySelectorAll("[data-reason-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        if (st.bugCaught) return;
        const chipId = btn.dataset.reasonChip;
        const opt = payload.bugReasonOptions.find(o => o.id === chipId);
        const stepObj = payload.buggyDraft.find(s => s.stepIndex === st.selectedStep);
        st.selectedChipId = chipId;
        st.bugAttempts += 1;

        if (stepObj?.isBuggyStep && opt?.isCorrectReason) {
          st.bugCaught = true;
          st.bugFeedback = `小阶认错：“${opt.feedback}”`;
        } else if (!stepObj?.isBuggyStep) {
          st.bugFeedback = `第 ${st.selectedStep} 步推导成立，再检查一下另外两步。`;
        } else {
          st.bugFeedback = opt?.feedback || "已经找到出错行，再挑选最切中要害的原因。";
        }
        renderStage3BugHunt(host);
      });
    });

    host.querySelector("#backToStage2Btn")?.addEventListener("click", () => goToStage(1));
    host.querySelector("#toStage4Btn")?.addEventListener("click", () => goToStage(3));
  }

  /* ==================== Stage 4: 变式验收与改条件出题（独立界面） ==================== */
  function renderStage4VerifyAndMutate(host) {
    const test = payload.apprenticeMiniTest;
    const passed = st.teachResult?.status === "PASSED";
    const crashed = st.teachResult?.status === "CRASHED";
    const ms = payload.mutationSuggestion || {};

    host.innerHTML = `
      <article class="stage-card">
        <div class="stage-number">阶段四 · 变式验收与巩固</div>
        <h3 style="font-size:19px;margin:0 0 6px;">把避坑锦囊教给小阶，看它做变式题会不会翻车</h3>

        <div class="draft-note" style="margin:12px 0 14px;">
          ${escapeHtml(test.variantProblem)}
        </div>

        <div style="font-size:13.5px;color:var(--muted);margin-bottom:6px;">点选要叮嘱给小阶的避坑锦囊（可多选）：</div>
        <div class="option-chips">
          ${(test.ruleChips || []).map(chip => `
            <button type="button" class="option-chip-btn ${st.selectedRules.has(chip.id) ? "is-selected" : ""}" data-rule-chip="${escapeHtml(chip.id)}">
              ${st.selectedRules.has(chip.id) ? "已选 · " : ""}${escapeHtml(chip.label)}
            </button>
          `).join("")}
        </div>

        <div style="margin:10px 0 12px;">
          <input id="shortTipInput" type="text" maxlength="90" placeholder="可选：补充一句简短叮嘱">
        </div>

        <button type="button" class="secondary" id="runTeachVerifyBtn">
          ${crashed ? "打补丁并重新验收" : "让小阶做这道变式题"}
        </button>

        ${st.teachResult ? `
          <div class="apprentice-note ${passed ? "is-passed" : "is-crashed"}" style="margin:14px 0 0;">
            <strong>${passed ? "小阶实战验收通过" : "小阶上场踩坑求助"}</strong>
            <div>${escapeHtml(st.teachResult.demo)}</div>
            <div style="margin-top:4px;font-size:13px;color:var(--muted);">${escapeHtml(st.teachResult.reply)}</div>
          </div>
        ` : ""}

        <!-- Optional condition mutation -->
        <div class="sijie-section">
          <div class="sijie-section-head">
            <h4 class="sijie-section-title">进阶拓展：改个条件，再考它一次（可选）</h4>
            <button type="button" class="ghost small-button" id="toggleMutateBtn">${st.mutateOpen ? "收起" : "展开改题"}</button>
          </div>
          ${st.mutateOpen ? `
            <p style="margin:0;font-size:13.5px;color:var(--muted);">${escapeHtml(ms.prompt || "尝试修改题目中的一个参数或边界条件。")}</p>
            <div class="sijie-mutate-row">
              <input id="mutateInput" type="text" value="${escapeHtml(st.mutateValue)}" placeholder="${escapeHtml(ms.editableParamLabel || "输入修改后的条件或数值")}">
              <button type="button" class="secondary" id="runMutateBtn">提交验算</button>
            </div>
            ${st.mutateResult ? `
              <div class="evaluation-box" style="margin:12px 0 0;">
                <strong style="display:block;font-size:13.5px;color:var(--primary-dark);margin-bottom:4px;">
                  验算状态：${escapeHtml(st.mutateResult.status)}${st.mutateResult.shareCard?.code ? ` · 编号 ${escapeHtml(st.mutateResult.shareCard.code)}` : ""}
                </strong>
                <p style="margin:0;color:var(--ink);font-size:14px;">${escapeHtml(st.mutateResult.refereeComment)}</p>
                <div style="margin-top:8px;">
                  <button type="button" class="ghost small-button" id="copyMutateCardBtn">复制挑战题目</button>
                </div>
              </div>
            ` : ""}
          ` : ""}
        </div>

        <div class="form-actions" style="justify-content:space-between;">
          <button type="button" class="ghost" id="backToStage3Btn">返回上一步</button>
          <button type="button" class="primary" id="finishPuzzleBtn">完成本题，下一题</button>
        </div>
      </article>
    `;

    host.querySelectorAll("[data-rule-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.ruleChip;
        if (st.selectedRules.has(id)) st.selectedRules.delete(id);
        else st.selectedRules.add(id);
        renderStage4VerifyAndMutate(host);
      });
    });

    host.querySelector("#runTeachVerifyBtn")?.addEventListener("click", async () => {
      const userShortTip = host.querySelector("#shortTipInput")?.value || "";
      if (!st.selectedRules.size && !userShortTip.trim()) {
        return showToast("请先点选至少一条避坑锦囊。", true);
      }
      const btn = host.querySelector("#runTeachVerifyBtn");
      btn.disabled = true;
      btn.textContent = "小阶作答中…";
      try {
        const res = await apiFetch("/api/session/teach-verify", {
          method: "POST",
          body: {
            sessionId: payload.sessionId,
            playerId: getPlayerId(),
            selectedRuleIds: [...st.selectedRules],
            userShortTip,
            bugCaught: st.bugCaught,
            bugFirstTry: st.bugCaught && st.bugAttempts === 1
          }
        });
        st.teachResult = res;
        if (res.blindSpotSummary) {
          st.blindSpotSummary = res.blindSpotSummary;
          onBlindSpotUpdate?.(res.blindSpotSummary);
          if (res.blindSpotSummary.readyForReview) {
            renderBlindSpotCard(root.querySelector("#flowBlindSpotSlot"), res.blindSpotSummary);
          }
        }
        renderStage4VerifyAndMutate(host);
      } catch (err) {
        showToast(err.message, true);
        btn.disabled = false;
        btn.textContent = "让小阶做这道变式题";
      }
    });

    host.querySelector("#toggleMutateBtn")?.addEventListener("click", () => {
      st.mutateOpen = !st.mutateOpen;
      renderStage4VerifyAndMutate(host);
    });

    host.querySelector("#runMutateBtn")?.addEventListener("click", async () => {
      const val = host.querySelector("#mutateInput")?.value.trim() || "";
      if (!val) return showToast("请先输入要修改的条件或数值。", true);
      st.mutateValue = val;
      const modifiedParams = {};
      if (ms.editableParamKey && /^-?\d+(?:\.\d+)?$/.test(val)) {
        modifiedParams[ms.editableParamKey] = Number(val);
      }
      const btn = host.querySelector("#runMutateBtn");
      btn.disabled = true;
      btn.textContent = "验算中…";
      try {
        st.mutateResult = await apiFetch("/api/session/mutate", {
          method: "POST",
          body: { sessionId: payload.sessionId, modifiedCondition: val, modifiedParams }
        });
        renderStage4VerifyAndMutate(host);
      } catch (err) {
        showToast(err.message, true);
        btn.disabled = false;
        btn.textContent = "提交验算";
      }
    });

    host.querySelector("#copyMutateCardBtn")?.addEventListener("click", async () => {
      const card = st.mutateResult?.shareCard;
      const text = `思阶挑战（${card?.code || ""}）\n原题：${payload.title}\n改动条件：${card?.modifiedCondition}\n验算结论：${card?.status}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast("已复制挑战文案。");
      } catch {
        showToast("请手动选中上方文字复制。");
      }
    });

    host.querySelector("#backToStage3Btn")?.addEventListener("click", () => goToStage(2));
    host.querySelector("#finishPuzzleBtn")?.addEventListener("click", () => onNextPuzzle());
  }

  render();
}
