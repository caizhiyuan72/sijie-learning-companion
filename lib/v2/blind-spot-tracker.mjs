import { getMisconceptionById } from "./misconception-cards.mjs";

/**
 * Cross-Chapter Personal Thinking Blind-Spot Tracker (v2_ai Spec Section 2 & 4).
 * Zero points, zero streaks, zero pets, zero teacher grading!
 * Surfaces a gentle insight summary once the student has completed 3+ problems.
 */

export function createEmptyBlindSpotProfile(playerId) {
  return {
    playerId,
    totalSolved: 0,
    records: [], // { sessionId, title, route, misconceptionId, misconceptionName, patchRuleLabel, bugCaught, missedBoundaryOnce, at }
    updatedAt: new Date().toISOString()
  };
}

export async function recordBlindSpotEvent(store, { playerId, sessionRecord, teachResult }) {
  if (!store || !playerId || !sessionRecord) return null;
  const existing = (typeof store.v2Profile === "function" ? await store.v2Profile(playerId) : null)
    || createEmptyBlindSpotProfile(playerId);

  const payload = sessionRecord.payload;
  const entry = {
    sessionId: sessionRecord.id,
    title: payload.title,
    route: payload.route,
    misconceptionId: payload.matchedMisconceptionId,
    misconceptionName: payload.matchedMisconceptionName,
    patchRuleLabel: payload.patchRuleLabel,
    bugCaught: Boolean(sessionRecord.progress?.bugCaught),
    missedBoundaryOnce: teachResult?.status === "CRASHED" || Boolean(sessionRecord.progress?.patchedAfterCrash),
    passedVerify: teachResult?.status === "PASSED",
    at: new Date().toISOString()
  };

  existing.records ||= [];
  const idx = existing.records.findIndex(r => r.sessionId === entry.sessionId);
  if (idx >= 0) {
    existing.records[idx] = {
      ...existing.records[idx],
      ...entry,
      missedBoundaryOnce: existing.records[idx].missedBoundaryOnce || entry.missedBoundaryOnce
    };
  } else {
    existing.records.unshift(entry);
    existing.records = existing.records.slice(0, 60);
  }
  existing.totalSolved = existing.records.filter(r => r.passedVerify || r.bugCaught).length;
  existing.updatedAt = new Date().toISOString();

  if (typeof store.saveV2Profile === "function") {
    await store.saveV2Profile(existing);
  }
  return summarizeBlindSpots(existing);
}

export async function getBlindSpotSummary(store, playerId) {
  if (!store || !playerId) return summarizeBlindSpots(createEmptyBlindSpotProfile(playerId || "guest"));
  const profile = (typeof store.v2Profile === "function" ? await store.v2Profile(playerId) : null)
    || createEmptyBlindSpotProfile(playerId);
  return summarizeBlindSpots(profile);
}

export function summarizeBlindSpots(profile = {}) {
  const records = Array.isArray(profile.records) ? profile.records : [];
  const counts = new Map();

  for (const rec of records) {
    const id = rec.misconceptionId || "M-01";
    const card = getMisconceptionById(id);
    const cur = counts.get(id) || {
      id,
      name: rec.misconceptionName || card.name,
      patchRuleLabel: rec.patchRuleLabel || card.patchRuleLabel,
      hits: 0,
      crashedTimes: 0,
      routes: new Set(),
      recentTitles: []
    };
    cur.hits += 1;
    if (rec.missedBoundaryOnce) cur.crashedTimes += 1;
    if (rec.route) cur.routes.add(rec.route);
    if (rec.title && cur.recentTitles.length < 3) cur.recentTitles.push(rec.title);
    counts.set(id, cur);
  }

  const blindSpots = [...counts.values()]
    .map(item => ({
      id: item.id,
      name: item.name,
      patchRuleLabel: item.patchRuleLabel,
      hits: item.hits,
      crashedTimes: item.crashedTimes,
      routes: [...item.routes],
      recentTitles: item.recentTitles
    }))
    .sort((a, b) => b.crashedTimes - a.crashedTimes || b.hits - a.hits);

  const totalSolved = records.filter(r => r.passedVerify || r.bugCaught).length;
  const readyForReview = totalSolved >= 3;
  const top = blindSpots[0] || null;
  const insightLine = !top
    ? "陪小阶排完 3 道题后，这里会自动浮现你的跨章节高频思维盲区。"
    : readyForReview
      ? `最近 ${totalSolved} 道题里，你和「${top.name}」交手了 ${top.hits} 次，已经提炼出专属避坑锦囊：“${top.patchRuleLabel}”。`
      : `已陪小阶排完 ${totalSolved} 题，再做 ${Math.max(1, 3 - totalSolved)} 题就解锁跨章节思维盲区复盘卡。`;

  return {
    playerId: profile.playerId || "",
    totalSolved,
    readyForReview,
    insightLine,
    blindSpots,
    recentRecords: records.slice(0, 8)
  };
}
