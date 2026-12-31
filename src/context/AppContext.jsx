import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  loadLocalState, loadLocalStateAsync, saveLocalState, isCacheEngineReady, loadSessionUserKey, saveSessionUserKey,
  syncFromSupabase, checkCloudRevAndSync, getKnownRev, pushStateToSupabase, pushNotificationToSupabase, pushAttemptToSupabase, isCloudPushBusy, holdIncomingSync, setLiveBroadcastChannel, broadcastLiveSignal, purgeUserFromStateObj, purgeUserFromAutoBackup, subscribeCloudSyncState, sendNativePhoneNotification, checkV5ShieldHealth, subscribeV5Shield, v5SubmitAttemptAtomic, subscribeDeviceToWebPush, unsubscribeDeviceFromWebPush, triggerClosedAppWebPush
} from '../services/dataService';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import { uid } from '../utils/crypto';
import { isExamLiveBySchedule } from '../utils/formatters';
import { getOrCreateDeviceId, findExistingDeviceAccount } from '../utils/deviceLock';
import { shuffleQuestionsBlockAware } from '../utils/examShuffle';

const AppContext = createContext(null);

const ALL_ABOVE_REGEX = /جميع\s*(ما\s*سبق|الإجابات|الاختيارات|العبارات|ما\s*ذكر)|كل\s*ما\s*سبق|لا\s*شيء\s*مما\s*سبق|غير\s*ذلك|أ\s*و\s*ب|أ\s*،\s*ب|كلا\s*من|all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s+a\s+and\s+b/i;

export function hasAllAboveOption(options = []) {
  return Array.isArray(options) && options.some((opt) => ALL_ABOVE_REGEX.test(String(opt || '')));
}

export function isTrueFalseQuestion(q) {
  if (!q) return false;
  if (q.type === 'tf') return true;
  const opts = q.options || [];
  if (opts.length !== 2) return false;
  const joined = opts.map((o) => String(o || '').trim().toLowerCase()).join('|');
  return /(صواب|صح|صحيح|true)/.test(joined) && /(خطأ|خطا|غلط|false)/.test(joined);
}

function fisherYates(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function prepareExamQuestions(rawQuestions = [], shuffle = true) {
  const indexed = (rawQuestions || []).map((q, i) => ({
    ...q,
    origIdx: typeof q.origIdx === 'number' ? q.origIdx : i
  }));
  if (!shuffle) return indexed;

  // V6.0 Block-Aware Shuffle: keeps linked case-study groups (groupId & sequential Arabic cues) strictly together in order!
  const shuffledQs = indexed.length > 1 ? shuffleQuestionsBlockAware(indexed, false) : indexed;
  return shuffledQs.map((q) => {
    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length <= 2 || isTrueFalseQuestion(q) || hasAllAboveOption(opts)) {
      return q;
    }
    const perm = fisherYates(opts.map((_, idx) => idx));
    const newOptions = perm.map((oldIdx) => opts[oldIdx]);
    const newCorrect = perm.indexOf(q.correct);
    return {
      ...q,
      options: newOptions,
      correct: newCorrect >= 0 ? newCorrect : q.correct
    };
  });
}

const NAV_KEY = 'kh_exam_pro_v3_nav';
function loadNavState() {
  try {
    const raw = sessionStorage.getItem(NAV_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed.view === 'exam') parsed.view = parsed.activeSubjectId ? 'subject' : 'home';
    return parsed;
  } catch {
    return {};
  }
}

