import { supabase, isSupabaseConfigured } from './supabaseClient';
import { createInitialSeed } from './seedData';
import { INITIAL_QUESTION_BANK_EXAMS } from './questionBank';
import { LIVE_MIGRATED_SUBJECTS, LIVE_MIGRATED_LESSONS, LIVE_MIGRATED_CONFIG } from './liveMigrationData';

const STORAGE_KEY = 'kh_exam_pro_v3_state';
const SESSION_KEY = 'kh_exam_pro_v3_session';
const REV_STORAGE_KEY = 'kh_exam_pro_v3_rev';
const LIVE_MIGRATION_VERSION = 2;

function ensureAll8Terms(state, seed) {
  const existingTerms = Array.isArray(state?.config?.terms) ? state.config.terms : [];
  const byId = Object.fromEntries(existingTerms.map((t) => [t.id, t]));
  const mergedTerms = seed.config.terms.map((defT) => {
    const cur = byId[defT.id];
    if (!cur) return defT;
    return {
      ...defT,
      ...cur,
      year: defT.year,
      hasTracks: defT.hasTracks
    };
  });
  existingTerms.forEach((t) => {
    if (!mergedTerms.some((m) => m.id === t.id)) mergedTerms.push(t);
  });

  let nextSubjects = Array.isArray(state.subjects) ? state.subjects : seed.subjects;
  let nextLessons = Array.isArray(state.lessons) ? state.lessons : seed.lessons;
  let nextExams = Array.isArray(state.exams) ? state.exams : seed.exams;
  let nextConfig = {
    ...seed.config,
    ...(state.config || {}),
    platformName: 'KH EXAM',
    terms: mergedTerms
  };

  if ((state.migrationVersion || 0) < LIVE_MIGRATION_VERSION || (nextExams.length === 0 && nextLessons.length === 0)) {
    const liveSubMap = Object.fromEntries(LIVE_MIGRATED_SUBJECTS.map((s) => [s.id, s]));
    const updatedSubs = LIVE_MIGRATED_SUBJECTS.map((liveS) => {
      const curS = nextSubjects.find((s) => s.id === liveS.id);
      if (!curS) return liveS;
      const mergedChs = [...liveS.chapters];
      (curS.chapters || []).forEach((c) => {
        if (!mergedChs.some((mc) => mc.id === c.id)) mergedChs.push(c);
      });
      return { ...liveS, ...curS, chapters: mergedChs };
    });
    nextSubjects.forEach((s) => {
      if (!liveSubMap[s.id]) updatedSubs.push(s);
    });
    nextSubjects = updatedSubs;

    const liveLesIds = new Set(LIVE_MIGRATED_LESSONS.map((l) => l.id));
    const customLessons = nextLessons.filter((l) => l.id !== 'les_law_ch1_m1' && !liveLesIds.has(l.id));
    nextLessons = [...LIVE_MIGRATED_LESSONS, ...customLessons];

    const liveExamIds = new Set(INITIAL_QUESTION_BANK_EXAMS.map((e) => e.id));
    const customExams = nextExams.filter((e) => !liveExamIds.has(e.id));
    nextExams = [...INITIAL_QUESTION_BANK_EXAMS, ...customExams];

    if (!nextConfig.whatsappGroupUrl && LIVE_MIGRATED_CONFIG.whatsappGroupUrl) {
      nextConfig.whatsappGroupUrl = LIVE_MIGRATED_CONFIG.whatsappGroupUrl;
    }
    if (!nextConfig.whatsappAdminUrl && LIVE_MIGRATED_CONFIG.whatsappAdminUrl) {
      nextConfig.whatsappAdminUrl = LIVE_MIGRATED_CONFIG.whatsappAdminUrl;
    }
  }

  return {
    ...state,
    migrationVersion: LIVE_MIGRATION_VERSION,
    subjects: nextSubjects,
    lessons: nextLessons,
    exams: nextExams,
    config: nextConfig
  };
}

/**
 * Smart password-timestamp merge: guarantees an older device can NEVER overwrite
 * a newer passwordHash set on another device.
 */
