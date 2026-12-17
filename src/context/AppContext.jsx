import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  loadLocalState, saveLocalState, loadSessionUserKey, saveSessionUserKey,
  syncFromSupabase, pushStateToSupabase, pushNotificationToSupabase, pushAttemptToSupabase
} from '../services/dataService';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import { uid } from '../utils/crypto';
import { isExamLiveBySchedule } from '../utils/formatters';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, setState] = useState(() => loadLocalState());
  const [currentUserKey, setCurrentUserKey] = useState(() => loadSessionUserKey());
  const [view, setView] = useState('home'); // home | schedules | subject | lesson | exam | leaderboard | chat | profile | admin
  const [activeSubjectId, setActiveSubjectId] = useState(null);
  const [activeLessonId, setActiveLessonId] = useState(null);
  const [activeExamSession, setActiveExamSession] = useState(null);
  const [adminTab, setAdminTab] = useState('exams');
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('kh_theme') !== 'light');
  const [notifOpen, setNotifOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [cloudMode, setCloudMode] = useState(isSupabaseConfigured ? 'supabase' : 'local');

  // Persist theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('kh_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Initial Supabase sync + Realtime listener if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    syncFromSupabase(state).then(({ synced, state: next }) => {
      if (synced) {
        setState(next);
        setCloudMode('supabase');
      }
    });
    const channel = supabase
      .channel('kh-exam-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_state' }, () => {
        syncFromSupabase(loadLocalState()).then(({ synced, state: next }) => synced && setState(next));
      })
      .subscribe();
    let lastFocusSync = 0;
    const onFocus = () => {
      if (Date.now() - lastFocusSync < 15000) return;
      lastFocusSync = Date.now();
      syncFromSupabase(loadLocalState()).then(({ synced, state: next }) => synced && setState(next));
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => setToast((cur) => (cur && cur.message === message ? null : cur)), 3400);
  }, []);

  const updateState = useCallback((updater) => {
    setState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveLocalState(next);
      pushStateToSupabase(next);
      return next;
    });
  }, []);

  const currentUser = currentUserKey ? state.users[currentUserKey] || null : null;
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const isAdmin = currentUser?.role === 'super_admin' || currentUser?.role === 'sub_admin';

  // Active Term Isolation (V2.11): Students & Admin working views strictly scope to active term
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

  const login = useCallback((userKey) => {
    setCurrentUserKey(userKey);
    saveSessionUserKey(userKey);
    const u = state.users[userKey];
    setView(u && (u.role === 'super_admin' || u.role === 'sub_admin') ? 'admin' : 'home');
  }, [state.users]);

  const logout = useCallback(() => {
    setCurrentUserKey(null);
    saveSessionUserKey(null);
    setView('home');
    setActiveExamSession(null);
  }, []);

  const addNotification = useCallback(({ title, message, examId = '', lessonId = '', targetUserKey = '' }) => {
    const notif = { id: uid('notif'), title, message, examId, lessonId, targetUserKey, createdAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      notifications: [notif, ...(prev.notifications || [])].slice(0, 50)
    }));
    pushNotificationToSupabase(notif);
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
    return isExamLiveBySchedule(exam) || isExamUnlockedByLesson(exam.id);
  }, [isExamUnlockedByLesson]);

  const markLessonCompleted = useCallback((lessonId, lastPage = 1) => {
    if (!currentUserKey) return;
    updateState((prev) => {
      const userProg = { ...(prev.lessonProgress?.[currentUserKey] || {}) };
      userProg[lessonId] = { completed: true, lastPage, completedAt: new Date().toISOString() };
      return { ...prev, lessonProgress: { ...prev.lessonProgress, [currentUserKey]: userProg } };
    });
    showToast('أحسنت! تم إتمام دراسة الفصل وفتح الامتحانات المرتبطة به 🎉', 'success');
  }, [currentUserKey, updateState, showToast]);

  const saveLessonLastPage = useCallback((lessonId, page) => {
    if (!currentUserKey) return;
    updateState((prev) => {
      const userProg = { ...(prev.lessonProgress?.[currentUserKey] || {}) };
      const cur = userProg[lessonId] || { completed: false };
      userProg[lessonId] = { ...cur, lastPage: page };
      return { ...prev, lessonProgress: { ...prev.lessonProgress, [currentUserKey]: userProg } };
    });
  }, [currentUserKey, updateState]);

  const recordExamAttempt = useCallback((att) => {
    updateState((prev) => {
      const nextMistakes = { ...(prev.mistakes || {}) };
      const myM = [...(nextMistakes[att.userKey] || [])];
      (att.wrongQuestions || []).forEach((wq) => {
        if (!myM.some((x) => x.examId === att.examId && x.qIdx === wq.qIdx)) {
          myM.unshift({ id: uid('mis'), examId: att.examId, examTitle: att.examTitle, ...wq });
        }
      });
      nextMistakes[att.userKey] = myM.slice(0, 150);
      const nextDrafts = { ...(prev.drafts || {}) };
      delete nextDrafts[`${att.userKey}__${att.examId}`];
      return {
        ...prev,
        attempts: [att, ...(prev.attempts || [])],
        mistakes: nextMistakes,
        drafts: nextDrafts
      };
    });
    pushAttemptToSupabase(att);
  }, [updateState]);

  const visibleNotifications = useMemo(() => {
    if (!currentUserKey) return [];
    return (state.notifications || []).filter(
      (n) => !n.targetUserKey || n.targetUserKey === currentUserKey || (isSuperAdmin && n.targetUserKey === 'kh')
    );
  }, [state.notifications, currentUserKey, isSuperAdmin]);

  const unreadNotifCount = useMemo(() => {
    const readMap = state.readNotifs?.[currentUserKey] || {};
    return visibleNotifications.filter((n) => !readMap[n.id]).length;
  }, [visibleNotifications, state.readNotifs, currentUserKey]);

  const markAllNotifsRead = useCallback(() => {
    if (!currentUserKey) return;
    updateState((prev) => {
      const readMap = { ...(prev.readNotifs?.[currentUserKey] || {}) };
      visibleNotifications.forEach((n) => { readMap[n.id] = true; });
      return { ...prev, readNotifs: { ...prev.readNotifs, [currentUserKey]: readMap } };
    });
  }, [currentUserKey, visibleNotifications, updateState]);

  const openSubject = useCallback((subId) => {
    setActiveSubjectId(subId);
    setView('subject');
    setSidebarOpen(false);
  }, []);

  const openLesson = useCallback((lesId) => {
    setActiveLessonId(lesId);
    setView('lesson');
    setSidebarOpen(false);
  }, []);

  const startExam = useCallback((exam, mode = 'exam', customQuestions = null) => {
    const questions = customQuestions || exam.questions || [];
    setActiveExamSession({ exam, mode, questions, startedAt: Date.now() });
    setView('exam');
    setSidebarOpen(false);
  }, []);

  const value = {
    state, updateState, currentUserKey, currentUser, isSuperAdmin, isAdmin,
    activeTerm, activeTermSubjects, activeTermSubjectIds,
    view, setView, activeSubjectId, setActiveSubjectId, activeLessonId, setActiveLessonId,
    activeExamSession, setActiveExamSession, adminTab, setAdminTab,
    darkMode, setDarkMode, notifOpen, setNotifOpen, sidebarOpen, setSidebarOpen,
    toast, showToast, cloudMode,
    login, logout, addNotification,
    isLessonCompleted, isExamUnlockedByLesson, isExamVisibleToStudent,
    markLessonCompleted, saveLessonLastPage, recordExamAttempt,
    visibleNotifications, unreadNotifCount, markAllNotifsRead,
    openSubject, openLesson, startExam
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
