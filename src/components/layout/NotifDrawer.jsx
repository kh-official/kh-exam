import React from 'react';
import { X, ArrowLeft, BookOpen, FileText, MessageCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatArabicDate } from '../../utils/formatters';

export default function NotifDrawer() {
  const {
    state, notifOpen, setNotifOpen, visibleNotifications,
    markAllNotifsRead, effectiveReadMap, currentUserKey, isAdmin, isSuperAdmin,
    isExamVisibleToStudent, openLesson, startExam, setView, showToast
  } = useApp();

  if (!notifOpen) return null;
  const readMap = effectiveReadMap || state.readNotifs?.[currentUserKey] || {};
  const waAdminUrl = state.config?.whatsappAdminUrl || '';
  const waGroupUrl = state.config?.whatsappGroupUrl || '';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={() => setNotifOpen(false)} />
      <div className="w-full max-w-md bg-white dark:bg-[#0e1b20] border-r border-slate-200 dark:border-[#213840] h-full flex flex-col animate-fade">
        <div className="p-4 border-b border-slate-200 dark:border-[#213840] flex items-center justify-between">
          <h2 className="font-black text-base">🔔 الإشعارات</h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={markAllNotifsRead} className="text-xs font-extrabold text-kh-accent hover:underline">
              تحديد الكل كمقروء
            </button>
            <button type="button" onClick={() => setNotifOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#192d35]">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-3">
          {!visibleNotifications.length ? (
            <div className="text-center py-12 text-sm font-bold text-slate-400">لا توجد إشعارات حالياً</div>
          ) : (
            visibleNotifications.map((n) => {
              const isRead = Boolean(readMap[n.id]);
              const linkedLesson = n.lessonId ? (state.lessons || []).find((l) => l.id === n.lessonId) : null;
              const canOpenLesson = Boolean(linkedLesson && (isAdmin || linkedLesson.published));
              const linkedExam = n.examId ? (state.exams || []).find((e) => e.id === n.examId) : null;
              const canOpenExam = Boolean(linkedExam && (isSuperAdmin || (isAdmin && !linkedExam.isPrivateMaster) || isExamVisibleToStudent(linkedExam)));
              return (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-2xl border space-y-2 ${
                    isRead
                      ? 'bg-slate-50 dark:bg-[#14252c] border-slate-200 dark:border-[#213840]'
                      : 'bg-kh-accent/10 border-kh-accent/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-xs font-black ${isRead ? 'text-slate-400' : 'text-kh-accent'}`}>{n.title}</span>
                    <span className="text-[10px] font-bold text-slate-400 shrink-0">{formatArabicDate(n.createdAt)}</span>
                  </div>
                  <p className="text-xs font-bold leading-relaxed">{n.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {canOpenLesson && (
                      <button
                        type="button"
                        onClick={() => { setNotifOpen(false); openLesson(n.lessonId); }}
                        className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-black inline-flex items-center gap-1"
                      >
                        <BookOpen className="w-3.5 h-3.5" /><span>افتح الشرح</span><ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {canOpenExam && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isSuperAdmin && !(isAdmin && !linkedExam.isPrivateMaster) && !isExamVisibleToStudent(linkedExam)) {
                            showToast('هذا الامتحان غير متاح حالياً', 'warning');
                            return;
                          }
                          setNotifOpen(false);
                          startExam(linkedExam, 'exam');
                        }}
                        className="px-3 py-1 rounded-lg bg-kh-accent/15 text-kh-accent text-xs font-black inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" /><span>اذهب للامتحان</span><ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {n.actionType === 'wa_admin' && waAdminUrl && (
                      <a
                        href={waAdminUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 text-xs font-black inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /><span>💬 تواصل مع الأدمن على واتساب</span>
                      </a>
                    )}
                    {n.actionType === 'wa_group' && waGroupUrl && (
                      <a
                        href={waGroupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/35 text-xs font-black inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /><span>👥 افتح جروب الواتساب</span>
                      </a>
                    )}
                    {n.actionType === 'dm_admin' && (
                      <button
                        type="button"
                        onClick={() => { setNotifOpen(false); setView('chat'); }}
                        className="px-3 py-1 rounded-lg bg-amber-500/20 text-kh-gold border border-amber-500/35 text-xs font-black inline-flex items-center gap-1"
                      >
                        <span>🎫 افتح محادثة / تذكرة مع الأدمن</span><ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
