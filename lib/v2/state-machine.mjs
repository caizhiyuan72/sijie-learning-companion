import { CARD_STAGES, CARD_STAGE_ORDER } from "./types.mjs";

/**
 * Unified 4-State Single-Card Micro-Loop Engine (v2_ai Spec Section 1.2)
 * BET_AND_SANDBOX -> BUG_HUNT -> TEACH_VERIFY -> MUTATE_RELAY
 * No forced blocking locks, no mandatory 3-column reflection wall!
 */
export function createCardSessionRecord(payload, { playerId = "" } = {}) {
  const now = new Date().toISOString();
  return {
    id: payload.sessionId,
    playerId: String(playerId || `anon-${crypto.randomUUID().slice(0, 8)}`),
    stage: CARD_STAGES.BET_AND_SANDBOX,
    payload,
    progress: {
      betOptionIndex: null,
      sandboxExplored: false,
      bugAttempts: 0,
      bugCaught: false,
      bugFirstTry: false,
      teachAttempts: 0,
      teachStatus: null, // "PASSED" | "CRASHED"
      patchedAfterCrash: false,
      selectedRuleIds: [],
      mutations: []
    },
    createdAt: now,
    updatedAt: now
  };
}

export function advanceStage(record, targetStage) {
  if (!CARD_STAGE_ORDER.includes(targetStage)) return record;
  const currentIdx = CARD_STAGE_ORDER.indexOf(record.stage);
  const nextIdx = CARD_STAGE_ORDER.indexOf(targetStage);
  if (nextIdx > currentIdx) {
    record.stage = targetStage;
  }
  record.updatedAt = new Date().toISOString();
  return record;
}

/**
 * Evaluate student's teaching rules on XiaoJie's mini variant test.
 * Never blocks indefinitely; if a critical boundary rule is missed, XiaoJie
 * crashes visibly and asks for a 1-click patch!
 */
export function evaluateTeachVerify(record, { selectedRuleIds = [], userShortTip = "", bugCaught, bugFirstTry } = {}) {
  const payload = record.payload;
  const expected = payload.apprenticeMiniTest?.expectedRuleIds || [];
  const picked = new Set((Array.isArray(selectedRuleIds) ? selectedRuleIds : []).map(String));
  const tip = String(userShortTip || "").trim();

  // Optional 1-line tip can also satisfy boundary rules cleanly
  if (tip) {
    for (const chip of payload.apprenticeMiniTest?.ruleChips || []) {
      if (expected.includes(chip.id)) {
        const keywords = chip.label.match(/[a-zA-Z0-9≠≥≤<>]+|[\u4e00-\u9fa5]{2,4}/gu) || [];
        if (keywords.some(kw => kw.length >= 2 && tip.includes(kw))) {
          picked.add(chip.id);
        }
      }
    }
  }

  if (typeof bugCaught === "boolean") record.progress.bugCaught = bugCaught;
  if (typeof bugFirstTry === "boolean") record.progress.bugFirstTry = bugFirstTry;

  record.progress.teachAttempts += 1;
  record.progress.selectedRuleIds = [...picked];

  const missingRuleIds = expected.filter(id => !picked.has(id));
  const passed = missingRuleIds.length === 0;

  if (passed) {
    if (record.progress.teachStatus === "CRASHED") {
      record.progress.patchedAfterCrash = true;
    }
    record.progress.teachStatus = "PASSED";
    advanceStage(record, CARD_STAGES.MUTATE_RELAY);
  } else {
    record.progress.teachStatus = "CRASHED";
    advanceStage(record, CARD_STAGES.TEACH_VERIFY);
  }

  record.updatedAt = new Date().toISOString();

  return {
    status: passed ? "PASSED" : "CRASHED",
    missingRuleIds,
    demo: passed ? payload.apprenticeMiniTest.passDemo : payload.apprenticeMiniTest.failDemo,
    reply: passed
      ? "小阶把你的避坑锦囊全记牢了，变式实战一次通过！"
      : "小阶按你刚才教的步骤上场试做，结果一头撞进了漏叮嘱的坑里，点下面“补一条避坑锦囊”立刻给它打补丁！",
    patchedAfterCrash: record.progress.patchedAfterCrash
  };
}