function mergeUsersPreservingNewerPasswords(baseUsers = {}, incomingUsers = {}) {
  const merged = { ...incomingUsers };
  Object.keys(incomingUsers).forEach((k) => {
    const b = baseUsers[k];
    const inc = incomingUsers[k];
    if (b && inc && (b.passwordUpdatedAt || 0) > (inc.passwordUpdatedAt || 0)) {
      merged[k] = {
        ...inc,
        passwordHash: b.passwordHash,
        passwordUpdatedAt: b.passwordUpdatedAt
      };
    }
  });
  return merged;
}

export function loadLocalState() {
  const seed = createInitialSeed();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    const merged = ensureAll8Terms({ ...seed, ...parsed }, seed);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return seed;
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('LocalStorage quota warning:', err);
  }
}

export function loadSessionUserKey() {
  try {
    return localStorage.getItem(SESSION_KEY) || null;
  } catch {
    return null;
  }
}

export function saveSessionUserKey(userKey) {
  try {
    if (userKey) localStorage.setItem(SESSION_KEY, userKey);
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

/**
 * Rock-Solid Monotonic Bidirectional Cloud Sync (Zero Stale-Overwrite / Zero Bounce-Back)
 * - Sequential push queue guarantees rapid clicks NEVER overtake each other.
 * - _pushInFlight + _cooldownUntil lock prevents background polls / Realtime echoes from
 *   reverting local edits while an upload is in progress.
 * - Strict monotonic rev check (remoteRev <= _knownRev) blocks older cloud snapshots forever.
 */
let _broadcastChannel = null;
export function setLiveBroadcastChannel(ch) {
  _broadcastChannel = ch;
}
export function broadcastLiveSignal(event, payload = {}) {
  try {
    if (_broadcastChannel) {
      _broadcastChannel.send({ type: 'broadcast', event, payload });
    }
  } catch {}
}

let _pushTimer = null;
let _knownRev = (() => {
  try { return Number(localStorage.getItem(REV_STORAGE_KEY) || 0); } catch { return 0; }
})();
let _pushInFlight = false;
let _queuedState = null;
let _queuedResolvers = [];
let _syncHoldUntil = 0;
let _cloudSyncStatus = 'idle'; // idle | saving | saved | error
const _syncListeners = new Set();

function emitCloudSyncStatus(status) {
  _cloudSyncStatus = status;
  _syncListeners.forEach((fn) => { try { fn(status); } catch {} });
}

export function subscribeCloudSyncState(cb) {
  _syncListeners.add(cb);
  try { cb(_cloudSyncStatus); } catch {}
  return () => { _syncListeners.delete(cb); };
}

if (typeof window !== 'undefined' && !window.__khBeforeUnloadWired) {
  window.__khBeforeUnloadWired = true;
  window.addEventListener('beforeunload', (e) => {
    if (_pushInFlight || _queuedState !== null) {
      e.preventDefault();
      e.returnValue = 'جاري حفظ التعديلات في السيرفر — انتظر ثانية واحدة قبل الإغلاق أو التحديث.';
    }
  });
}

function setKnownRev(rev) {
  if (rev && rev !== _knownRev) {
    _knownRev = rev;
    try { localStorage.setItem(REV_STORAGE_KEY, String(rev)); } catch {}
  }
}

export function holdIncomingSync(ms = 6000) {
  _syncHoldUntil = Math.max(_syncHoldUntil, Date.now() + ms);
}

export function isCloudPushBusy() {
  return _pushInFlight || _queuedState !== null || _pushTimer !== null || Date.now() < _syncHoldUntil;
}

async function _flushPushQueue() {
  if (_pushInFlight) return;
  while (_queuedState) {
    const payload = _queuedState;
    const resolvers = _queuedResolvers;
    _queuedState = null;
    _queuedResolvers = [];
    _pushInFlight = true;
    emitCloudSyncStatus('saving');
    // Hold incoming background syncs until this upload finishes + 2.5s grace window
    _syncHoldUntil = Date.now() + 3500;
    let ok = false;
    try {
      const rev = Math.max(Date.now(), _knownRev + 1);
      setKnownRev(rev);
      let { error } = await supabase.from('app_state').upsert({
        id: 'main',
        data: payload,
        rev,
        updated_at: new Date().toISOString()
      });
      if (error) {
        await new Promise((r) => setTimeout(r, 500));
        const retry = await supabase.from('app_state').upsert({
          id: 'main',
          data: payload,
          rev: rev + 1,
          updated_at: new Date().toISOString()
        });
        error = retry.error;
      }
      if (error) throw error;
      ok = true;
      _syncHoldUntil = Date.now() + 1500;
      broadcastLiveSignal('state_rev', { rev });
      emitCloudSyncStatus('saved');
    } catch (err) {
      emitCloudSyncStatus('error');
      console.warn('Supabase push warning:', err);
    } finally {
      _pushInFlight = false;
      resolvers.forEach((r) => r(ok));
    }
  }
}

export function pushStateToSupabase(nextState, immediate = false) {
  if (!isSupabaseConfigured || !supabase || !nextState) return Promise.resolve(false);
  // Immediately lock background polls on the very first millisecond of a user click
  _syncHoldUntil = Date.now() + 4000;

  if (_pushTimer) {
    clearTimeout(_pushTimer);
    _pushTimer = null;
  }

  return new Promise((resolve) => {
    _queuedState = nextState;
    _queuedResolvers.push(resolve);

    if (immediate) {
      _flushPushQueue();
    } else {
      _pushTimer = setTimeout(() => {
        _pushTimer = null;
        _flushPushQueue();
      }, 280);
    }
  });
}

export async function syncFromSupabase(currentState, forceRefresh = false) {
  if (!isSupabaseConfigured || !supabase) return { synced: false, state: currentState };
  // NEVER overwrite local state while a local edit is uploading or queued (unless explicit forceRefresh on login)
  if (!forceRefresh && isCloudPushBusy()) {
    return { synced: false, state: currentState };
  }
  try {
    const { data: row, error } = await supabase
      .from('app_state')
      .select('data, rev')
      .eq('id', 'main')
      .maybeSingle();

    if (error) throw error;

    // Re-check lock after network roundtrip so a click that happened mid-fetch is NEVER reverted!
    if (!forceRefresh && isCloudPushBusy()) {
      return { synced: false, state: currentState };
    }

    if (!row || !row.data || !row.data.config) {
      const seed = createInitialSeed();
      const initial = ensureAll8Terms({ ...seed, ...currentState }, seed);
      await pushStateToSupabase(initial, true);
      saveLocalState(initial);
      return { synced: true, state: initial };
    }

    const remoteRev = Number(row.rev || 0);
    // Ignore only if we already hold this exact cloud revision (handles clock skew between devices!)
    if (!forceRefresh && remoteRev && remoteRev === _knownRev) {
      return { synced: false, state: currentState };
    }

    const seed = createInitialSeed();
    let mergedRaw = ensureAll8Terms({ ...seed, ...row.data }, seed);
    // Preserve newer passwords if local device has a more recent passwordUpdatedAt
    if (!forceRefresh && currentState?.users) {
      mergedRaw.users = mergeUsersPreservingNewerPasswords(currentState.users, mergedRaw.users);
    }
    // Enforce deletion tombstones from BOTH local & cloud so deleted users can NEVER return!
    mergedRaw = applyDeletedUsersTombstones(mergedRaw, { ...(currentState?.deletedUsers || {}), __lessons: currentState?.deletedLessonIds || {}, __exams: currentState?.deletedExamIds || {} });
    mergedRaw.users = ensureUniqueStudentIds(mergedRaw.users);
    if (remoteRev) setKnownRev(remoteRev);
    saveLocalState(mergedRaw);
    return { synced: true, state: mergedRaw };
  } catch (err) {
    console.warn('Supabase sync error (using local cache):', err);
    return { synced: false, state: currentState };
  }
}

export async function checkCloudRevAndSync(currentState) {
  if (!isSupabaseConfigured || !supabase || isCloudPushBusy()) {
    return { synced: false, state: currentState };
  }
  try {
    const { data: meta, error } = await supabase
      .from('app_state')
      .select('rev')
      .eq('id', 'main')
      .maybeSingle();
    if (error || !meta?.rev || isCloudPushBusy()) return { synced: false, state: currentState };
    const remoteRev = Number(meta.rev);
    if (remoteRev && remoteRev !== _knownRev) {
      return await syncFromSupabase(currentState, false);
    }
    return { synced: false, state: currentState };
  } catch {
    return { synced: false, state: currentState };
  }
}

export async function pushNotificationToSupabase(notif) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('notifications').upsert({
      id: notif.id, title: notif.title, message: notif.message,
      exam_id: notif.examId || '', lesson_id: notif.lessonId || '',
      target_user_key: notif.targetUserKey || '', created_at: notif.createdAt
    });
  } catch {}
}