export function AppProvider({ children }) {
  const [state, setState] = useState(() => loadLocalState());
  const stateRef = useRef(state);
  stateRef.current = state;
  const idbHydratedRef = useRef(false);
  const [bootReady, setBootReady] = useState(false);

  const [currentUserKey, setCurrentUserKey] = useState(() => loadSessionUserKey());
  const initialNav = useMemo(() => loadNavState(), []);
  const [view, setView] = useState(() => initialNav.view || 'home');
  const [activeSubjectId, setActiveSubjectId] = useState(() => initialNav.activeSubjectId || null);
  const [activeLessonId, setActiveLessonId] = useState(() => initialNav.activeLessonId || null);
  const [activeExamSession, setActiveExamSession] = useState(null);
  const [adminTab, setAdminTab] = useState(() => initialNav.adminTab || 'exams');
  const [returnTarget, setReturnTarget] = useState(null); // e.g. { view: 'admin', adminTab: 'lessons' }
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('kh_theme') !== 'light');
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  const userKeyRef = useRef(currentUserKey);
  userKeyRef.current = currentUserKey;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [cloudMode, setCloudMode] = useState(isSupabaseConfigured ? 'supabase' : 'local');
  const [cloudSyncStatus, setCloudSyncStatus] = useState('idle');
  const [phoneNotifPerm, setPhoneNotifPerm] = useState(() => (typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'));
  const [phoneNotifEnabled, setPhoneNotifEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('kh_phone_notif_enabled');
      if (saved === '0') return false;
      if (saved === '1') return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
      return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
    } catch { return false; }
  });
  const [mutedChatGroups, setMutedChatGroups] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kh_muted_chat_groups') || '{}'); } catch { return {}; }
  });

  const toggleMuteChatGroup = useCallback((gid) => {
    if (!gid) return;
    setMutedChatGroups((prev) => {
      const next = { ...prev, [gid]: !prev[gid] };
      try { localStorage.setItem('kh_muted_chat_groups', JSON.stringify(next)); } catch {}
      const me = loadSessionUserKey();
      if (me && typeof Notification !== 'undefined' && Notification.permission === 'granted') subscribeDeviceToWebPush(me, next);
      return next;
    });
  }, []);

  const requestPhoneNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    try {
      const perm = await Notification.requestPermission();
      setPhoneNotifPerm(perm);
      if (perm === 'granted') {
        try { localStorage.setItem('kh_phone_notif_enabled', '1'); } catch {}
        setPhoneNotifEnabled(true);
        const me = loadSessionUserKey();
        let muted = {};
        try { muted = JSON.parse(localStorage.getItem('kh_muted_chat_groups') || '{}'); } catch {}
        if (me) subscribeDeviceToWebPush(me, muted);
        sendNativePhoneNotification('KH EXAM ✓', 'تم تفعيل إشعارات الهاتف الكاملة بنجاح (حتى والتطبيق مقفول)!');
      }
      return perm;
    } catch {
      return 'denied';
    }
  }, []);

  const togglePhoneNotifications = useCallback(async () => {
    if (phoneNotifEnabled) {
      try { localStorage.setItem('kh_phone_notif_enabled', '0'); } catch {}
      setPhoneNotifEnabled(false);
      await unsubscribeDeviceFromWebPush();
      return 'disabled';
    }
    return await requestPhoneNotifications();
  }, [phoneNotifEnabled, requestPhoneNotifications]);
  useEffect(() => subscribeCloudSyncState(setCloudSyncStatus), []);

  useEffect(() => {
    try {
      sessionStorage.setItem(NAV_KEY, JSON.stringify({ view, adminTab, activeSubjectId, activeLessonId }));
    } catch {}
  }, [view, adminTab, activeSubjectId, activeLessonId]);

  useEffect(() => { if (view === 'chat') setUnreadChatCount(0); }, [view]);
  const lastLbSyncRef = useRef(0);
  useEffect(() => {
    if (view !== 'leaderboard' || !isSupabaseConfigured || !supabase) return;
    if (Date.now() - lastLbSyncRef.current < 60000) return;
    lastLbSyncRef.current = Date.now();
    checkCloudRevAndSync(stateRef.current, { includeStudentRev: true }).then(({ synced, state: next }) => {
      if (synced) {
        stateRef.current = next;
        setState(next);
      }
    });
  }, [view]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('kh_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const syncNow = useCallback(async (forceRefresh = false, opts = {}) => {
    if (!isSupabaseConfigured || !supabase) return stateRef.current;
    const hasWarmCache = Boolean(idbHydratedRef.current && isCacheEngineReady() && getKnownRev() && stateRef.current?.config && (stateRef.current?.subjects || []).length > 0);
    const { synced, state: next } = (!forceRefresh && hasWarmCache)
      ? await checkCloudRevAndSync(stateRef.current, { includeStudentRev: true, ...opts })
      : await syncFromSupabase(stateRef.current, forceRefresh, opts);
    if (synced) {
      stateRef.current = next;
      setState(next);
      setCloudMode('supabase');
    }
    return next;
  }, []);

  // Initial Supabase sync + Realtime + smart rev polling (strictly respects push lock)
  const [v5ShieldActive, setV5ShieldActive] = useState(false);
  useEffect(() => subscribeV5Shield(setV5ShieldActive), []);
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      loadLocalStateAsync().then(({ fromCache, state: cachedState }) => {
        if (fromCache) {
          idbHydratedRef.current = true;
          stateRef.current = cachedState;
          setState(cachedState);
        }
        setBootReady(true);
      }).catch(() => setBootReady(true));
      return;
    }
    checkV5ShieldHealth();
    // V6.0.8 Titanium Boot Sync: Hydrate full state from IndexedDB (~10ms) BEFORE validating session or rendering UI (0 KB Egress + zero logout on refresh!)
    let bootCancelled = false;
    (async () => {
      try {
        const { fromCache, state: cachedState } = await loadLocalStateAsync();
        if (bootCancelled) return;
        if (fromCache) {
          idbHydratedRef.current = true;
          stateRef.current = cachedState;
          setState(cachedState);
          setBootReady(true);
        }
        const hasWarmCache = Boolean(fromCache && isCacheEngineReady() && getKnownRev() && cachedState?.config && (cachedState?.subjects || []).length > 0);
        const { synced, state: next } = hasWarmCache
          ? await checkCloudRevAndSync(cachedState)
          : await syncFromSupabase(stateRef.current, true, { forceExams: true });
        if (bootCancelled) return;
        if (synced) {
          idbHydratedRef.current = true;
          stateRef.current = next;
          setState(next);
        }
        setCloudMode('supabase');
      } finally {
        if (!bootCancelled) setBootReady(true);
      }
    })();

    let revSyncTimer = null;
    let lastFullRevSyncAt = 0;
    const scheduleJitteredRevSync = (incomingRev) => {
      if (isCloudPushBusy()) return;
      if (incomingRev && Number(incomingRev) === getKnownRev()) return;
      if (revSyncTimer) return; // Coalesce rapid admin bursts into ONE staggered sync
      const activeKey = loadSessionUserKey();
      const activeRole = activeKey ? stateRef.current?.users?.[activeKey]?.role : '';
      const isAdmViewer = activeRole === 'super_admin' || activeRole === 'sub_admin';
      const minGap = isAdmViewer ? 3000 : 18000;
      const waitCooldown = Math.max(0, minGap - (Date.now() - lastFullRevSyncAt));
      // Spread up to 1,000 students gently over 1.5s–11s so Postgres NEVER sees a thundering herd!
      const jitterMs = isAdmViewer ? 350 : (1500 + Math.floor(Math.random() * 9500));
      revSyncTimer = setTimeout(() => {
        revSyncTimer = null;
        if (isCloudPushBusy()) return;
        lastFullRevSyncAt = Date.now();
        checkCloudRevAndSync(stateRef.current).then(({ synced, state: next }) => {
          if (synced) {
            stateRef.current = next;
            setState(next);
          }
        });
      }, waitCooldown + jitterMs);
    };

    const channel = supabase
      .channel('kh-exam-live', { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'state_rev' }, ({ payload }) => {
        scheduleJitteredRevSync(payload?.rev);
      })
      .on('broadcast', { event: 'chat_msg' }, ({ payload }) => {
        if (!payload?.msg || !payload?.roomId || !payload?.key) return;
        const { key, roomId, msg, thread } = payload;
        const cur = stateRef.current;
        const existing = cur.chat?.[key]?.[roomId] || [];
        if (existing.some((m) => m.id === msg.id)) return;
        const nextThreads = { ...(cur.chat?.dmThreads || {}) };
        if (thread) nextThreads[roomId] = thread;
        else if (key === 'dmMsgs' && nextThreads[roomId]) nextThreads[roomId] = { ...nextThreads[roomId], updatedAt: msg.createdAt };
        const next = {
          ...cur,
          chat: {
            ...(cur.chat || {}),
            dmThreads: nextThreads,
            [key]: { ...(cur.chat?.[key] || {}), [roomId]: [...existing, msg] }
          }
        };
        holdIncomingSync(5500);
        stateRef.current = next;
        setState(next);
        saveLocalState(next);
        if (msg.senderKey !== userKeyRef.current && viewRef.current !== 'chat') {
          setUnreadChatCount((c) => c + 1);
          const locLabel = key === 'groupMsgs'
            ? (payload.groupName || cur.chat?.groups?.[roomId]?.name || 'الجروب')
            : 'الشات المباشر';
          const toastMsg = key === 'groupMsgs'
            ? `💬 ${msg.senderName} في جروب «${locLabel}»`
            : `💬 رسالة جديدة من ${msg.senderName} (${locLabel})`;
          let isMuted = false;
          try { isMuted = Boolean(key === 'groupMsgs' && JSON.parse(localStorage.getItem('kh_muted_chat_groups') || '{}')[roomId]); } catch {}
          if (!isMuted) {
            setToast({ message: toastMsg, type: 'info', id: Date.now() });
            setTimeout(() => setToast((t) => (t && t.message === toastMsg ? null : t)), 4000);
            sendNativePhoneNotification(toastMsg, (msg.text || '').slice(0, 120));
          }
        }
      })
      .on('broadcast', { event: 'notif' }, ({ payload }) => {
        if (!payload?.id) return;
        const cur = stateRef.current;
        if ((cur.notifications || []).some((n) => n.id === payload.id)) return;
        const next = { ...cur, notifications: [payload, ...(cur.notifications || [])].slice(0, 50) };
        stateRef.current = next;
        setState(next);
        saveLocalState(next);
        const me = loadSessionUserKey();
        if (!payload.targetUserKey || payload.targetUserKey === me) {
          sendNativePhoneNotification(payload.title || 'إشعار جديد — KH EXAM', payload.message || '');
        }
      })
      .on('broadcast', { event: 'notif_update' }, ({ payload }) => {
        if (!payload?.refId) return;
        const cur = stateRef.current;
        let updated = false;
        const nextNotifs = (cur.notifications || []).map((n) => {
          if (n.refId === payload.refId) {
            updated = true;
            return { ...n, title: payload.title ?? n.title, message: payload.message ?? n.message, updatedAt: new Date().toISOString() };
          }
          return n;
        });
        if (!updated) return;
        const next = { ...cur, notifications: nextNotifs };
        holdIncomingSync(4500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'chat_action' }, ({ payload }) => {
        if (!payload?.type) return;
        const cur = stateRef.current;
        let next = cur;
        if (payload.type === 'delete_msg') {
          const { key, roomId, msgId } = payload;
          next = {
            ...cur,
            chat: {
              ...(cur.chat || {}),
              [key]: { ...(cur.chat?.[key] || {}), [roomId]: (cur.chat?.[key]?.[roomId] || []).map((m) => (m.id === msgId ? { ...m, deleted: true } : m)) }
            }
          };
        } else if (payload.type === 'lock_group') {
          const { gid, locked } = payload;
          if (cur.chat?.groups?.[gid]) {
            next = { ...cur, chat: { ...cur.chat, groups: { ...cur.chat.groups, [gid]: { ...cur.chat.groups[gid], locked } } } };
          }
        } else if (payload.type === 'create_group' && payload.grp?.id) {
          next = { ...cur, chat: { ...(cur.chat || {}), groups: { ...(cur.chat?.groups || {}), [payload.grp.id]: payload.grp } } };
        } else if (payload.type === 'delete_group') {
          const nextG = { ...(cur.chat?.groups || {}) };
          const nextM = { ...(cur.chat?.groupMsgs || {}) };
          delete nextG[payload.gid]; delete nextM[payload.gid];
          next = { ...cur, chat: { ...cur.chat, groups: nextG, groupMsgs: nextM } };
        } else if (payload.type === 'delete_dm' && payload.tid) {
          const nextT = { ...(cur.chat?.dmThreads || {}) };
          const nextM = { ...(cur.chat?.dmMsgs || {}) };
          delete nextT[payload.tid]; delete nextM[payload.tid];
          next = { ...cur, chat: { ...cur.chat, dmThreads: nextT, dmMsgs: nextM } };
        }
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'user_unlock_device' }, ({ payload }) => {
        if (!payload?.userKey) return;
        const cur = stateRef.current;
        if (!cur.users?.[payload.userKey]) return;
        const next = {
          ...cur,
          users: { ...cur.users, [payload.userKey]: { ...cur.users[payload.userKey], deviceId: '', deviceUnlockedByAdmin: true } }
        };
        holdIncomingSync(4500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'user_rename' }, ({ payload }) => {
        if (!payload?.userKey || !payload?.fullName) return;
        const cur = stateRef.current;
        if (!cur.users?.[payload.userKey]) return;
        const next = {
          ...cur,
          users: { ...cur.users, [payload.userKey]: { ...cur.users[payload.userKey], fullName: payload.fullName } }
        };
        holdIncomingSync(4500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'user_suspend' }, ({ payload }) => {
        if (!payload?.userKey) return;
        const cur = stateRef.current;
        if (!cur.users?.[payload.userKey]) return;
        const next = { ...cur, users: { ...cur.users, [payload.userKey]: { ...cur.users[payload.userKey], suspended: Boolean(payload.suspended) } } };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'chapter_cancel' }, ({ payload }) => {
        if (!payload?.subId) return;
        const cur = stateRef.current;
        const next = {
          ...cur,
          subjects: (cur.subjects || []).map((s) => s.id === payload.subId ? {
            ...s,
            chapters: (s.chapters || []).map((c, i) => (i === payload.chIdx ? { ...c, canceled: Boolean(payload.canceled) } : c))
          } : s)
        };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'content_vis' }, ({ payload }) => {
        if (!payload?.kind) return;
        const cur = stateRef.current;
        let next = cur;
        if (payload.kind === 'exam') {
          const isPub = Boolean(payload.published);
          next = {
            ...cur,
            exams: (cur.exams || []).map((e) => (e.id === payload.id ? { ...e, published: isPub, publishAt: '', scheduledNotifSent: false } : e)),
            notifications: isPub ? cur.notifications : (cur.notifications || []).filter((n) => n.examId !== payload.id)
          };
        } else if (payload.kind === 'lesson') {
          const isPub = Boolean(payload.published);
          next = {
            ...cur,
            lessons: (cur.lessons || []).map((l) => (l.id === payload.id ? { ...l, published: isPub } : l)),
            notifications: isPub ? cur.notifications : (cur.notifications || []).filter((n) => n.lessonId !== payload.id)
          };
        } else if (payload.kind === 'hide_all_term') {
          const hiddenExamIds = new Set((cur.exams || []).filter((e) => e.termId === payload.termId && !e.isPrivateMaster).map((e) => e.id));
          const hiddenLessonIds = new Set((cur.lessons || []).filter((l) => l.termId === payload.termId).map((l) => l.id));
          next = {
            ...cur,
            exams: (cur.exams || []).map((e) => (e.termId === payload.termId && !e.isPrivateMaster ? { ...e, published: false, publishAt: '', scheduledNotifSent: false } : e)),
            lessons: (cur.lessons || []).map((l) => (l.termId === payload.termId ? { ...l, published: false } : l)),
            notifications: (cur.notifications || []).filter((n) => !hiddenExamIds.has(n.examId) && !hiddenLessonIds.has(n.lessonId))
          };
        } else if (payload.kind === 'publish_all_term') {
          next = {
            ...cur,
            exams: (cur.exams || []).map((e) => (e.termId === payload.termId && !e.isPrivateMaster ? { ...e, published: true, publishAt: '', scheduledNotifSent: false } : e)),
            lessons: (cur.lessons || []).map((l) => (l.termId === payload.termId ? { ...l, published: true } : l))
          };
        }
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'role_change' }, ({ payload }) => {
        if (!payload?.userKey || !payload?.role) return;
        const cur = stateRef.current;
        if (!cur.users?.[payload.userKey]) return;
        const next = {
          ...cur,
          users: {
            ...cur.users,
            [payload.userKey]: {
              ...cur.users[payload.userKey],
              role: payload.role,
              permissions: payload.permissions || {},
              allowedSubjects: payload.allowedSubjects || []
            }
          }
        };
        holdIncomingSync(5500);
        stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'sched_del' }, ({ payload }) => {
        if (!payload?.id) return;
        const cur = stateRef.current;
        const next = payload.kind === 'lec'
          ? { ...cur, lecturesSchedule: (cur.lecturesSchedule || []).filter((x) => x.id !== payload.id) }
          : { ...cur, examSchedules: (cur.examSchedules || []).filter((x) => x.id !== payload.id) };
        holdIncomingSync(5500);
        stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'term_change' }, ({ payload }) => {
        if (!payload?.activeTermId) return;
        const cur = stateRef.current;
        const tid = payload.activeTermId;
        const next = {
          ...cur,
          config: {
            ...cur.config,
            activeTermId: tid,
            terms: (cur.config?.terms || []).map((t) => ({
              ...t,
              status: t.id === tid ? 'active' : (t.status === 'active' ? 'completed' : t.status)
            }))
          }
        };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'clear_notifs' }, () => {
        const cur = stateRef.current;
        const next = { ...cur, notifications: [], readNotifs: {} };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'agenda_update' }, ({ payload }) => {
        if (!payload?.termId) return;
        const cur = stateRef.current;
        const next = {
          ...cur,
          academicAgenda: { ...(cur.academicAgenda || {}), [payload.termId]: payload.agenda || {} }
        };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'sched_upsert' }, ({ payload }) => {
        if (!payload?.item?.id) return;
        const cur = stateRef.current;
        const listKey = payload.kind === 'lec' ? 'lecturesSchedule' : 'examSchedules';
        const list = cur[listKey] || [];
        const exists = list.some((x) => x.id === payload.item.id);
        const nextList = exists ? list.map((x) => (x.id === payload.item.id ? payload.item : x)) : [...list, payload.item];
        const next = { ...cur, [listKey]: nextList };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'config_patch' }, ({ payload }) => {
        if (!payload) return;
        const cur = stateRef.current;
        const next = { ...cur, config: { ...(cur.config || {}), ...payload } };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'academic_patch' }, ({ payload }) => {
        if (!payload?.type) return;
        const cur = stateRef.current;
        let next = cur;
        if (payload.type === 'add_sub' && payload.sub) {
          if (!(cur.subjects || []).some((s) => s.id === payload.sub.id)) {
            next = { ...cur, subjects: [...(cur.subjects || []), payload.sub] };
          }
        } else if (payload.type === 'add_ch' && payload.subId && payload.ch) {
          next = {
            ...cur,
            subjects: (cur.subjects || []).map((s) => s.id === payload.subId ? {
              ...s,
              chapters: (s.chapters || []).some((c) => c.id === payload.ch.id) ? s.chapters : [...(s.chapters || []), payload.ch]
            } : s)
          };
        }
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'content_crud' }, ({ payload }) => {
        if (!payload?.action) return;
        const cur = stateRef.current;
        let next = cur;
        if (payload.action === 'upsert_lesson' && payload.item?.id) {
          const list = cur.lessons || [];
          const ex = list.some((x) => x.id === payload.item.id);
          next = { ...cur, lessons: ex ? list.map((x) => (x.id === payload.item.id ? payload.item : x)) : [payload.item, ...list] };
        } else if (payload.action === 'del_lesson' && payload.id) {
          next = { ...cur, lessons: (cur.lessons || []).filter((x) => x.id !== payload.id) };
        } else if (payload.action === 'upsert_exam' && payload.item?.id) {
          const list = cur.exams || [];
          const ex = list.some((x) => x.id === payload.item.id);
          next = { ...cur, exams: ex ? list.map((x) => (x.id === payload.item.id ? payload.item : x)) : [payload.item, ...list] };
        } else if (payload.action === 'del_exam' && payload.id) {
          next = { ...cur, exams: (cur.exams || []).filter((x) => x.id !== payload.id) };
        } else if (payload.action === 'del_sub' && payload.id) {
          next = { ...cur, subjects: (cur.subjects || []).filter((s) => s.id !== payload.id) };
        } else if (payload.action === 'del_ch' && payload.subId) {
          next = {
            ...cur,
            subjects: (cur.subjects || []).map((s) => s.id === payload.subId ? { ...s, chapters: (s.chapters || []).filter((_, i) => i !== payload.chIdx) } : s)
          };
        }
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'user_del' }, ({ payload }) => {
        if (!payload?.userKey) return;
        const next = purgeUserFromStateObj(stateRef.current, payload.userKey, payload.deletedAt || Date.now());
        purgeUserFromAutoBackup(payload.userKey);
        try { localStorage.removeItem(`kh_bio_${payload.userKey}`); } catch {}
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
        if (loadSessionUserKey() === payload.userKey) {
          saveSessionUserKey(null);
          setCurrentUserKey(null);
          setToast({ message: 'تم حذف هذا الحساب من قِبل الإدارة', type: 'warning', id: Date.now() });
        }
      })
      .on('broadcast', { event: 'admin_approval_req' }, ({ payload }) => {
        if (!payload?.reqObj?.id) return;
        const cur = stateRef.current;
        const next = {
          ...cur,
          config: {
            ...(cur.config || {}),
            adminSecurity: { ...(cur.config?.adminSecurity || {}), pendingApproval: payload.reqObj }
          }
        };
        holdIncomingSync(4000); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'admin_approval_res' }, ({ payload }) => {
        if (!payload?.reqId || !payload?.status) return;
        const cur = stateRef.current;
        const pa = cur.config?.adminSecurity?.pendingApproval;
        if (pa && pa.id !== payload.reqId) return;
        const nextPa = pa
          ? { ...pa, status: payload.status }
          : { id: payload.reqId, status: payload.status };
        const next = {
          ...cur,
          config: {
            ...(cur.config || {}),
            adminSecurity: { ...(cur.config?.adminSecurity || {}), pendingApproval: nextPa }
          }
        };
        holdIncomingSync(4000); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .on('broadcast', { event: 'daily_plan' }, ({ payload }) => {
        if (!payload?.plan?.id) return;
        const cur = stateRef.current;
        if ((cur.dailyStudyPlans || []).some((p) => p.id === payload.plan.id)) return;
        const next = { ...cur, dailyStudyPlans: [payload.plan, ...(cur.dailyStudyPlans || [])] };
        holdIncomingSync(5500); stateRef.current = next; setState(next); saveLocalState(next);
      })
      .subscribe();
    setLiveBroadcastChannel(channel);
    const isViewerAdmin = () => {
      const ak = loadSessionUserKey();
      const ar = ak ? stateRef.current?.users?.[ak]?.role : '';
      return ar === 'super_admin' || ar === 'sub_admin';
    };
    let lastFocusSync = 0;
    const triggerSmartSync = () => {
      // V6.0.1 Ultra-Eco: 120s cooldown + students check 90-byte admin_rev/exams_rev ONLY (live events arrive in 0.2s via Broadcast!)
      if (isCloudPushBusy() || Date.now() - lastFocusSync < 120000) return;
      lastFocusSync = Date.now();
      checkCloudRevAndSync(stateRef.current, { includeStudentRev: isViewerAdmin() }).then(({ synced, state: next }) => {
        if (synced) {
          stateRef.current = next;
          setState(next);
        }
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') triggerSmartSync();
    };
    window.addEventListener('focus', triggerSmartSync);
    window.addEventListener('online', triggerSmartSync);
    document.addEventListener('visibilitychange', onVisibility);
    // V6.0.1 Ultra-Eco: 5-minute safety check for students (checks admin_rev only!), 60s for admins
    let lastPollAt = Date.now();
    const pollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible' || isCloudPushBusy()) return;
      const adm = isViewerAdmin();
      const minPollGap = adm ? 60000 : 300000;
      if (Date.now() - lastPollAt < minPollGap) return;
      lastPollAt = Date.now();
      checkCloudRevAndSync(stateRef.current, { includeStudentRev: adm }).then(({ synced, state: next }) => {
        if (synced) {
          stateRef.current = next;
          setState(next);
        }
      });
    }, 60000);
    return () => {
      bootCancelled = true;
      if (revSyncTimer) clearTimeout(revSyncTimer);
      clearInterval(pollTimer);
      window.removeEventListener('focus', triggerSmartSync);
      window.removeEventListener('online', triggerSmartSync);
      document.removeEventListener('visibilitychange', onVisibility);
      setLiveBroadcastChannel(null);
      supabase.removeChannel(channel);
    };
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => setToast((cur) => (cur && cur.message === message ? null : cur)), 3400);
  }, []);

  /**
   * Synchronous local update + returns a Promise that resolves once Supabase confirms the write.
   * Callers can `await updateState(...)` whenever they want to confirm cloud persistence first!
   */
  const updateState = useCallback((updater, options = {}) => {
    const immediate = Boolean(options?.immediate);
    const localOnly = Boolean(options?.localOnly);
    const fullRestore = Boolean(options?.fullRestore);
    const prev = stateRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    stateRef.current = next;
    setState(next);
    saveLocalState(next);
    if (localOnly) return Promise.resolve(true);
    return pushStateToSupabase(next, immediate, fullRestore);
  }, []);

  // Automatic Scheduled-Exam Publisher + One-Time Student Notification (Fix #12)
  useEffect(() => {
    const checkDueScheduledExams = () => {
      if (isCloudPushBusy()) return;
      const cur = stateRef.current;
      const now = Date.now();
      const dueExams = (cur.exams || []).filter(
        (ex) => !ex.published && ex.publishAt && !ex.scheduledNotifSent && new Date(ex.publishAt).getTime() <= now
      );
      if (!dueExams.length) return;
      const dueIds = new Set(dueExams.map((e) => e.id));
      const newNotifs = dueExams.filter((ex) => !ex.isPrivateMaster).map((ex) => {
        const subName = (cur.subjects || []).find((s) => s.id === ex.subjectId)?.name || '';
        return {
          id: uid('notif'),
          title: `📝 امتحان مجدول الآن — ${subName}`,
          message: `تم نشر امتحان «${ex.title}» تلقائياً في موعده — اضغط للبدء الآن!`,
          examId: ex.id,
          lessonId: '',
          targetUserKey: '',
          createdAt: new Date().toISOString()
        };
      });
      const activeKey = loadSessionUserKey();
      const activeRole = activeKey ? cur.users?.[activeKey]?.role : '';
      const isAdmActor = activeRole === 'super_admin' || activeRole === 'sub_admin';
      updateState((prev) => ({
        ...prev,
        exams: (prev.exams || []).map((ex) => (dueIds.has(ex.id) ? { ...ex, published: true, scheduledNotifSent: true } : ex)),
        notifications: [...newNotifs, ...(prev.notifications || [])].slice(0, 50)
      }), isAdmActor ? { immediate: true } : { localOnly: true });
      if (isAdmActor) newNotifs.forEach((n) => pushNotificationToSupabase(n));
    };
    checkDueScheduledExams();
    const t = setInterval(checkDueScheduledExams, 15000);
    return () => clearInterval(t);
  }, [updateState]);

  const currentUser = currentUserKey ? state.users[currentUserKey] || null : null;
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const isAdmin = currentUser?.role === 'super_admin' || currentUser?.role === 'sub_admin';

  // Immediately log out if the active account was deleted on another device
  useEffect(() => {
    if (!bootReady) return; // V6.0.8: NEVER wipe a student's saved session before IndexedDB/Supabase finishes hydrating state.users!
    if (currentUserKey && !state.users?.[currentUserKey]) {
      saveSessionUserKey(null);
      setCurrentUserKey(null);
      try { localStorage.removeItem(`kh_bio_${currentUserKey}`); } catch {}
    }
  }, [bootReady, currentUserKey, state.users]);

  // Immediately kick demoted Sub-Admins out of Admin Dashboard back to Student Home
  useEffect(() => {
    if (view === 'admin' && currentUser && !isAdmin) {
      setView('home');
      showToast('تم تحديث صلاحيات حسابك إلى حساب طالب — تم تحويلك للرئيسية', 'info');
    }
  }, [view, currentUser, isAdmin, showToast]);

  const activeTerm = useMemo(() => {
    return state.config.terms.find((t) => t.id === state.config.activeTermId) || state.config.terms[0];
  }, [state.config.terms, state.config.activeTermId]);

  const activeTermSubjects = useMemo(() => {
    const base = (state.subjects || []).filter((s) => s.termId === activeTerm?.id);
    if (isAdmin || !activeTerm?.hasTracks) return base;
    const stuTrack = currentUser?.track || 'general';
    if (stuTrack === 'general') return base;
    return base.filter((s) => !s.track || s.track === 'general' || s.track === stuTrack);
  }, [state.subjects, activeTerm, isAdmin, currentUser]);

  const activeTermSubjectIds = useMemo(() => new Set(activeTermSubjects.map((s) => s.id)), [activeTermSubjects]);

  const login = useCallback((userKey, usersOverride = null) => {
    setCurrentUserKey(userKey);
    saveSessionUserKey(userKey);
    const u = (usersOverride || stateRef.current.users)?.[userKey];
    setView(u && (u.role === 'super_admin' || u.role === 'sub_admin') ? 'admin' : 'home');
  }, []);

  const logout = useCallback(() => {
    setCurrentUserKey(null);
    saveSessionUserKey(null);
    try { sessionStorage.removeItem(NAV_KEY); } catch {}
    setView('home');
    setActiveExamSession(null);
    setReturnTarget(null);
  }, []);

  const addNotification = useCallback(({ title, message, examId = '', lessonId = '', targetUserKey = '', actionType = '', allowDuringMaintenance = false }) => {
    const mSched = state.config?.maintenanceSchedule;
    const nowMs = Date.now();
    const sMs = mSched?.startAt ? new Date(mSched.startAt).getTime() : NaN;
    const eMs = mSched?.endAt ? new Date(mSched.endAt).getTime() : NaN;
    const maintOnNow = Boolean(state.config?.maintenanceMode) || (Number.isFinite(sMs) && nowMs >= sMs && (!Number.isFinite(eMs) || nowMs < eMs));
    const isBlockedBroadcast = maintOnNow && !targetUserKey && !allowDuringMaintenance;
    const notif = { id: uid('notif'), title, message, examId, lessonId, targetUserKey, actionType, createdAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      notifications: [notif, ...(prev.notifications || [])].slice(0, 50)
    }), { immediate: true });
    // V5.9: Always sync in-app bell instantaneously (0s) for exempt users & admins, even during Maintenance Mode
    broadcastLiveSignal('notif', notif);
    pushNotificationToSupabase(notif);
    if (!isBlockedBroadcast) {
      triggerClosedAppWebPush({ title: notif.title, body: notif.message, targetUserKey: notif.targetUserKey || '', excludeUserKey: loadSessionUserKey() || '' });
    } else {
      // During Maintenance Mode, send Web Push ONLY to exempt students & allowed admins (respecting scheduled lockSubAdmins too)
      const effectiveMaintLockSub = Boolean(state.config?.maintenanceLockSubAdmins) || Boolean(mSched?.lockSubAdmins);
      const exemptKeys = new Set((state.config?.maintenanceExemptUsers || []).map((k) => String(k).toLowerCase()));
      const senderKey = String(loadSessionUserKey() || '').toLowerCase();
      Object.values(state.users || {}).forEach((u) => {
        if (!u?.userKey) return;
        const ukLower = String(u.userKey).toLowerCase();
        const allowed = u.role === 'super_admin' || (u.role === 'sub_admin' && !effectiveMaintLockSub) || exemptKeys.has(ukLower);
        if (allowed && ukLower !== senderKey) {
          triggerClosedAppWebPush({ title: notif.title, body: notif.message, targetUserKey: u.userKey, excludeUserKey: loadSessionUserKey() || '' });
        }
      });
    }
  }, [updateState, state.config, state.users]);

  const updateLinkedNotification = useCallback((refId, patch = {}) => {
    if (!refId) return;
    let matchedNotif = null;
    updateState((prev) => {
      const nextNotifs = (prev.notifications || []).map((n) => {
        if (n.refId === refId) {
          matchedNotif = { ...n, title: patch.title ?? n.title, message: patch.message ?? n.message, updatedAt: new Date().toISOString() };
          return matchedNotif;
        }
        return n;
      });
      if (!matchedNotif) return prev;
      return { ...prev, notifications: nextNotifs };
    }, { immediate: true });
    if (matchedNotif) {
      broadcastLiveSignal('notif_update', { refId, title: matchedNotif.title, message: matchedNotif.message });
      pushNotificationToSupabase(matchedNotif);
    }
  }, [updateState]);

  const isLessonCompleted = useCallback((lessonId) => {
    if (!currentUserKey) return false;
    return Boolean(state.lessonProgress?.[currentUserKey]?.[lessonId]?.completed);
  }, [state.lessonProgress, currentUserKey]);

  const isExamUnlockedByLesson = useCallback((examId) => {
    if (!currentUserKey || !examId) return false;
    return (state.lessons || []).some(
      (l) => l.published && (l.linkedExamIds || []).includes(examId) && isLessonCompleted(l.id)
    );
  }, [state.lessons, currentUserKey, isLessonCompleted]);

  const isExamVisibleToStudent = useCallback((exam) => {
    if (!exam) return false;
    if (exam.isPrivateMaster) {
      const khStudyKey = state.config?.khPersonalStudyUserKey || '';
      const isAllowedViewer = isSuperAdmin || (Boolean(khStudyKey) && currentUserKey === khStudyKey);
      if (!isAllowedViewer) return false;
      return isExamLiveBySchedule(exam);
    }
    return isExamLiveBySchedule(exam) || isExamUnlockedByLesson(exam.id);
  }, [isExamUnlockedByLesson, isSuperAdmin, currentUserKey, state.config?.khPersonalStudyUserKey]);

  const markLessonCompleted = useCallback((lessonId, lastPage = 1) => {
    if (!currentUserKey) return;
    updateState((prev) => {
      const userProg = { ...(prev.lessonProgress?.[currentUserKey] || {}) };
      userProg[lessonId] = { completed: true, lastPage, completedAt: new Date().toISOString() };
      return { ...prev, lessonProgress: { ...prev.lessonProgress, [currentUserKey]: userProg } };
    }, { immediate: true });
    showToast('أحسنت! تم إتمام دراسة الفصل وفتح الامتحانات المرتبطة به 🎉', 'success');
  }, [currentUserKey, updateState, showToast]);

  const saveLessonLastPage = useCallback((lessonId, page) => {
    if (!currentUserKey) return;
    updateState((prev) => {
      const userProg = { ...(prev.lessonProgress?.[currentUserKey] || {}) };
      const cur = userProg[lessonId] || { completed: false };
      if (cur.lastPage === page) return prev;
      userProg[lessonId] = { ...cur, lastPage: page };
      return { ...prev, lessonProgress: { ...prev.lessonProgress, [currentUserKey]: userProg } };
    }, { localOnly: true });
  }, [currentUserKey, updateState]);

  const recordExamAttempt = useCallback((att) => {
    // V6.0.7 Lean Storage (~95% smaller attempts & mistakes in Supabase; 100% backward compatible!)
    const isRealExam = Boolean(att.examId && att.examId !== 'mistake_bank' && att.examId !== 'bookmarks_bank');
    const { wrongQuestions: _stripWrongQs, ...leanAtt } = att;
    updateState((prev) => {
      const nextMistakes = { ...(prev.mistakes || {}) };
      const myM = [...(nextMistakes[att.userKey] || [])];
      (att.wrongQuestions || []).forEach((wq) => {
        if (!myM.some((x) => x.examId === att.examId && x.qIdx === wq.qIdx)) {
          const leanMistake = isRealExam
            ? { id: uid('mis'), examId: att.examId, examTitle: att.examTitle, subjectId: wq.subjectId || att.subjectId || '', chapterId: wq.chapterId || att.chapterId || '', qIdx: wq.qIdx, origIdx: wq.origIdx ?? wq.qIdx }
            : { id: uid('mis'), examId: att.examId, examTitle: att.examTitle, ...wq };
          myM.unshift(leanMistake);
        }
      });
      nextMistakes[att.userKey] = myM.slice(0, 150);
      const nextDrafts = { ...(prev.drafts || {}) };
      delete nextDrafts[`${att.userKey}__${att.examId}`];
      return {
        ...prev,
        attempts: [{ ...leanAtt, _pendingSync: true }, ...(prev.attempts || [])],
        mistakes: nextMistakes,
        drafts: nextDrafts
      };
    }, { localOnly: true });
    pushAttemptToSupabase(leanAtt);
    Promise.resolve(v5SubmitAttemptAtomic(att.userKey, leanAtt, stateRef.current?.mistakes?.[att.userKey] || null)).then((ok) => {
      if (!ok) {
        // V6.0.6 Fortress: Keep _pendingSync: true so next online sync retries v5SubmitAttemptAtomic cleanly (0 wasted student_patch writes!)
        return;
      }
      const cur = stateRef.current;
      const cleaned = {
        ...cur,
        attempts: (cur.attempts || []).map((x) => (x.id === att.id ? { ...x, _pendingSync: false } : x))
      };
      stateRef.current = cleaned;
      saveLocalState(cleaned);
    });
  }, [updateState]);

  const visibleNotifications = useMemo(() => {
    if (!currentUserKey) return [];
    return (state.notifications || []).filter(
      (n) => !n.targetUserKey || n.targetUserKey === currentUserKey || (isSuperAdmin && n.targetUserKey === 'kh')
    );
  }, [state.notifications, currentUserKey, isSuperAdmin]);

  // V6.0.3 Ultra-Eco: One-time lifetime deviceId binding for legacy student accounts (0 repeat writes, skips admins/sandbox/admin-unlocked)
  const boundDeviceOnceRef = useRef(new Set());
  useEffect(() => {
    if (!currentUserKey || !currentUser || currentUser.role !== 'student') return;
    if (currentUser.deviceId || currentUser.deviceUnlockedByAdmin) return;
    if (boundDeviceOnceRef.current.has(currentUserKey)) return;
    const qaList = state.config?.qaSandboxUsers || [];
    const khStudy = state.config?.khPersonalStudyUserKey || '';
    if (qaList.includes(currentUserKey) || (khStudy && currentUserKey === khStudy)) return;
    boundDeviceOnceRef.current.add(currentUserKey);
    getOrCreateDeviceId().then((devId) => {
      if (!devId) return;
      const curUsers = stateRef.current?.users || {};
      const liveU = curUsers[currentUserKey];
      if (!liveU || liveU.deviceId || liveU.deviceUnlockedByAdmin) return;
      if (findExistingDeviceAccount(curUsers, devId)) return;
      updateState((prev) => {
        const u = prev.users?.[currentUserKey];
        if (!u || u.deviceId || u.deviceUnlockedByAdmin) return prev;
        return { ...prev, users: { ...prev.users, [currentUserKey]: { ...u, deviceId: devId } } };
      });
    }).catch(() => {});
  }, [currentUserKey, currentUser?.deviceId, currentUser?.deviceUnlockedByAdmin, currentUser?.role, updateState]);

  // V5.3: Auto-resync Web Push subscription on app load so tokens stay fresh across updates
  useEffect(() => {
    if (!currentUserKey || !phoneNotifEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
    subscribeDeviceToWebPush(currentUserKey, mutedChatGroups).catch(() => {});
  }, [currentUserKey, phoneNotifEnabled]);

  const [localReadTick, setLocalReadTick] = useState(0);
  const effectiveReadMap = useMemo(() => {
    const out = { ...(state.readNotifs?.[currentUserKey] || {}) };
    const uIds = state.users?.[currentUserKey]?.readNotifIds;
    if (Array.isArray(uIds)) uIds.forEach((id) => { out[id] = true; });
    if (currentUserKey && typeof localStorage !== 'undefined') {
      try {
        const saved = JSON.parse(localStorage.getItem(`kh_read_notifs_${currentUserKey}`) || '{}');
        Object.assign(out, saved);
      } catch {}
    }
    return out;
  }, [state.readNotifs, state.users, currentUserKey, localReadTick]);

  const unreadNotifCount = useMemo(() => {
    return visibleNotifications.filter((n) => !effectiveReadMap[n.id]).length;
  }, [visibleNotifications, effectiveReadMap]);

  const markAllNotifsRead = useCallback(() => {
    if (!currentUserKey) return;
    const nextRead = { ...effectiveReadMap };
    visibleNotifications.forEach((n) => { nextRead[n.id] = true; });
    try { localStorage.setItem(`kh_read_notifs_${currentUserKey}`, JSON.stringify(nextRead)); } catch {}
    setLocalReadTick((t) => t + 1);
    const idList = Object.keys(nextRead).slice(-200);
    updateState((prev) => {
      const curU = prev.users?.[currentUserKey];
      return {
        ...prev,
        readNotifs: { ...prev.readNotifs, [currentUserKey]: nextRead },
        users: curU ? { ...prev.users, [currentUserKey]: { ...curU, readNotifIds: idList } } : prev.users
      };
    }, { localOnly: true });
  }, [currentUserKey, visibleNotifications, effectiveReadMap, updateState]);

  const openSubject = useCallback((subId) => {
    setReturnTarget(null);
    setActiveSubjectId(subId);
    setView('subject');
    setSidebarOpen(false);
  }, []);

  const openLesson = useCallback((lesId, fromAdminTab = null) => {
    setReturnTarget(fromAdminTab ? { view: 'admin', adminTab: fromAdminTab } : null);
    setActiveLessonId(lesId);
    setView('lesson');
    setSidebarOpen(false);
  }, []);

  const startExam = useCallback((exam, mode = 'exam', customQuestions = null, shuffle = true, fromAdminTab = null, isTestMode = false) => {
    setReturnTarget(fromAdminTab ? { view: 'admin', adminTab: fromAdminTab } : null);
    const effectiveShuffle = Boolean(shuffle) && !exam?.disableShuffle;
    const draftKey = (!isTestMode && currentUserKey) ? `${currentUserKey}__${exam.id}` : '';
    const savedDraft = draftKey ? stateRef.current.drafts?.[draftKey] : null;
    const raw = customQuestions || exam.questions || [];
    const questions = (!isTestMode && !customQuestions && savedDraft?.shuffledQuestions?.length === raw.length)
      ? savedDraft.shuffledQuestions
      : prepareExamQuestions(raw, effectiveShuffle);
    setActiveExamSession({ exam, mode, questions, shuffled: effectiveShuffle, isTestMode: Boolean(isTestMode), startedAt: Date.now() });
    setView('exam');
    setSidebarOpen(false);
  }, [currentUserKey]);

  const goBackFromPreview = useCallback((fallbackSubjectId) => {
    if (returnTarget?.view === 'admin') {
      const tab = returnTarget.adminTab || 'exams';
      setReturnTarget(null);
      setActiveExamSession(null);
      setAdminTab(tab);
      setView('admin');
      return;
    }
    setActiveExamSession(null);
    if (fallbackSubjectId) openSubject(fallbackSubjectId);
    else setView('home');
  }, [returnTarget, openSubject]);

  const value = {
    state, bootReady, updateState, syncNow, currentUserKey, currentUser, isSuperAdmin, isAdmin,
    activeTerm, activeTermSubjects, activeTermSubjectIds,
    view, setView, activeSubjectId, setActiveSubjectId, activeLessonId, setActiveLessonId,
    activeExamSession, setActiveExamSession, adminTab, setAdminTab, returnTarget, goBackFromPreview,
    darkMode, setDarkMode, notifOpen, setNotifOpen, sidebarOpen, setSidebarOpen,
    toast, showToast, cloudMode, cloudSyncStatus, v5ShieldActive, phoneNotifPerm, phoneNotifEnabled, requestPhoneNotifications, togglePhoneNotifications, mutedChatGroups, toggleMuteChatGroup,
    login, logout, addNotification, updateLinkedNotification,
    isLessonCompleted, isExamUnlockedByLesson, isExamVisibleToStudent,
    markLessonCompleted, saveLessonLastPage, recordExamAttempt,
    visibleNotifications, unreadNotifCount, unreadChatCount, markAllNotifsRead, effectiveReadMap,
    openSubject, openLesson, startExam
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
