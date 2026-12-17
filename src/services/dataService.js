import { supabase, isSupabaseConfigured } from './supabaseClient';
import { createInitialSeed } from './seedData';
import { INITIAL_QUESTION_BANK_EXAMS } from './questionBank';
import { LIVE_MIGRATED_SUBJECTS, LIVE_MIGRATED_LESSONS, LIVE_MIGRATED_CONFIG } from './liveMigrationData';

const STORAGE_KEY = 'kh_exam_pro_v3_state';
const SESSION_KEY = 'kh_exam_pro_v3_session';
const LIVE_MIGRATION_VERSION = 2;

/**
 * Ensures all 8 standard university terms (Years 1–4 × 2 Terms) always exist,
 * and seamlessly upgrades older browser localStorage caches with the complete
 * live migrated data (22 exams / 1,161 Qs, 9 Law lessons, 5 subjects / 35 chapters)
 * without overwriting any custom items the admin added locally.
 */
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

  // Auto-upgrade older localStorage caches to LIVE_MIGRATION_VERSION (22 exams, 9 lessons, 35 chapters)
  if ((state.migrationVersion || 0) < LIVE_MIGRATION_VERSION || (nextExams.length === 0 && nextLessons.length === 0)) {
    // 1. Merge subjects & chapters (upgrade existing 5 subjects with all 35 live chapters, keep any custom ones)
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

    // 2. Merge lessons (replace old demo lesson with all 9 real live Law lessons, preserve any custom admin lessons)
    const liveLesIds = new Set(LIVE_MIGRATED_LESSONS.map((l) => l.id));
    const customLessons = nextLessons.filter((l) => l.id !== 'les_law_ch1_m1' && !liveLesIds.has(l.id));
    nextLessons = [...LIVE_MIGRATED_LESSONS, ...customLessons];

    // 3. Merge exams (upgrade to all 22 live exams / 1,161 verified questions, preserve any custom admin exams)
    const liveExamIds = new Set(INITIAL_QUESTION_BANK_EXAMS.map((e) => e.id));
    const customExams = nextExams.filter((e) => !liveExamIds.has(e.id));
    nextExams = [...INITIAL_QUESTION_BANK_EXAMS, ...customExams];

    // 4. Fill live WhatsApp links if empty locally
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
 * Supabase Full Bidirectional Cloud Sync Helpers
 * Automatically syncs 100% of platform state (exams, lessons, schedules, agenda, chat, users, settings)
 * across all connected Admin & Student devices via public.app_state + Realtime.
 */
let _pushTimer = null;
let _lastPushedRev = 0;

export function getLastPushedRev() {
  return _lastPushedRev;
}

export function pushStateToSupabase(nextState) {
  if (!isSupabaseConfigured || !supabase || !nextState) return;
  if (_pushTimer) clearTimeout(_pushTimer);
  _pushTimer = setTimeout(async () => {
    try {
      const rev = Date.now();
      _lastPushedRev = rev;
      await supabase.from('app_state').upsert({
        id: 'main',
        data: nextState,
        rev,
        updated_at: new Date().toISOString()
      });
    } catch (err) {
      console.warn('Supabase push warning:', err);
    }
  }, 350);
}

export async function syncFromSupabase(currentState) {
  if (!isSupabaseConfigured || !supabase) return { synced: false, state: currentState };
  try {
    const { data: row, error } = await supabase
      .from('app_state')
      .select('data, rev')
      .eq('id', 'main')
      .maybeSingle();

    if (error) throw error;

    // First-ever connection to a brand-new Supabase DB: auto-seed it with our full local state!
    if (!row || !row.data || !row.data.config) {
      const seed = createInitialSeed();
      const initial = ensureAll8Terms({ ...seed, ...currentState }, seed);
      const rev = Date.now();
      _lastPushedRev = rev;
      await supabase.from('app_state').upsert({
        id: 'main',
        data: initial,
        rev,
        updated_at: new Date().toISOString()
      });
      saveLocalState(initial);
      return { synced: true, state: initial };
    }

    // Ignore echo of our own push
    if (row.rev && Number(row.rev) === _lastPushedRev) {
      return { synced: false, state: currentState };
    }

    const seed = createInitialSeed();
    const merged = ensureAll8Terms({ ...seed, ...row.data }, seed);
    saveLocalState(merged);
    return { synced: true, state: merged };
  } catch (err) {
    console.warn('Supabase sync error (using local cache):', err);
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