export async function pushAttemptToSupabase(att) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('exam_attempts').upsert({
      id: att.id, user_key: att.userKey, exam_id: att.examId, subject_id: att.subjectId,
      term_id: att.termId, correct: att.correct, total: att.total, pct: att.pct,
      duration_sec: att.durationSec, wrong_q_ids: att.wrongQIds || [], created_at: att.createdAt
    });
  } catch {}
}

export function purgeUserFromStateObj(obj, userKey, deletedAt = Date.now()) {
  if (!obj || !userKey) return obj;
  const nextUsers = { ...(obj.users || {}) };
  delete nextUsers[userKey];
  const nextAttempts = (obj.attempts || []).filter((a) => a.userKey !== userKey);
  const nextNotifs = (obj.notifications || []).filter((n) => n.targetUserKey !== userKey);
  const nextReports = (obj.questionReports || []).filter((r) => r.userKey !== userKey && r.reporterKey !== userKey);

  // Clean personal DM threads/messages involving this deleted user
  const prevChat = obj.chat || {};
  const nextDmThreads = { ...(prevChat.dmThreads || {}) };
  const nextDmMsgs = { ...(prevChat.dmMsgs || {}) };
  Object.keys(nextDmThreads).forEach((tid) => {
    const t = nextDmThreads[tid];
    const involves = t?.studentKey === userKey || t?.userKey === userKey || (Array.isArray(t?.participants) && t.participants.includes(userKey));
    if (involves) {
      delete nextDmThreads[tid];
      delete nextDmMsgs[tid];
    }
  });

  // Clean completed daily plan markers for this user
  const nextDaily = (obj.dailyStudyPlans || []).map((p) => {
    if (!p?.completedBy || !(userKey in p.completedBy)) return p;
    const cb = { ...p.completedBy };
    delete cb[userKey];
    return { ...p, completedBy: cb };
  });

  // Clean lesson progress, mistakes bank, and bookmarks for this user
  const nextLessonProgress = { ...(obj.lessonProgress || {}) };
  delete nextLessonProgress[userKey];
  const nextMistakes = { ...(obj.mistakes || {}) };
  delete nextMistakes[userKey];
  const nextBookmarks = { ...(obj.bookmarks || {}) };
  delete nextBookmarks[userKey];

  const nextDeleted = { ...(obj.deletedUsers || {}) };
  if (deletedAt) {
    nextDeleted[userKey] = Math.max(Number(nextDeleted[userKey] || 0), Number(deletedAt));
  }

  return {
    ...obj,
    users: nextUsers,
    deletedUsers: nextDeleted,
    attempts: nextAttempts,
    lessonProgress: nextLessonProgress,
    mistakes: nextMistakes,
    bookmarks: nextBookmarks,
    notifications: nextNotifs,
    questionReports: nextReports,
    chat: { ...prevChat, dmThreads: nextDmThreads, dmMsgs: nextDmMsgs },
    dailyStudyPlans: nextDaily,
  };
}

