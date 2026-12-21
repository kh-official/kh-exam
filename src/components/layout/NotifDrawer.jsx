import React from 'react';
import { X, ArrowLeft, BookOpen, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatArabicDate } from '../../utils/formatters';

export default function NotifDrawer() {
  const {
    state, notifOpen, setNotifOpen, visibleNotifications,
    markAllNotifsRead, effectiveReadMap, currentUserKey, openLesson, startExam
  } = useApp();

  if (!notifOpen) return null;
  const readMap = effectiveReadMap || state.readNotifs?.[currentUserKey] || {};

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
                    {n.lessonId && (
                      <button
                        type="button"
                        onClick={() => { setNotifOpen(false); openLesson(n.lessonId); }}
                        className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-black inline-flex items-center gap-1"
                      >
                        <BookOpen className="w-3.5 h-3.5" /><span>افتح الشرح</span><ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {n.examId && (
                      <button
                        type="button"
                        onClick={() => {
                          const ex = state.exams.find((e) => e.id === n.examId);
                          setNotifOpen(false);
                          if (ex) startExam(ex, 'exam');
                        }}
                        className="px-3 py-1 rounded-lg bg-kh-accent/15 text-kh-accent text-xs font-black inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" /><span>اذهب للامتحان</span><ArrowLeft className="w-3 h-3" />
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
