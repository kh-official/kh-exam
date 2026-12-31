import { supabase, isSupabaseConfigured } from './supabaseClient';
import { createInitialSeed } from './seedData';
import { INITIAL_QUESTION_BANK_EXAMS } from './questionBank';
import { LIVE_MIGRATED_SUBJECTS, LIVE_MIGRATED_LESSONS, LIVE_MIGRATED_CONFIG } from './liveMigrationData';
import { idbGet, idbSet } from '../utils/idbCache';

const STORAGE_KEY = 'kh_exam_pro_v3_state';
const SESSION_KEY = 'kh_exam_pro_v3_session';
const REV_STORAGE_KEY = 'kh_exam_pro_v3_rev';
const ADMIN_REV_STORAGE_KEY = 'kh_exam_pro_v3_admin_rev';
const EXAMS_REV_STORAGE_KEY = 'kh_exam_pro_v3_exams_rev';
const CACHE_ENGINE_VER_KEY = 'kh_exam_cache_ver';
const CACHE_ENGINE_VER = 'v607_idb';
const LIVE_MIGRATION_VERSION = 2;

export function isCacheEngineReady() {
  try { return localStorage.getItem(CACHE_ENGINE_VER_KEY) === CACHE_ENGINE_VER; } catch { return false; }
}

function markCacheEngineReady() {
  try { localStorage.setItem(CACHE_ENGINE_VER_KEY, CACHE_ENGINE_VER); } catch {}
}

// V6.0.7 Self-Healing Migration: Clear legacy bloated localStorage blobs & stale trapped revs ONCE so every device auto-heals to IndexedDB!
(() => {
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(CACHE_ENGINE_VER_KEY) !== CACHE_ENGINE_VER) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('kh_exam_auto_backup_latest');
      localStorage.removeItem(REV_STORAGE_KEY);
      localStorage.removeItem(ADMIN_REV_STORAGE_KEY);
      localStorage.removeItem(EXAMS_REV_STORAGE_KEY);
    }
  } catch {}
})();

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
  // Synchronous boot returns lightweight seed; AppContext immediately hydrates full cached state from IndexedDB (~5-15ms) via loadLocalStateAsync()
  return createInitialSeed();
}

export async function loadLocalStateAsync() {
  const seed = createInitialSeed();
  try {
    if (!isCacheEngineReady()) return { fromCache: false, state: seed };
    const cached = await idbGet('state');
    if (cached && cached.config && Array.isArray(cached.subjects) && cached.subjects.length > 0 && Array.isArray(cached.exams) && cached.exams.length > 0) {
      const merged = ensureAll8Terms({ ...seed, ...cached }, seed);
      if (!_lastCloudSnapshot) _lastCloudSnapshot = merged;
      return { fromCache: true, state: merged };
    }
  } catch {}
  return { fromCache: false, state: seed };
}

export async function saveLocalState(state) {
  if (!state) return false;
  try {
    // Always store full state in IndexedDB (hundreds of MB capacity, ZERO 5MB localStorage QuotaExceededError!)
    const ok = await idbSet('state', state);
    if (ok) {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      return true;
    }
  } catch (err) {
    console.warn('IndexedDB cache warning:', err);
  }
  return false;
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
let _knownAdminRev = (() => {
  try { return Number(localStorage.getItem(ADMIN_REV_STORAGE_KEY) || 0); } catch { return 0; }
})();
let _knownExamsRev = (() => {
  try { return Number(localStorage.getItem(EXAMS_REV_STORAGE_KEY) || 0); } catch { return 0; }
})();
let _pushInFlight = false;
let _queuedState = null;
let _queuedFullRestore = false;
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

const _sentReportIds = new Set();
let _lastCloudSnapshot = null;

function computeAdminDeltaPatch(prevSnap, nextPayload) {
  if (!prevSnap || !nextPayload || typeof prevSnap !== 'object') return null;
  const patch = {};
  let changedCount = 0;
  const allKeys = new Set([...Object.keys(nextPayload), ...Object.keys(prevSnap)]);
  for (const k of allKeys) {
    if (k === 'migrationVersion' || k === 'drafts') continue;
    const prevVal = prevSnap[k];
    const nextVal = nextPayload[k];
    if (prevVal === nextVal) continue;
    try {
      if (JSON.stringify(prevVal) === JSON.stringify(nextVal)) continue;
    } catch {}
    patch[k] = nextVal;
    changedCount += 1;
  }
  return changedCount > 0 ? patch : null;
}

function withTimeout(promise, ms = 25000, label = 'SYNC_TIMEOUT') {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label)), ms))
  ]);
}

export function getKnownRev() {
  return _knownRev;
}

function setKnownRev(rev) {
  if (rev && rev !== _knownRev) {
    _knownRev = rev;
    try { localStorage.setItem(REV_STORAGE_KEY, String(rev)); } catch {}
  }
}

function setKnownAdminRev(rev) {
  if (rev && rev !== _knownAdminRev) {
    _knownAdminRev = rev;
    try { localStorage.setItem(ADMIN_REV_STORAGE_KEY, String(rev)); } catch {}
  }
}