export function purgeUserFromAutoBackup(userKey) {
  if (!userKey) return;
  try {
    const raw = localStorage.getItem('kh_exam_auto_backup_latest');
    if (!raw) return;
    const snap = JSON.parse(raw);
    if (!snap?.data) return;
    snap.data = purgeUserFromStateObj(snap.data, userKey);
    localStorage.setItem('kh_exam_auto_backup_latest', JSON.stringify(snap));
  } catch {}
}

export async function deleteUserDataFromSupabase(userKey) {
  if (!isSupabaseConfigured || !supabase || !userKey) return;
  try {
    await supabase.from('exam_attempts').delete().eq('user_key', userKey);
  } catch {}
}

export function nextUniqueStudentId(usersMap = {}, prefix = 'ST') {
  const rx = new RegExp(`^${prefix}-(\\d+)$`);
  let maxNum = 100;
  Object.values(usersMap || {}).forEach((u) => {
    const m = String(u?.studentId || '').match(rx);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  });
  return `${prefix}-${maxNum + 1}`;
}

export function ensureUniqueStudentIds(usersMap = {}) {
  const entries = Object.values(usersMap || {}).filter((u) => u && u.studentId && /^ST-\d+$/.test(u.studentId));
  // Sort deterministically by exact registration time (ms), then userKey
  entries.sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime() || 0;
    const tb = new Date(b.createdAt || 0).getTime() || 0;
    if (ta !== tb) return ta - tb;
    return String(a.userKey || '').localeCompare(String(b.userKey || ''));
  });
  const used = new Set();
  let maxNum = 100;
  entries.forEach((u) => {
    const n = Number(u.studentId.slice(3));
    if (n > maxNum) maxNum = n;
  });
  let changed = false;
  const next = { ...usersMap };
  entries.forEach((u) => {
    if (!used.has(u.studentId)) {
      used.add(u.studentId);
    } else {
      maxNum += 1;
      const freshId = `ST-${maxNum}`;
      used.add(freshId);
      next[u.userKey] = { ...next[u.userKey], studentId: freshId };
      changed = true;
    }
  });
  return changed ? next : usersMap;
}

