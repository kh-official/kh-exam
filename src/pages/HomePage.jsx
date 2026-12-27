import React, { useState, useMemo, useEffect } from 'react';
import { Search, CalendarDays, CheckCircle2, BookOpen, Clock, MapPin, Sparkles, ArrowLeft, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ARABIC_DAYS, formatTime12h } from '../utils/formatters';
import { getWeekStartSaturday, isLectureVisibleForWeek, isLectureVisibleForStudent, getAcademicDayStatus, getActiveQuizWeekLabel } from '../utils/scheduleHelpers';
import { computeFirstAttemptLeaderboard } from '../utils/grading';
import ExamCountdownBanner from '../components/common/ExamCountdownBanner';

export default function HomePage() {
  const {
    state, updateState, currentUser, currentUserKey, activeTerm,
    activeTermSubjects, activeTermSubjectIds, isExamVisibleToStudent,
    openSubject, openLesson, startExam, setView
  } = useApp();

  const [query, setQuery] = useState('');
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const nowObj = new Date(nowTs);
  const todayDay = nowObj.getDay();
  const todayIso = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}-${String(nowObj.getDate()).padStart(2, '0')}`;

  // Automatically pull any exam scheduled to drop TODAY (publishAt on todayIso)
  const todayScheduledExams = useMemo(() => {
    return (state.exams || [])
      .filter((e) => activeTermSubjectIds.has(e.subjectId) && e.publishAt && e.publishAt.slice(0, 10) === todayIso)
      .sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));
  }, [state.exams, activeTermSubjectIds, todayIso]);

  const termAgenda = state.academicAgenda?.[activeTerm?.id] || {};
  const todayAcademicStatus = useMemo(() => getAcademicDayStatus(todayIso, termAgenda), [todayIso, termAgenda]);
  const todayQuizWeekLabel = useMemo(() => getActiveQuizWeekLabel(todayIso, termAgenda), [todayIso, termAgenda]);

  // Today's University Lectures (filtered by current week + student's Group & Section)
  const todayLectures = useMemo(() => {
    if (todayAcademicStatus.paused) return [];
    const thisSat = getWeekStartSaturday();
    return (state.lecturesSchedule || [])
      .filter((l) => l.termId === activeTerm?.id && l.dayOfWeek === todayDay)
      .filter((l) => isLectureVisibleForWeek(l, thisSat))
      .filter((l) => isLectureVisibleForStudent(l, currentUser, activeTerm?.id))
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [state.lecturesSchedule, activeTerm, todayDay, currentUser, todayAcademicStatus.paused]);

  // Today's Study Plan (strictly ignores future scheduled plans until their date arrives!)
  const todayPlan = useMemo(() => {
    const plans = (state.dailyStudyPlans || []).filter((p) => p.termId === activeTerm?.id && (!p.planDate || p.planDate <= todayIso));
    return plans.find((p) => p.planDate === todayIso) || plans.sort((a, b) => String(b.planDate || '').localeCompare(String(a.planDate || '')))[0] || null;
  }, [state.dailyStudyPlans, activeTerm, todayIso]);

  const planChecked = Boolean(todayPlan && state.dailyPlanChecks?.[`${currentUserKey}__${todayPlan.id}`]);

  const toggleTodayPlan = () => {
    if (!todayPlan || !currentUserKey) return;
    const key = `${currentUserKey}__${todayPlan.id}`;
    updateState((prev) => ({
      ...prev,
      dailyPlanChecks: { ...(prev.dailyPlanChecks || {}), [key]: !planChecked }
    }));
  };

  // Student Leaderboard Rank Snapshot
  const myRankEntry = useMemo(() => {
    const lb = computeFirstAttemptLeaderboard({
      attempts: state.attempts,
      users: state.users,
      exams: state.exams,
      qaSandboxUsers: state.config?.qaSandboxUsers || [],
      activeTermSubjectIds,
      subjectId: 'all'
    });
    return lb.find((x) => x.userKey === currentUserKey) || null;
  }, [state.attempts, state.users, state.exams, state.config?.qaSandboxUsers, activeTermSubjectIds, currentUserKey]);

  // Instant Zero-Network Quick Search
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { lessons: [], exams: [] };
    const subName = (id) => (state.subjects.find((s) => s.id === id)?.name || '').toLowerCase();
    const lessons = (state.lessons || [])
      .filter((l) => l.published && activeTermSubjectIds.has(l.subjectId) && (l.title.toLowerCase().includes(q) || subName(l.subjectId).includes(q)))
      .slice(0, 5);
    const exams = (state.exams || [])
      .filter((e) => activeTermSubjectIds.has(e.subjectId) && isExamVisibleToStudent(e) && (e.title.toLowerCase().includes(q) || (e.code || '').toLowerCase().includes(q) || subName(e.subjectId).includes(q)))
      .slice(0, 6);
    return { lessons, exams };
  }, [query, state.lessons, state.exams, state.subjects, activeTermSubjectIds, isExamVisibleToStudent]);

  const myAttempts = useMemo(() => (state.attempts || []).filter((a) => a.userKey === currentUserKey), [state.attempts, currentUserKey]);

  return (
    <div className="space-y-6 animate-fade">
      <ExamCountdownBanner />
      {/* Smart Hero: Welcome + Rank + Today's University Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 glass-card glass-glow rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-kh-accent">أهلاً بك يا {currentUser?.fullName?.split(' ')[0]} 👋</div>
              <h1 className="text-xl sm:text-2xl font-black mt-0.5">يومك الجامعي — {ARABIC_DAYS[todayDay]}</h1>
            </div>
            <button type="button" onClick={() => setView('schedules')} className="px-3 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black shrink-0 inline-flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5" /><span>كل الجداول</span>
            </button>
          </div>

          {todayAcademicStatus.paused ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex items-center gap-3">
              <span className="text-2xl">{todayAcademicStatus.icon || '📅'}</span>
              <div>
                <div className="font-black text-sm text-kh-gold">{todayAcademicStatus.title}</div>
                <div className="text-xs font-bold text-slate-300 mt-0.5">{todayAcademicStatus.reason}</div>
              </div>
            </div>
          ) : !todayLectures.length ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3">
              <span className="text-2xl">☕</span>
              <div>
                <div className="font-black text-sm text-emerald-400">اليوم راحة من محاضرات الجامعة!</div>
                <div className="text-xs font-bold text-slate-400">وقت مثالي تخلص فيه شرح فصل وتحل امتحانه وترفع ترتيبك.</div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {todayLectures.map((lec) => {
                const sub = state.subjects.find((s) => s.id === lec.subjectId);
                const isSec = lec.sessionKind === 'section';
                return (
                  <div key={lec.id} className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 ${lec.status === 'canceled' ? 'bg-rose-500/10 border-rose-500/40' : isSec ? 'bg-purple-500/[0.06] border-purple-500/35' : 'bg-sky-500/[0.06] border-sky-500/35'}`}>
                    <div>
                      <div className="font-black text-xs sm:text-sm flex items-center gap-2">
                        <span className={lec.status === 'canceled' ? 'line-through text-rose-300' : ''}>{sub?.name || 'محاضرة'}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${isSec ? 'bg-purple-500/20 text-purple-300 border border-purple-500/35' : 'bg-sky-500/20 text-sky-300 border border-sky-500/35'}`}>{isSec ? '🧪 سكشن' : '🎓 محاضرة'}</span>
                        {lec.entryType === 'makeup' && <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-400 text-[10px]">🟠 تعويضية</span>}
                        {lec.entryType === 'extra' && <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-[10px]">🟣 إضافية</span>}
                        {lec.status === 'canceled' && <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 text-[10px]">⛔ ملغية</span>}
                        {lec.status === 'moved' && <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-kh-gold text-[10px]">تم تعديل المدرج</span>}
                      </div>
                      <div className="text-[11px] font-bold text-slate-400 flex flex-wrap items-center gap-3 mt-1">
                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3 text-kh-accent" />{formatTime12h(lec.startTime)} — {formatTime12h(lec.endTime)}</span>
                        {lec.lectureHall && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-kh-gold" />{lec.lectureHall}</span>}
                        {lec.doctorName && <span>• {lec.doctorName}</span>}
                      </div>
                      {todayQuizWeekLabel && lec.status !== 'canceled' && (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] font-black text-kh-gold">
                          <span>📝 يوجد اليوم: {todayQuizWeekLabel} ({lec.sessionKind === 'section' ? 'كويز سكشن' : 'كويز محاضرة'})</span>
                        </div>
                      )}
                      {lec.urgentNote && <div className="text-[11px] font-extrabold text-amber-400 mt-1">⚡ {lec.urgentNote}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Daily Study Plan + Rank Snapshot */}
        <div className="lg:col-span-5 glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 border border-kh-gold/25">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-black text-kh-gold inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /><span>جدول مذاكرة اليوم</span>
              </div>
              {myRankEntry && (
                <button type="button" onClick={() => setView('leaderboard')} className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-kh-gold text-[11px] font-black">
                  🏆 مركزك #{myRankEntry.rank} ({myRankEntry.points} نقطة)
                </button>
              )}
            </div>
            {todayPlan ? (
              <>
                <div className="font-black text-sm">{todayPlan.title}</div>
                <ul className="space-y-1.5 text-xs font-bold text-slate-300">
                  {(todayPlan.items || []).map((it, idx) => (
                    <li key={idx} className="flex items-start gap-2"><span className="text-kh-accent">•</span><span>{it}</span></li>
                  ))}
                </ul>
                {todayPlan.examDropNote && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-extrabold text-amber-300">
                    ⏰ {todayPlan.examDropNote}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs font-bold text-slate-400">لم يتم تحديد خطة مذاكرة لليوم بعد.</p>
            )}

            {/* Automatic Live Scheduled Exam Drops for Today */}
            {todayScheduledExams.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {todayScheduledExams.map((ex) => {
                  const subName = state.subjects.find((s) => s.id === ex.subjectId)?.name || '';
                  const dropMs = new Date(ex.publishAt).getTime();
                  const diffMin = Math.ceil((dropMs - nowTs) / 60000);
                  const isDropped = diffMin <= 0 || ex.published;
                  const timePart = (ex.publishAt.split('T')[1] || '20:00').slice(0, 5);
                  const hrs = Math.floor(diffMin / 60);
                  const mins = diffMin % 60;
                  const countdownStr = hrs > 0 ? `متبقي ${hrs} س ${mins} د` : `متبقي ${mins} دقيقة`;
                  return (
                    <div key={ex.id} className={`p-2.5 rounded-xl border text-[11px] font-extrabold flex flex-wrap items-center justify-between gap-2 ${isDropped ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/10 border-amber-500/35 text-amber-300'}`}>
                      <div>
                        {isDropped ? '🟢 نزل تلقائياً الآن: ' : `⏰ ينزل تلقائياً اليوم الساعة ${formatTime12h(timePart)}: `}
                        <strong className="text-white">{ex.title}</strong> {subName ? `(${subName})` : ''}
                      </div>
                      {isDropped ? (
                        <button type="button" onClick={() => startExam(ex, 'exam')} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-[10px] font-black">
                          ابدأ الامتحان ←
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-kh-gold text-[10px] font-black">{countdownStr}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {todayPlan && (
            <button
              type="button"
              onClick={toggleTodayPlan}
              className={`w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition ${
                planChecked ? 'bg-emerald-500 text-white' : 'bg-kh-accent/15 text-kh-accent border border-kh-accent/40 hover:bg-kh-accent hover:text-[#0c171b]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{planChecked ? 'أحسنت! أتممت خطة اليوم ✓' : 'تحديد خطة اليوم كمكتملة ✓'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Instant Global Quick Search */}
      <div className="glass-card rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <Search className="w-4 h-4 text-kh-accent shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث سريع في كل مواد الترم الحالي (اسم فصل، مبحث، شرح PDF، أو امتحان)..."
            className="w-full bg-transparent text-xs sm:text-sm font-bold outline-none placeholder:text-slate-400"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="p-1 rounded-lg bg-slate-200 dark:bg-[#192d35]">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {query.trim() && (
          <div className="pt-2 border-t border-slate-200 dark:border-[#213840] space-y-1.5 max-h-64 overflow-y-auto custom-scroll">
            {!searchResults.lessons.length && !searchResults.exams.length ? (
              <div className="text-center text-xs font-bold text-slate-400 py-2">لا توجد نتائج مطابقة لـ «{query}»</div>
            ) : (
              <>
                {searchResults.lessons.map((l) => (
                  <button key={l.id} type="button" onClick={() => openLesson(l.id)} className="w-full text-right p-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] hover:border-emerald-400 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black truncate">📖 {l.title}</div>
                      <div className="text-[10px] font-bold text-slate-400">{state.subjects.find((s) => s.id === l.subjectId)?.name}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-black shrink-0">شرح PDF</span>
                  </button>
                ))}
                {searchResults.exams.map((ex) => (
                  <button key={ex.id} type="button" onClick={() => startExam(ex, 'exam')} className="w-full text-right p-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] hover:border-kh-accent flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black truncate">📝 {ex.title}</div>
                      <div className="text-[10px] font-bold text-slate-400">{state.subjects.find((s) => s.id === ex.subjectId)?.name} • {(ex.questions || []).length} سؤال</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-kh-accent/15 text-kh-accent text-[10px] font-black shrink-0">امتحان</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Active-Term Subjects Grid */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-base sm:text-lg font-black">المواد الدراسية — {activeTerm?.title}</h2>
          <span className="text-xs font-bold text-slate-400">{activeTermSubjects.length} مواد</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeTermSubjects.map((sub) => {
            const subExams = (state.exams || []).filter((e) => e.subjectId === sub.id && isExamVisibleToStudent(e));
            const subLessons = (state.lessons || []).filter((l) => l.subjectId === sub.id && l.published);
            const solvedIds = new Set(myAttempts.filter((a) => a.subjectId === sub.id).map((a) => a.examId));
            const pct = subExams.length ? Math.round((solvedIds.size / subExams.length) * 100) : 0;
            return (
              <div key={sub.id} className="glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 hover:border-kh-accent/60 transition">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-black">{sub.name}</h3>
                      <div className="text-[11px] font-bold text-slate-400 mt-1">
                        {(sub.chapters || []).length} فصول • {subLessons.length} شروحات • {subExams.length} امتحانات
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-kh-accent/15 border border-kh-accent/30 text-kh-accent flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1">
                      <span>نسبة الإنجاز</span>
                      <span className="font-latin text-kh-accent">{pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#0d181c] overflow-hidden">
                      <div className="h-full rounded-full bg-kh-accent transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => openSubject(sub.id)} className="w-full py-2.5 rounded-xl bg-kh-accent hover:bg-kh-accentDark text-[#0c171b] text-xs font-black flex items-center justify-center gap-1.5 transition">
                  <span>فتح الشرح والامتحانات</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