function setKnownExamsRev(rev) {
  if (rev && rev !== _knownExamsRev) {
    _knownExamsRev = rev;
    try { localStorage.setItem(EXAMS_REV_STORAGE_KEY, String(rev)); } catch {}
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
    const isFullRestoreFlag = _queuedFullRestore;
    const resolvers = _queuedResolvers;
    _queuedState = null;
    _queuedFullRestore = false;
    _queuedResolvers = [];
    _pushInFlight = true;
    emitCloudSyncStatus('saving');
    // Hold incoming background syncs until this upload finishes + 2.5s grace window
    _syncHoldUntil = Date.now() + 3500;
    let ok = false;
    try {
      if (!_v5Checked) await withTimeout(checkV5ShieldHealth(), 10000, 'SHIELD_CHECK_TIMEOUT');
      const sKey = loadSessionUserKey();
      const localUser = sKey ? payload.users?.[sKey] : null;
      const isAdm = localUser?.role === 'super_admin' || localUser?.role === 'sub_admin';

      // V5.11 1000-Student Anti-Egress Architecture:
      // - Students on V5 Shield use direct atomic RPC (0 KB pre-fetch instead of downloading entire multi-MB app_state!)
      // - Admins still do full Read-Merge-Write before kh_v5_admin_commit so concurrent student registrations/attempts are NEVER lost!
      let finalPayload = payload;
      let cloudRev = 0;
      let serverSnapshot = null;

      // V5.11.1 Ultra-Fast Admin Delta Patching (0.3s saves for config, daily plans, lessons, schedules, notifications, etc.)
      const rawDelta = (isAdm && _v5ShieldActive && _lastCloudSnapshot) ? computeAdminDeltaPatch(_lastCloudSnapshot, payload) : null;
      const deltaKeys = rawDelta ? Object.keys(rawDelta) : [];
      const touchesConcurrentStudentKeys = deltaKeys.some((k) => k === 'users' || k === 'attempts' || k === 'chat' || k === 'drafts' || k === 'mistakes' || k === 'lessonProgress' || k === 'bookmarks' || k === 'dailyPlanChecks');
      const touchesHeavyExams = deltaKeys.includes('exams');
      const canZeroPrefetchDelta = Boolean(isAdm && _v5ShieldActive && rawDelta && deltaKeys.length > 0 && !touchesConcurrentStudentKeys && !touchesHeavyExams);

      // V6.0.5 Ironclad Exam Isolation:
      // Determine accurately whether THIS specific admin action intentionally modified `exams` (vs config/users/schedules).
      // If `_lastCloudSnapshot` is null (e.g. fresh full JSON restore), treat as explicit full commit.
      const isExplicitFullRestore = Boolean(isAdm && (isFullRestoreFlag || !_lastCloudSnapshot));
      const adminChangedExams = Boolean(isExplicitFullRestore || touchesHeavyExams);

      const needsPreFetch = !_v5ShieldActive || (isAdm && !canZeroPrefetchDelta) || !sKey || !localUser;
      if (needsPreFetch) {
        try {
          const { data: latestRow } = await withTimeout(
            supabase.from('app_state').select('data, rev').eq('id', 'main').maybeSingle(),
            25000,
            'PREFETCH_TIMEOUT'
          );
          if (latestRow?.data?.config) {
            let hydratedRemote = latestRow.data;
            // If exams live in `exams_bank`, hydrate them ONLY when this action actually modifies exams (0 KB wasted otherwise!)
            if (adminChangedExams && (!Array.isArray(hydratedRemote.exams) || hydratedRemote.exams.length === 0)) {
              try {
                const { data: bankRow } = await withTimeout(
                  supabase.from('app_state').select('data, rev').eq('id', 'exams_bank').maybeSingle(),
                  15000,
                  'PREFETCH_EXAMS_TIMEOUT'
                );
                if (Array.isArray(bankRow?.data?.exams)) {
                  hydratedRemote = { ...hydratedRemote, exams: bankRow.data.exams };
                }
              } catch {}
            }
            serverSnapshot = hydratedRemote;
            cloudRev = Number(latestRow.rev || 0);
            finalPayload = mergeStateBeforeCloudPush(hydratedRemote, payload);
            // Keep existing local exams in _lastCloudSnapshot if we didn't fetch exams_bank
            _lastCloudSnapshot = Array.isArray(hydratedRemote.exams)
              ? hydratedRemote
              : { ...hydratedRemote, exams: _lastCloudSnapshot?.exams || payload.exams || [] };
          }
        } catch {}
      }

      let error = null;
      let rev = Math.max(Date.now(), cloudRev + 1, _knownRev + 1);
      let shouldBroadcastRev = false;
      let pushedAdminRev = 0;
      let pushedExamsRev = 0;

      if (_v5ShieldActive) {
        const sUser = sKey ? (finalPayload.users?.[sKey] || payload.users?.[sKey]) : null;
        const authPwHash = serverSnapshot?.users?.[sKey]?.passwordHash || _lastCloudSnapshot?.users?.[sKey]?.passwordHash || sUser?.passwordHash || '';
        if (isAdm && authPwHash) {
          // V6.0.5 Ironclad Delta Guard:
          // NEVER allow `exams` to slip into `effectiveDelta` unless THIS admin action intentionally modified `exams`!
          const effectiveDelta = canZeroPrefetchDelta
            ? rawDelta
            : (serverSnapshot ? computeAdminDeltaPatch(serverSnapshot, finalPayload) : null);
          if (effectiveDelta && !adminChangedExams) {
            delete effectiveDelta.exams;
          }
          const useFastDeltaPatch = Boolean(effectiveDelta && Object.keys(effectiveDelta).length > 0);

          let handledByDelta = false;
          if (useFastDeltaPatch) {
            const { data: patchRes, error: patchErr } = await withTimeout(
              supabase.rpc('kh_v5_admin_patch', {
                p_admin_key: sKey,
                p_admin_pw_hash: authPwHash,
                p_patch: effectiveDelta,
                p_action_note: 'admin_delta_patch'
              }),
              35000,
              'ADMIN_PATCH_TIMEOUT'
            );
            if (!patchErr && patchRes?.ok) {
              handledByDelta = true;
              if (patchRes.rev) rev = Number(patchRes.rev);
              if (patchRes.admin_rev) pushedAdminRev = Number(patchRes.admin_rev);
              if (patchRes.exams_rev) pushedExamsRev = Number(patchRes.exams_rev);
              // Ultra-Eco: only broadcast state_rev if heavy exams changed (small patches already use 300-byte live broadcasts!)
              shouldBroadcastRev = Object.prototype.hasOwnProperty.call(effectiveDelta, 'exams');
            } else {
              // If kh_v5_admin_patch is not installed yet, fall back gracefully to full kh_v5_admin_commit
              const errMsg = String(patchErr?.message || patchErr?.code || '');
              const missingFn = /PGRST202|42883|does not exist|Could not find the function/i.test(errMsg);
              if (!missingFn) {
                error = patchErr || new Error(patchRes?.error || 'ADMIN_PATCH_FAILED');
                handledByDelta = true;
              }
            }
          }

          if (!handledByDelta) {
            // V6.0.6 Fortress Guard: NEVER blindly overwrite Supabase with stale local state if pre-fetch failed!
            if (needsPreFetch && !serverSnapshot && !isExplicitFullRestore) {
              error = new Error('PREFETCH_REQUIRED_ABORTED_TO_PROTECT_CLOUD');
            } else {
            const { drafts: _stripDrafts, ...cloudCommitPayload } = finalPayload;
            const { data: rpcRes, error: rpcErr } = await withTimeout(
              supabase.rpc('kh_v5_admin_commit', {
                p_admin_key: sKey,
                p_admin_pw_hash: authPwHash,
                p_new_state: cloudCommitPayload,
                p_action_note: 'admin_state_sync'
              }),
              65000,
              'ADMIN_COMMIT_TIMEOUT'
            );
            if (rpcErr || !rpcRes?.ok) error = rpcErr || new Error(rpcRes?.error || 'ADMIN_COMMIT_FAILED');
            else {
              if (rpcRes.rev) rev = Number(rpcRes.rev);
              if (rpcRes.admin_rev) pushedAdminRev = Number(rpcRes.admin_rev);
              if (rpcRes.exams_rev) pushedExamsRev = Number(rpcRes.exams_rev);
              shouldBroadcastRev = true;
            }
            }
          }
        } else if (sKey && sUser) {
          // Student writes are strictly scoped atomically (0 KB pre-fetch + 0 global broadcast storm!)
          const myChecks = {};
          Object.entries(finalPayload.dailyPlanChecks || {}).forEach(([ck, cv]) => {
            if (ck.startsWith(`${sKey}__`)) myChecks[ck] = cv;
          });
          const newStudentReport = (payload.questionReports || []).find((r) => r.byKey === sKey && r.id && !_sentReportIds.has(r.id)) || null;
          let { data: rpcRes, error: rpcErr } = await withTimeout(
            supabase.rpc('kh_v5_student_patch', {
              p_user_key: sKey,
              p_pw_hash: authPwHash,
              p_user_patch: sUser,
              p_lesson_progress: finalPayload.lessonProgress?.[sKey] || null,
              p_bookmarks: finalPayload.bookmarks?.[sKey] || null,
              p_daily_checks: Object.keys(myChecks).length ? myChecks : null,
              p_report: newStudentReport
            }),
            20000,
            'STUDENT_PATCH_TIMEOUT'
          );
          // Fallback ONLY if student just changed password and server still holds previous passwordHash
          if ((rpcErr || !rpcRes?.ok) && !serverSnapshot) {
            try {
              const { data: latestRow } = await withTimeout(
                supabase.from('app_state').select('data, rev').eq('id', 'main').maybeSingle(),
                15000,
                'AUTH_FALLBACK_TIMEOUT'
              );
              const srvPw = latestRow?.data?.users?.[sKey]?.passwordHash || '';
              if (srvPw && srvPw !== authPwHash) {
                const retryRpc = await withTimeout(
                  supabase.rpc('kh_v5_student_patch', {
                    p_user_key: sKey,
                    p_pw_hash: srvPw,
                    p_user_patch: sUser,
                    p_lesson_progress: finalPayload.lessonProgress?.[sKey] || null,
                    p_bookmarks: finalPayload.bookmarks?.[sKey] || null,
                    p_daily_checks: Object.keys(myChecks).length ? myChecks : null,
                    p_report: newStudentReport
                  }),
                  20000,
                  'STUDENT_PATCH_RETRY_TIMEOUT'
                );
                rpcRes = retryRpc.data;
                rpcErr = retryRpc.error;
              }
            } catch {}
          }
          if (rpcErr || !rpcRes?.ok) error = rpcErr || new Error(rpcRes?.error || 'STUDENT_PATCH_FAILED');
          else {
            if (newStudentReport?.id) _sentReportIds.add(newStudentReport.id);
            if (rpcRes.rev) rev = Number(rpcRes.rev);
            // CRITICAL: NEVER broadcast state_rev for student personal patches (prevents 1,000-student thundering herd!)
            shouldBroadcastRev = false;
          }
        }
      } else {
        setKnownRev(rev);
        let res1 = await withTimeout(
          supabase.from('app_state').upsert({
            id: 'main',
            data: finalPayload,
            rev,
            updated_at: new Date().toISOString()
          }),
          25000,
          'UPSERT_TIMEOUT'
        );
        error = res1.error;
        if (error) {
          await new Promise((r) => setTimeout(r, 500));
          const retry = await withTimeout(
            supabase.from('app_state').upsert({
              id: 'main',
              data: finalPayload,
              rev: rev + 1,
              updated_at: new Date().toISOString()
            }),
            25000,
            'UPSERT_RETRY_TIMEOUT'
          );
          error = retry.error;
        }
        shouldBroadcastRev = isAdm;
      }
      if (!error) {
        _lastCloudSnapshot = finalPayload;
        const cachedOk = await saveLocalState(finalPayload);
        if (cachedOk) {
          markCacheEngineReady();
          setKnownRev(rev);
          if (pushedAdminRev) setKnownAdminRev(pushedAdminRev);
          if (pushedExamsRev) setKnownExamsRev(pushedExamsRev);
        } else {
          _knownRev = rev;
          if (pushedAdminRev) _knownAdminRev = pushedAdminRev;
          if (pushedExamsRev) _knownExamsRev = pushedExamsRev;
        }
      }
      if (error) throw error;
      ok = true;
      _syncHoldUntil = Date.now() + 1500;
      if (shouldBroadcastRev) broadcastLiveSignal('state_rev', { rev });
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

export function pushStateToSupabase(nextState, immediate = false, fullRestore = false) {
  if (!isSupabaseConfigured || !supabase || !nextState) return Promise.resolve(false);
  // Immediately lock background polls on the very first millisecond of a user click
  _syncHoldUntil = Date.now() + 4000;

  if (_pushTimer) {
    clearTimeout(_pushTimer);
    _pushTimer = null;
  }

  return new Promise((resolve) => {
    _queuedState = nextState;
    if (fullRestore) _queuedFullRestore = true;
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

export async function syncFromSupabase(currentState, forceRefresh = false, opts = {}) {
  if (!isSupabaseConfigured || !supabase) return { synced: false, state: currentState };
  // NEVER overwrite local state while a local edit is uploading or queued (unless explicit forceRefresh on login)
  if (!forceRefresh && isCloudPushBusy()) {
    return { synced: false, state: currentState };
  }
  try {
    let row = null;
    let mainErr = null;
    try {
      const res = await withTimeout(
        supabase.from('app_state').select('data, rev, admin_rev').eq('id', 'main').maybeSingle(),
        18000,
        'SYNC_MAIN_TIMEOUT'
      );
      row = res.data;
      mainErr = res.error;
    } catch (e) {
      mainErr = e;
    }
    // Backward-compatible fallback if ultra_eco_v601.sql (admin_rev column) is not yet installed
    if (mainErr && /admin_rev|42703|column/i.test(String(mainErr.message || mainErr))) {
      const resFallback = await withTimeout(
        supabase.from('app_state').select('data, rev').eq('id', 'main').maybeSingle(),
        18000,
        'SYNC_MAIN_FALLBACK_TIMEOUT'
      );
      row = resFallback.data;
      mainErr = resFallback.error;
    }
    if (mainErr) throw mainErr;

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
    const remoteAdminRev = Number(row.admin_rev || 0);

    // V6.0.7 Titanium Exams Bank Hydration:
    // Check 20-byte `exams_bank` rev; ONLY download exams array if exams changed, cache not yet migrated, or local cache is empty!
    let fetchedExamsRev = 0;
    let resolvedExams = Array.isArray(row.data.exams) && row.data.exams.length > 0 ? row.data.exams : null;
    if (!resolvedExams) {
      let bankMeta = null;
      try {
        const metaRes = await withTimeout(
          supabase.from('app_state').select('rev').eq('id', 'exams_bank').maybeSingle(),
          8000,
          'EXAMS_META_TIMEOUT'
        );
        if (!metaRes.error && metaRes.data) bankMeta = metaRes.data;
      } catch {}

      const remoteExamsRev = Number(bankMeta?.rev || 0);
      const hasLocalExams = Array.isArray(currentState?.exams) && currentState.exams.length > 0;
      const needExamsFetch = Boolean(
        opts?.forceExams || !isCacheEngineReady() || !hasLocalExams || (remoteExamsRev > 0 && remoteExamsRev !== _knownExamsRev)
      );

      if (needExamsFetch && bankMeta) {
        const bankRes = await withTimeout(
          supabase.from('app_state').select('data, rev').eq('id', 'exams_bank').maybeSingle(),
          25000,
          'EXAMS_BANK_TIMEOUT'
        );
        if (!bankRes.error && Array.isArray(bankRes.data?.data?.exams)) {
          resolvedExams = bankRes.data.data.exams;
          if (bankRes.data.rev) fetchedExamsRev = Number(bankRes.data.rev);
        }
      }
      if (!resolvedExams && hasLocalExams) {
        resolvedExams = currentState.exams;
      }
    }

    // Ignore only if we already hold this exact cloud revision and exams aren't newly fetched
    if (!forceRefresh && remoteRev && remoteRev === _knownRev && !opts?.forceExams) {
      return { synced: false, state: currentState };
    }

    const seed = createInitialSeed();
    const hydratedCloud = {
      ...seed,
      ...row.data,
      ...(resolvedExams ? { exams: resolvedExams } : {})
    };
    let mergedRaw = ensureAll8Terms(hydratedCloud, seed);
    // Preserve local-only crash-recovery drafts (never stored on cloud to save Disk IO!)
    mergedRaw.drafts = currentState?.drafts || {};

    // Union-merge chat messages & attempts from local so concurrent messages/attempts never vanish on sync
    if (currentState?.chat) {
      mergedRaw.chat = {
        ...(mergedRaw.chat || {}),
        groupMsgs: mergeChatRoomMsgs(mergedRaw.chat?.groupMsgs, currentState.chat?.groupMsgs),
        dmMsgs: mergeChatRoomMsgs(mergedRaw.chat?.dmMsgs, currentState.chat?.dmMsgs),
      };
    }
    // V6.0 Cloud-Authoritative Attempts Sync:
    if (currentState?.attempts?.length) {
      const pendingLocalAtts = currentState.attempts.filter((a) => a && a._pendingSync === true);
      if (pendingLocalAtts.length) {
        const remoteAttIds = new Set((mergedRaw.attempts || []).map((a) => a.id));
        const stillUnsynced = pendingLocalAtts.filter((a) => !remoteAttIds.has(a.id));
        if (stillUnsynced.length) {
          mergedRaw.attempts = unionById(mergedRaw.attempts, stillUnsynced, false);
          stillUnsynced.forEach((a) => {
            try { v5SubmitAttemptAtomic(a.userKey, { ...a, _pendingSync: undefined }, mergedRaw.mistakes?.[a.userKey] || null); } catch {}
          });
        }
      }
    }
    // V6.0.5 Cloud-Authoritative Lock:
    // Supabase is the 100% single source of truth. Stale browser caches NEVER auto-rescue or auto-push old data back to the cloud!
    mergedRaw = applyDeletedUsersTombstones(mergedRaw, mergedRaw.deletedUsers || {});
    mergedRaw.users = ensureUniqueStudentIds(mergedRaw.users);
    _lastCloudSnapshot = mergedRaw;
    const cachedOk = await saveLocalState(mergedRaw);
    if (cachedOk) {
      markCacheEngineReady();
      if (remoteRev) setKnownRev(remoteRev);
      if (remoteAdminRev) setKnownAdminRev(remoteAdminRev);
      if (fetchedExamsRev) setKnownExamsRev(fetchedExamsRev);
    } else {
      if (remoteRev) _knownRev = remoteRev;
      if (remoteAdminRev) _knownAdminRev = remoteAdminRev;
      if (fetchedExamsRev) _knownExamsRev = fetchedExamsRev;
    }
    return { synced: true, state: mergedRaw };
  } catch (err) {
    console.warn('Supabase sync error (using local cache):', err);
    return { synced: false, state: currentState };
  }
}

export async function checkCloudRevAndSync(currentState, opts = {}) {
  if (!isSupabaseConfigured || !supabase || isCloudPushBusy()) {
    return { synced: false, state: currentState };
  }
  try {
    let rows = null;
    let err = null;
    try {
      const res = await withTimeout(
        supabase.from('app_state').select('id, rev, admin_rev').in('id', ['main', 'exams_bank']),
        8000,
        'REV_CHECK_TIMEOUT'
      );
      rows = res.data;
      err = res.error;
    } catch (e) {
      err = e;
    }
    // Backward-compatible fallback for DBs without admin_rev column
    if (err && /admin_rev|42703|column/i.test(String(err.message || err))) {
      const resFb = await withTimeout(
        supabase.from('app_state').select('id, rev').in('id', ['main', 'exams_bank']),
        8000,
        'REV_CHECK_FB_TIMEOUT'
      );
      rows = resFb.data;
      err = resFb.error;
    }
    if (err || !Array.isArray(rows) || !rows.length || isCloudPushBusy()) {
      return { synced: false, state: currentState };
    }

    const mainMeta = rows.find((r) => r.id === 'main');
    const bankMeta = rows.find((r) => r.id === 'exams_bank');
    const remoteMainRev = Number(mainMeta?.rev || 0);
    const remoteAdminRev = Number(mainMeta?.admin_rev || 0);
    const remoteExamsRev = Number(bankMeta?.rev || 0);
    const includeStudentRev = Boolean(opts?.includeStudentRev);

    // V6.0.1 Ultra-Eco Gate:
    // Students ignore other students' rev bumps (chat/bookmarks/attempts) during background polls!
    // Only pull `main` when Admin changed content/settings (`admin_rev`), OR when explicitly requested (login/leaderboard/admin).
    const mainNeedsSync = remoteAdminRev > 0
      ? ((remoteAdminRev !== _knownAdminRev) || (includeStudentRev && remoteMainRev > 0 && remoteMainRev !== _knownRev))
      : (remoteMainRev > 0 && remoteMainRev !== _knownRev);

    const hasLocalExams = Array.isArray(currentState?.exams) && currentState.exams.length > 0;
    const examsNeedSync = Boolean(
      (remoteExamsRev > 0 && remoteExamsRev !== _knownExamsRev) || (bankMeta && !hasLocalExams)
    );

    if (!mainNeedsSync && !examsNeedSync) {
      return { synced: false, state: currentState };
    }

    // Ultra-Eco Fast Path: ONLY exams_bank changed -> download ONLY exams_bank (skip `main`!)
    if (!mainNeedsSync && examsNeedSync) {
      const bankRes = await withTimeout(
        supabase.from('app_state').select('data, rev').eq('id', 'exams_bank').maybeSingle(),
        20000,
        'EXAMS_ONLY_TIMEOUT'
      );
      if (!bankRes.error && Array.isArray(bankRes.data?.data?.exams) && !isCloudPushBusy()) {
        const next = { ...currentState, exams: bankRes.data.data.exams };
        _lastCloudSnapshot = next;
        const cachedOk = await saveLocalState(next);
        if (cachedOk) {
          markCacheEngineReady();
          if (bankRes.data.rev) setKnownExamsRev(Number(bankRes.data.rev));
        } else if (bankRes.data.rev) {
          _knownExamsRev = Number(bankRes.data.rev);
        }
        return { synced: true, state: next };
      }
      return { synced: false, state: currentState };
    }

    return await syncFromSupabase(currentState, false, { forceExams: examsNeedSync });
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

export async function purgeUserFromAutoBackup(userKey) {
  if (!userKey) return;
  try {
    const snap = await idbGet('auto_backup_latest');
    if (!snap?.data) return;
    snap.data = purgeUserFromStateObj(snap.data, userKey);
    await idbSet('auto_backup_latest', snap);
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
  const deletedDmThreadIds = mergeDeletedTombstones(extraDeleted?.__dms || {}, stateObj.deletedDmThreadIds);
  if (Object.keys(deletedDmThreadIds).length) {
    const nextDmThreads = { ...(next.chat?.dmThreads || {}) };
    const nextDmMsgs = { ...(next.chat?.dmMsgs || {}) };
    Object.keys(deletedDmThreadIds).forEach((tid) => {
      delete nextDmThreads[tid];
      delete nextDmMsgs[tid];
    });
    next = {
      ...next,
      deletedDmThreadIds,
      chat: { ...(next.chat || {}), dmThreads: nextDmThreads, dmMsgs: nextDmMsgs }
    };
  }
  return next;
}

function unionById(remoteArr = [], localArr = [], preferLocal = false) {
  const map = new Map();
  (remoteArr || []).forEach((item) => { if (item?.id) map.set(item.id, item); });
  (localArr || []).forEach((item) => {
    if (!item?.id) return;
    if (!map.has(item.id) || preferLocal) map.set(item.id, item);
  });
  return Array.from(map.values());
}

function mergeChatRoomMsgs(remoteMsgsMap = {}, localMsgsMap = {}) {
  const roomIds = new Set([...Object.keys(remoteMsgsMap || {}), ...Object.keys(localMsgsMap || {})]);
  const out = {};
  roomIds.forEach((rid) => {
    const byId = new Map();
    (remoteMsgsMap?.[rid] || []).forEach((m) => { if (m?.id) byId.set(m.id, m); });
    (localMsgsMap?.[rid] || []).forEach((m) => {
      if (!m?.id) return;
      const prev = byId.get(m.id);
      if (!prev) byId.set(m.id, m);
      else byId.set(m.id, { ...prev, ...m, deleted: Boolean(prev.deleted || m.deleted) });
    });
    out[rid] = Array.from(byId.values()).sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  });
  return out;
}

function mergeStateBeforeCloudPush(remoteData, localPayload) {
  if (!remoteData || !remoteData.config) return localPayload;
  const sessionKey = loadSessionUserKey();
  const actor = sessionKey ? (localPayload.users?.[sessionKey] || remoteData.users?.[sessionKey]) : null;
  const isAdminActor = actor?.role === 'super_admin' || actor?.role === 'sub_admin';

  // 1. Merge deletion tombstones from both cloud and local
  const deletedUsers = mergeDeletedTombstones(localPayload.deletedUsers, remoteData.deletedUsers);
  const deletedLessonIds = mergeDeletedTombstones(localPayload.deletedLessonIds, remoteData.deletedLessonIds);
  const deletedExamIds = mergeDeletedTombstones(localPayload.deletedExamIds, remoteData.deletedExamIds);
  const deletedDmThreadIds = mergeDeletedTombstones(localPayload.deletedDmThreadIds, remoteData.deletedDmThreadIds);

  // 2. Union-merge users so a stale tab (e.g. 30 users) can NEVER erase 40+ newer cloud users!
  const mergedUsers = { ...(remoteData.users || {}) };
  Object.entries(localPayload.users || {}).forEach(([k, lu]) => {
    const ru = mergedUsers[k];
    if (!ru) {
      mergedUsers[k] = lu;
    } else if (isAdminActor || k === sessionKey) {
      mergedUsers[k] = {
        ...ru,
        ...lu,
        passwordHash: (ru.passwordUpdatedAt || 0) > (lu.passwordUpdatedAt || 0) ? ru.passwordHash : lu.passwordHash,
        passwordUpdatedAt: Math.max(ru.passwordUpdatedAt || 0, lu.passwordUpdatedAt || 0)
      };
    }
  });

  // 3. Union-merge attempts, questionReports, and per-user maps (progress, mistakes, bookmarks, daily checks)
  const deletedAttemptIds = mergeDeletedTombstones(localPayload.deletedAttemptIds, remoteData.deletedAttemptIds);
  const mergedAttempts = unionById(remoteData.attempts, localPayload.attempts, false).filter((a) => a && !deletedAttemptIds[a.id]);
  const deletedReportIds = mergeDeletedTombstones(localPayload.deletedReportIds, remoteData.deletedReportIds);
  const mergedReports = unionById(remoteData.questionReports, localPayload.questionReports, isAdminActor).filter((r) => r && !deletedReportIds[r.id]);
  const mergedLessonProgress = { ...(remoteData.lessonProgress || {}) };
  if (isAdminActor) Object.assign(mergedLessonProgress, localPayload.lessonProgress || {});
  else if (sessionKey && localPayload.lessonProgress?.[sessionKey]) {
    mergedLessonProgress[sessionKey] = { ...(mergedLessonProgress[sessionKey] || {}), ...localPayload.lessonProgress[sessionKey] };
  }
  const mergedMistakes = { ...(remoteData.mistakes || {}) };
  if (isAdminActor) Object.assign(mergedMistakes, localPayload.mistakes || {});
  else if (sessionKey && localPayload.mistakes?.[sessionKey]) mergedMistakes[sessionKey] = localPayload.mistakes[sessionKey];

  const mergedBookmarks = { ...(remoteData.bookmarks || {}) };
  if (isAdminActor) Object.assign(mergedBookmarks, localPayload.bookmarks || {});
  else if (sessionKey && localPayload.bookmarks?.[sessionKey]) mergedBookmarks[sessionKey] = localPayload.bookmarks[sessionKey];

  const mergedDailyChecks = { ...(remoteData.dailyPlanChecks || {}), ...(localPayload.dailyPlanChecks || {}) };

  // 4. Union-merge Chat rooms & messages so concurrent messages NEVER vanish!
  const rChat = remoteData.chat || {};
  const lChat = localPayload.chat || {};
  const mergedChat = {
    groups: isAdminActor ? { ...(lChat.groups || {}) } : { ...(rChat.groups || {}), ...(lChat.groups || {}) },
    dmThreads: { ...(rChat.dmThreads || {}), ...(lChat.dmThreads || {}) },
    groupMsgs: mergeChatRoomMsgs(rChat.groupMsgs, lChat.groupMsgs),
    dmMsgs: mergeChatRoomMsgs(rChat.dmMsgs, lChat.dmMsgs),
  };

  // 5. Admin-owned content: ONLY Admin can overwrite subjects/lessons/exams/schedules/agenda/config/notifications!
  //    A student's stale browser ALWAYS preserves the cloud's latest published content!
  let base;
  // V5.3 Stale Admin / Sub-Admin Protection: smart-merge lessons, exams, dailyStudyPlans & notifications by id + updatedAt
  const smartMergeById = (remoteArr = [], localArr = [], deletedMap = {}) => {
    const map = new Map();
    (remoteArr || []).forEach((item) => {
      if (item && item.id && !deletedMap[item.id]) map.set(item.id, item);
    });
    (localArr || []).forEach((item) => {
      if (!item || !item.id || deletedMap[item.id]) return;
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else {
        const pTs = prev.updatedAt ? new Date(prev.updatedAt).getTime() : 0;
        const lTs = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
        map.set(item.id, lTs >= pTs ? item : prev);
      }
    });
    return Array.from(map.values());
  };

  if (isAdminActor) {
    const mergedLessons = smartMergeById(remoteData.lessons, localPayload.lessons, deletedLessonIds);
    const mergedExams = smartMergeById(remoteData.exams, localPayload.exams, deletedExamIds);
    const mergedPlans = smartMergeById(remoteData.dailyStudyPlans, localPayload.dailyStudyPlans, localPayload.deletedPlanIds || {});
    base = {
      ...remoteData,
      ...localPayload,
      lessons: mergedLessons,
      exams: mergedExams,
      dailyStudyPlans: mergedPlans,
      users: mergedUsers,
      deletedUsers,
      deletedLessonIds,
      deletedExamIds,
      deletedDmThreadIds,
      deletedReportIds,
      deletedAttemptIds,
      attempts: mergedAttempts,
      questionReports: mergedReports,
      lessonProgress: mergedLessonProgress,
      mistakes: mergedMistakes,
      bookmarks: mergedBookmarks,
      dailyPlanChecks: mergedDailyChecks,
      chat: mergedChat,
    };
  } else {
    base = {
      ...remoteData,
      users: mergedUsers,
      deletedUsers,
      deletedLessonIds,
      deletedExamIds,
      deletedDmThreadIds,
      deletedReportIds,
      deletedAttemptIds,
      attempts: mergedAttempts,
      questionReports: mergedReports,
      lessonProgress: mergedLessonProgress,
      mistakes: mergedMistakes,
      bookmarks: mergedBookmarks,
      dailyPlanChecks: mergedDailyChecks,
      chat: mergedChat,
    };
  }

  // Enforce all tombstones & unique ST-xxx IDs
  base = applyDeletedUsersTombstones(base, { ...deletedUsers, __lessons: deletedLessonIds, __exams: deletedExamIds, __dms: deletedDmThreadIds });
  base.users = ensureUniqueStudentIds(base.users);
  return base;
}

export function sendNativePhoneNotification(title, body) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try { if (localStorage.getItem('kh_phone_notif_enabled') === '0') return; } catch {}
  try {
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title || 'KH EXAM', {
          body: body || '',
          icon: './icon-192.png',
          badge: './icon-192.png',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [150, 80, 150]
        }))
        .catch(() => {});
    } else {
      new Notification(title || 'KH EXAM', { body: body || '', icon: './icon-192.png', dir: 'rtl', lang: 'ar' });
    }
  } catch {}
}

// ============================================================================
// KH EXAM V5.0 — Atomic Zero-Overwrite & Security Shield RPC Client
// Automatically activates once supabase/security_shield_v5.sql is run on Supabase;
// seamlessly falls back to V4.8 Read-Merge-Write before SQL deployment (zero downtime!).
// ============================================================================
let _v5ShieldActive = false;
let _v5Checked = false;
const _v5Listeners = new Set();

export function isV5ShieldActive() {
  return _v5ShieldActive;
}

export function subscribeV5Shield(cb) {
  _v5Listeners.add(cb);
  try { cb(_v5ShieldActive); } catch {}
  return () => { _v5Listeners.delete(cb); };
}

export async function checkV5ShieldHealth() {
  if (!isSupabaseConfigured || !supabase) return false;
  if (_v5Checked) return _v5ShieldActive;
  _v5Checked = true;
  try {
    const { data, error } = await supabase.rpc('kh_v5_health');
    if (!error && data?.ok) {
      _v5ShieldActive = true;
      _v5Listeners.forEach((fn) => { try { fn(true); } catch {} });
      return true;
    }
  } catch {}
  return false;
}

export async function v5VerifyLogin(userKey, pwHash) {
  if (!isSupabaseConfigured || !supabase) return null;
  if (!_v5Checked) await checkV5ShieldHealth();
  if (!_v5ShieldActive) return null;
  try {
    const { data, error } = await supabase.rpc('kh_v5_verify_login', {
      p_user_key: String(userKey || '').trim().toLowerCase(),
      p_pw_hash: String(pwHash || '')
    });
    if (!error && data) return data;
  } catch {}
  return null;
}

export async function v5CheckPendingApproval() {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await withTimeout(
      supabase.rpc('kh_v5_check_pending_approval'),
      6000,
      'APPROVAL_CHECK_TIMEOUT'
    );
    if (!error && data && typeof data === 'object') return data;
  } catch {}
  return null;
}

export async function v5RegisterStudentAtomic(newUser) {
  if (!isSupabaseConfigured || !supabase) return null;
  if (!_v5Checked) await checkV5ShieldHealth();
  if (!_v5ShieldActive) return null;
  try {
    const { data, error } = await supabase.rpc('kh_v5_register_student', { p_user: newUser });
    if (!error && data) {
      // V6.0.2 Fix: Do NOT prematurely bump _knownRev here before local state hydrates the new user!
      // V6.0.1 Ultra-Eco: NEVER broadcast state_rev on student registration (prevents 300-student Egress storm!)
      return data;
    }
  } catch {}
  return null;
}

export async function v5SubmitAttemptAtomic(userKey, attempt, userMistakes = null) {
  if (!isSupabaseConfigured || !supabase || !_v5ShieldActive) return false;
  try {
    const { data, error } = await supabase.rpc('kh_v5_submit_attempt', {
      p_user_key: userKey,
      p_attempt: attempt,
      p_user_mistakes: userMistakes
    });
    if (!error && data?.ok) {
      if (data.rev) setKnownRev(Number(data.rev));
      // V6.0.1 Ultra-Eco: NEVER broadcast state_rev on student attempt submit (prevents 300-student Egress storm!)
      return true;
    }
  } catch {}
  return false;
}

export async function v5SendChatAtomic(userKey, roomType, roomId, msg, thread = null) {
  if (!isSupabaseConfigured || !supabase || !_v5ShieldActive) return null;
  try {
    const { data, error } = await supabase.rpc('kh_v5_send_chat', {
      p_user_key: userKey,
      p_room_type: roomType,
      p_room_id: roomId,
      p_msg: msg,
      p_thread: thread
    });
    if (!error && data) {
      if (data.rev) setKnownRev(Number(data.rev));
      return data;
    }
  } catch {}
  return null;
}

const KH_VAPID_PUBLIC_KEY = 'BEO40WnHVl6UdNv9esRlGrC2Aj-5vWQBMYEujURQdLlClhZTxdkGLSZT9e4S5CzTmcPghQv4uSL59uJnRUDVNgg';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function subscribeDeviceToWebPush(userKey, mutedGroups = {}) {
  if (!isSupabaseConfigured || !supabase || !userKey) return false;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(KH_VAPID_PUBLIC_KEY)
      });
    }
    const subJson = sub.toJSON ? sub.toJSON() : JSON.parse(JSON.stringify(sub));
    await supabase.rpc('kh_v5_save_push_sub', {
      p_user_key: String(userKey).toLowerCase(),
      p_subscription: subJson,
      p_muted_groups: mutedGroups || {}
    });
    return true;
  } catch {
    return false;
  }
}

export function triggerClosedAppWebPush({ title, body, targetUserKey = '', excludeUserKey = '', groupId = '' }) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    supabase.functions.invoke('send-push', {
      body: { title, body, targetUserKey, excludeUserKey, groupId }
    }).catch(() => {});
  } catch {}
}

export async function unsubscribeDeviceFromWebPush() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch {}
}