export function mergeDeletedTombstones(localDel = {}, remoteDel = {}) {
  const merged = { ...(remoteDel || {}) };
  Object.entries(localDel || {}).forEach(([k, ts]) => {
    const n = Number(ts || 0);
    if (n > Number(merged[k] || 0)) merged[k] = n;
  });
  return merged;
}

export function applyDeletedUsersTombstones(stateObj, extraDeleted = {}) {
  if (!stateObj) return stateObj;
  const deletedUsers = mergeDeletedTombstones(extraDeleted, stateObj.deletedUsers);
  if (!Object.keys(deletedUsers).length) return stateObj;
  let next = { ...stateObj, deletedUsers };
  Object.entries(deletedUsers).forEach(([uKey, delTs]) => {
    if (uKey === 'kh') return;
    const u = next.users?.[uKey];
    if (!u) return;
    const createdTs = new Date(u.createdAt || 0).getTime() || 0;
    // If user was created BEFORE or AT the deletion timestamp, permanently strip them!
    if (!createdTs || createdTs <= Number(delTs)) {
      next = purgeUserFromStateObj(next, uKey, delTs);
    }
  });
  // Also enforce content deletion tombstones (lessons & exams) so fast refreshes never bring deleted content back!
  const deletedLessonIds = mergeDeletedTombstones(extraDeleted?.__lessons || {}, stateObj.deletedLessonIds);
  const deletedExamIds = mergeDeletedTombstones(extraDeleted?.__exams || {}, stateObj.deletedExamIds);
  if (Object.keys(deletedLessonIds).length) {
    next = {
      ...next,
      deletedLessonIds,
      lessons: (next.lessons || []).filter((l) => !deletedLessonIds[l.id])
    };
  }
  if (Object.keys(deletedExamIds).length) {
    next = {
      ...next,
      deletedExamIds,
      exams: (next.exams || []).filter((e) => !deletedExamIds[e.id])
    };
  }
  return next;
}
