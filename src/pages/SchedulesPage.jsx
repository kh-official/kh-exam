import React, { useState } from 'react';
import { CalendarDays, Clock, MapPin, ArrowLeft, SlidersHorizontal, ExternalLink, CalendarRange } from 'lucide-react';
import { useApp } from '../context/AppContext';
import ExamCountdownBanner from '../components/common/ExamCountdownBanner';
import { ARABIC_DAYS, SCHEDULE_TYPES, formatTime12h, daysUntilDate } from '../utils/formatters';
import {
  AGENDA_MILESTONES,
  getWeekStartSaturday, getNextWeekStartSaturday, formatWeekRangeAr, computeDateForDayInWeek, getAcademicDayStatus,
  isLectureVisibleForWeek, isLectureVisibleForStudent, isLectureCanceledForWeek, isExamScheduleVisibleForStudent, formatLectureAudience
} from '../utils/scheduleHelpers';

// Display university week starting from Saturday -> Friday
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

export default function SchedulesPage() {
  const { state, currentUser, activeTerm, openSubject, setView } = useApp();
  const [mainTab, setMainTab] = useState('unified'); // unified | lectures | exams | agenda
  const [examTypeTab, setExamTypeTab] = useState('all');
  const [weekMode, setWeekMode] = useState('current'); // current | next

  const thisSat = getWeekStartSaturday();
  const nextSat = getNextWeekStartSaturday();
  const activeWeekSat = weekMode === 'current' ? thisSat : nextSat;

  const studentSel = currentUser?.role === 'student' ? currentUser.termSections?.[activeTerm?.id] : null;
  const ibnUrl = state.config?.ibnAlHaythamUrl || '';
  const termAgenda = state.academicAgenda?.[activeTerm?.id] || {};

  const termLectures = (state.lecturesSchedule || [])
    .filter((l) => l.termId === activeTerm?.id)
    .filter((l) => isLectureVisibleForWeek(l, activeWeekSat))
    .filter((l) => isLectureVisibleForStudent(l, currentUser, activeTerm?.id));

  const nextWeekSpecialCount = (state.lecturesSchedule || [])
    .filter((l) => l.termId === activeTerm?.id && (l.entryType === 'makeup' || l.entryType === 'extra') && l.targetWeekStart === nextSat)
    .filter((l) => isLectureVisibleForStudent(l, currentUser, activeTerm?.id)).length;

  const studentCarryoverSet = new Set(currentUser?.carryoverSubjects || []);
  const lecturesEndedNow = Boolean(state.config?.lecturesEnded);
  const visibleTermExamSchedulesAll = (state.examSchedules || [])
    .filter((s) => s.termId === activeTerm?.id)
    .filter((s) => isExamScheduleVisibleForStudent(s, currentUser, activeTerm?.id))
    .filter((s) => {
      const isCarry = s.scheduleType === 'makeup' || s.scheduleType === 'carryover' || /تخلفات/.test(String(s.title || s.notes || ''));
      if (!isCarry || currentUser?.role !== 'student') return true;
      return studentCarryoverSet.has(s.subjectId);
    });
  const upcomingAllExamsCount = visibleTermExamSchedulesAll.filter((s) => {
    const dLeft = daysUntilDate(s.examDate);
    return dLeft === null || dLeft >= 0;
  }).length;
  const termExamSchedules = visibleTermExamSchedulesAll
    .filter((s) => {
      if (examTypeTab === 'all') {
        const dLeft = daysUntilDate(s.examDate);
        return dLeft === null || dLeft >= 0; // "الكل" shows ONLY upcoming / non-expired exams!
      }
      return s.scheduleType === examTypeTab;
    })
    .sort((a, b) => (a.examDate || '').localeCompare(b.examDate || '') || (a.examTime || '').localeCompare(b.examTime || ''));

  const filledMilestones = AGENDA_MILESTONES.filter((m) => Boolean(termAgenda[m.key]));
  const termHolidays = Array.isArray(termAgenda.holidays) ? termAgenda.holidays : [];

  const todayDay = new Date().getDay();
  const todayDateStr = new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6 animate-fade">
      <div className="glass-card glass-glow rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-black text-kh-accent mb-1">📅 {todayDateStr}</div>
          <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-kh-accent" />
            <span>مركز الجداول الجامعية الرسمية</span>
          </h1>
          <p className="text-xs text-slate-400 font-bold mt-1">
            جدول محاضراتك وسكاشنك + جداول الامتحانات الرسمية + الأجندة الأكاديمية للترم
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840]">
          <button type="button" onClick={() => setMainTab('unified')} className={`px-3 py-2 rounded-xl text-xs font-black transition ${mainTab === 'unified' ? 'bg-emerald-400 text-[#0c171b]' : 'text-slate-400'}`}>
            ✨ الجدول الموحد
          </button>
          <button type="button" onClick={() => setMainTab('lectures')} className={`px-3 py-2 rounded-xl text-xs font-black transition ${mainTab === 'lectures' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}>
            🏫 المحاضرات
          </button>
          <button type="button" onClick={() => setMainTab('exams')} className={`px-3 py-2 rounded-xl text-xs font-black transition ${mainTab === 'exams' ? 'bg-kh-gold text-[#0c171b]' : 'text-slate-400'}`}>
            🗓️ الامتحانات
          </button>
          <button type="button" onClick={() => setMainTab('agenda')} className={`px-3 py-2 rounded-xl text-xs font-black transition ${mainTab === 'agenda' ? 'bg-sky-400 text-[#0c171b]' : 'text-slate-400'}`}>
            📅 الأجندة
          </button>
        </div>
      </div>

      <ExamCountdownBanner onOpenSchedule={() => setMainTab('exams')} />

      {/* V6.0 Unified Master Student Schedule */}
      {mainTab === 'unified' && (
        <div className="space-y-4">
          {lecturesEndedNow && (
            <div className="glass-card rounded-2xl p-4 border-2 border-amber-500/50 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-black text-kh-gold">
                📌 انتهت المحاضرات لهذا الترم — الجدول الآن يعرض مواعيد الامتحانات العملية والنهائية والتخلفات الخاصة بك
              </div>
              {ibnUrl && (
                <a href={ibnUrl} target="_blank" rel="noopener noreferrer" className="px-3.5 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-black inline-flex items-center gap-1">
                  <ExternalLink className="w-3.5 h-3.5" /><span>نظام ابن الهيثم</span>
                </a>
              )}
            </div>
          )}

          {!lecturesEndedNow && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setWeekMode('current')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${weekMode === 'current' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>الأسبوع الحالي ({formatWeekRangeAr(thisSat)})</button>
                  <button type="button" onClick={() => setWeekMode('next')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${weekMode === 'next' ? 'bg-orange-500 text-white' : 'glass-card text-slate-400'}`}>الأسبوع القادم ({formatWeekRangeAr(nextSat)})</button>
                </div>
                {currentUser?.role === 'student' && (
                  <button type="button" onClick={() => setView('profile')} className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-kh-gold text-xs font-black inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{studentSel ? `مجموعة ${studentSel.group} • سكشن ${studentSel.section}` : 'حدد مجموعتك وسكشنك'}</span>
                  </button>
                )}
              </div>

              {WEEK_ORDER.map((dayIdx) => {
                const dayIso = computeDateForDayInWeek(activeWeekSat, dayIdx);
                const dayStatus = getAcademicDayStatus(dayIso, termAgenda);
                const dayLecs = dayStatus.paused ? [] : termLectures.filter((l) => l.dayOfWeek === dayIdx).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
                const dayExams = visibleTermExamSchedulesAll.filter((s) => s.examDate === dayIso).sort((a, b) => (a.examTime || '').localeCompare(b.examTime || ''));
                const isToday = weekMode === 'current' && todayDay === dayIdx;
                if (!dayLecs.length && !dayExams.length && !dayStatus.paused) return null;
                return (
                  <div key={dayIdx} className={`glass-card rounded-2xl p-4 space-y-3 ${isToday ? 'border-2 border-kh-accent bg-kh-accent/5' : ''}`}>
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#213840] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm">{ARABIC_DAYS[dayIdx]}</span>
                        <span className="text-[11px] font-latin text-slate-400">{dayIso}</span>
                        {isToday && <span className="px-2 py-0.5 rounded-full bg-kh-accent text-[#0c171b] text-[10px] font-black">اليوم</span>}
                      </div>
                      <span className="text-[11px] font-black text-kh-accent">{dayLecs.length + dayExams.length} مواعيد</span>
                    </div>
                    <div className="space-y-2">
                      {dayLecs.map((lec) => {
                        const sub = state.subjects.find((s) => s.id === lec.subjectId);
                        const pairedQuiz = dayExams.find((ex) => ex.subjectId === lec.subjectId && String(ex.scheduleType || '').startsWith('quiz'));
                        return (
                          <div key={lec.id} className="space-y-1.5">
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${lec.sessionKind === 'section' ? 'bg-purple-500/20 text-purple-300' : 'bg-sky-500/20 text-sky-300'}`}>{lec.sessionKind === 'section' ? '🧪 سكشن' : '🎓 محاضرة'}</span>
                                <span className="font-black">{sub?.name}</span>
                              </div>
                              <div className="text-[11px] font-bold text-kh-accent">{formatTime12h(lec.startTime)} - {formatTime12h(lec.endTime)} {lec.lectureHall ? `• ${lec.lectureHall}` : ''}</div>
                            </div>
                            {pairedQuiz && (
                              <div className="mr-4 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-black text-kh-gold">⚡ كويز مباشر بعد الحصة — {sub?.name} {pairedQuiz.notes ? `(${pairedQuiz.notes})` : ''}</span>
                                <span className="text-[11px] font-bold text-amber-200">{pairedQuiz.examTime ? formatTime12h(pairedQuiz.examTime) : ''}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {dayExams.filter((ex) => !(String(ex.scheduleType || '').startsWith('quiz') && dayLecs.some((l) => l.subjectId === ex.subjectId))).map((ex) => {
                        const sub = state.subjects.find((s) => s.id === ex.subjectId);
                        return (
                          <div key={ex.id} className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-black text-kh-gold">🗓️ {ex.title || sub?.name || 'امتحان رسمي'} {ex.notes ? `— ${ex.notes}` : ''}</span>
                            <span className="text-[11px] font-bold text-amber-200">{ex.examTime ? formatTime12h(ex.examTime) : ''} {ex.hall ? `• ${ex.hall}` : ''}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(() => {
            const upcomingOfficial = visibleTermExamSchedulesAll
              .filter((s) => { const d = daysUntilDate(s.examDate); return d === null || d >= 0; })
              .sort((a, b) => (a.examDate || '').localeCompare(b.examDate || '') || (a.examTime || '').localeCompare(b.examTime || ''));
            return upcomingOfficial.length > 0 ? (
              <div className="glass-card rounded-2xl p-4 border border-kh-gold/35 space-y-2.5">
                <div className="font-black text-sm text-kh-gold">🗓️ الامتحانات الرسمية القادمة (عملي • فاينل • كويزات • تخلفاتك)</div>
                <div className="space-y-2">
                  {upcomingOfficial.map((ex) => {
                    const sub = state.subjects.find((s) => s.id === ex.subjectId);
                    const dLeft = daysUntilDate(ex.examDate);
                    return (
                      <div key={ex.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-black">{ex.title || sub?.name} {(ex.scheduleType === 'makeup' || ex.scheduleType === 'carryover') ? <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">تخلفات</span> : null}</div>
                          <div className="text-[11px] font-bold text-slate-400">{ex.examDate} {ex.examTime ? `• ${formatTime12h(ex.examTime)}` : ''} {ex.hall ? `• ${ex.hall}` : ''}</div>
                        </div>
                        {dLeft !== null && (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-kh-gold font-black text-[11px]">
                            {dLeft === 0 ? 'اليوم!' : `باقي ${dLeft} يوم`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null;
          })()}
        </div>
      )}

      {mainTab === 'lectures' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setWeekMode('current')} className={`px-4 py-2 rounded-xl text-xs font-black transition ${weekMode === 'current' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>
                الأسبوع الحالي ({formatWeekRangeAr(thisSat)})
              </button>
              <button type="button" onClick={() => setWeekMode('next')} className={`px-4 py-2 rounded-xl text-xs font-black transition inline-flex items-center gap-1.5 ${weekMode === 'next' ? 'bg-orange-500 text-white' : 'glass-card text-slate-400'}`}>
                <span>الأسبوع القادم ({formatWeekRangeAr(nextSat)})</span>
                {nextWeekSpecialCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black">{nextWeekSpecialCount} جديد</span>
                )}
              </button>
            </div>

            {currentUser?.role === 'student' && (
              <button type="button" onClick={() => setView('profile')} className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-kh-gold text-xs font-black inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{studentSel ? `مجموعة ${studentSel.group} • سكشن ${studentSel.section}` : 'حدد مجموعتك وسكشنك'}</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            {WEEK_ORDER.map((dayIdx) => {
              const dayIso = computeDateForDayInWeek(activeWeekSat, dayIdx);
              const dayStatus = getAcademicDayStatus(dayIso, termAgenda);
              const items = dayStatus.paused ? [] : termLectures.filter((l) => l.dayOfWeek === dayIdx).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
              const isToday = weekMode === 'current' && todayDay === dayIdx;
              return (
                <div key={dayIdx} className={`glass-card rounded-2xl p-4 sm:p-5 transition ${isToday ? 'border-2 border-kh-accent bg-kh-accent/5' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200 dark:border-[#213840]">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-base">{ARABIC_DAYS[dayIdx]}</span>
                      {isToday && <span className="px-2.5 py-0.5 rounded-full bg-kh-accent text-[#0c171b] text-[10px] font-black">اليوم</span>}
                    </div>
                    <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${items.length ? 'bg-kh-accent/15 text-kh-accent' : 'bg-emerald-500/10 text-emerald-400'}`}>
                      {items.length ? `${items.length} مواعيد` : 'يوم راحة ومذاكرة ☕'}
                    </span>
                  </div>

                  {dayStatus.paused ? (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs font-bold flex items-center gap-2">
                      <span className="text-lg">{dayStatus.icon || '📅'}</span>
                      <div>
                        <div className="font-black text-kh-gold">{dayStatus.title}</div>
                        <div className="text-slate-300 mt-0.5">{dayStatus.reason}</div>
                      </div>
                    </div>
                  ) : !items.length ? (
                    <div className="text-xs font-bold text-slate-400">لا توجد محاضرات أو سكاشن لك في هذا اليوم — استغل الوقت في مراجعة الفصول وحل الامتحانات.</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {items.map((lec) => {
                        const sub = state.subjects.find((s) => s.id === lec.subjectId);
                        const eType = lec.entryType || 'regular';
                        return (
                          <div key={lec.id} className={`p-3.5 rounded-2xl border space-y-1.5 ${lec.status === 'canceled' ? 'bg-rose-500/10 border-rose-500/35 opacity-80' : eType === 'makeup' ? 'bg-orange-500/10 border-orange-500/40' : eType === 'extra' ? 'bg-purple-500/10 border-purple-500/40' : 'bg-slate-50 dark:bg-[#0d181c] border-slate-200 dark:border-[#213840]'}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className={`font-black text-sm ${lec.status === 'canceled' ? 'line-through text-rose-300' : ''}`}>{sub?.name}</span>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${lec.sessionKind === 'section' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/35' : 'bg-sky-500/20 text-sky-300 border border-sky-500/35'}`}>
                                  {lec.sessionKind === 'section' ? '🧪 سكشن' : '🎓 محاضرة'}
                                </span>
                                {eType === 'makeup' && <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-400 text-[10px] font-black">🟠 تعويضية</span>}
                                {eType === 'extra' && <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-[10px] font-black">🟣 إضافية</span>}
                                {lec.status === 'canceled' && <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 text-[10px] font-black">⛔ ملغية</span>}
                                {lec.status === 'moved' && <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-kh-gold text-[10px] font-black">تعديل مدرج</span>}
                              </div>
                            </div>
                            <div className="text-xs font-extrabold text-kh-accent flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>من {formatTime12h(lec.startTime)} إلى {formatTime12h(lec.endTime)}</span>
                            </div>
                            <div className="text-[11px] font-bold text-slate-400 flex flex-wrap gap-3">
                              {lec.lectureHall && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-kh-gold" />{lec.lectureHall}</span>}
                              {lec.doctorName && <span>👨‍🏫 {lec.doctorName}</span>}
                              {currentUser?.role !== 'student' && <span className="text-kh-gold">• {formatLectureAudience(lec)}</span>}
                            </div>
                            {lec.urgentNote && <div className="text-[11px] font-black text-amber-400">⚡ {lec.urgentNote}</div>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mainTab === 'exams' && (
        <div className="space-y-4">
          {/* Permanent Ibn Al-Haytham Reminder Banner + Direct Link if configured */}
          <div className="glass-card rounded-2xl p-4 border border-sky-500/35 bg-sky-500/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-black text-sky-300">
              📍 تنبيه هام: لمعرفة مكان ورقم لجنتك الخاصة في الامتحانات، راجع حسابك على <strong className="text-white">نظام ابن الهيثم</strong>.
            </div>
            {ibnUrl && (
              <a
                href={ibnUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black inline-flex items-center gap-1.5 shrink-0 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" /><span>فتح نظام ابن الهيثم لمعرفة لجنتك</span>
              </a>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scroll">
            <button type="button" onClick={() => setExamTypeTab('all')} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black transition ${examTypeTab === 'all' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>
              الكل ({upcomingAllExamsCount})
            </button>
            {SCHEDULE_TYPES.map((st) => {
              const cnt = visibleTermExamSchedulesAll.filter((s) => s.scheduleType === st.id).length;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setExamTypeTab(st.id)}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black transition ${examTypeTab === st.id ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-slate-400'}`}
                >
                  {st.label} ({cnt})
                </button>
              );
            })}
          </div>

          {!termExamSchedules.length ? (
            <div className="glass-card rounded-3xl p-10 text-center text-sm font-bold text-slate-400">لم يتم إضافة مواعيد في هذا الجدول بعد.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {termExamSchedules.map((item) => {
                const sub = state.subjects.find((s) => s.id === item.subjectId);
                const meta = SCHEDULE_TYPES.find((t) => t.id === item.scheduleType) || SCHEDULE_TYPES[0];
                const dLeft = daysUntilDate(item.examDate);
                const typeTheme = item.scheduleType === 'final'
                  ? 'border-rose-500/40 bg-rose-500/[0.04]'
                  : item.scheduleType === 'midterm'
                    ? 'border-indigo-500/40 bg-indigo-500/[0.04]'
                    : item.scheduleType === 'practical'
                      ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
                      : item.scheduleType === 'makeup'
                        ? 'border-orange-500/40 bg-orange-500/[0.04]'
                        : 'border-amber-500/40 bg-amber-500/[0.04]';
                return (
                  <div key={item.id} className={`glass-card rounded-2xl p-5 flex flex-col justify-between gap-3 border ${typeTheme}`}>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black border ${meta.badge}`}>{meta.label}</span>
                        {dLeft !== null && (
                          <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black ${dLeft < 0 ? 'bg-slate-200 dark:bg-[#192d35] text-slate-400' : dLeft <= 3 ? 'bg-rose-500/20 text-rose-400' : 'bg-kh-accent/15 text-kh-accent'}`}>
                            {dLeft < 0 ? 'انتهى الموعد' : dLeft === 0 ? 'اليوم! 🔥' : `متبقي ${dLeft} يوم`}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-black">{sub?.name || 'مادة دراسية'}</h3>
                      {item.group && <div className="text-[11px] font-black text-kh-gold">🎯 {formatLectureAudience(item)}</div>}
                      <div className="text-xs font-bold text-slate-400 flex flex-wrap gap-3">
                        <span>📅 {item.examDate}</span>
                        <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-kh-accent" />{item.examEndTime ? `من ${formatTime12h(item.examTime)} إلى ${formatTime12h(item.examEndTime)}` : `الساعة ${formatTime12h(item.examTime)}`}</span>
                      </div>
                      {item.syllabusNotes && (
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] text-[11px] font-bold text-slate-300">📌 المقرر: {item.syllabusNotes}</div>
                      )}
                      <div className="text-[11px] font-bold text-sky-400 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span>📍 انظر في نظام ابن الهيثم لمعرفة مكان لجنتك</span>
                        {ibnUrl && (
                          <a href={ibnUrl} target="_blank" rel="noopener noreferrer" className="underline font-black text-kh-accent inline-flex items-center gap-1">
                            <span>ابن الهيثم</span><ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    {sub && (
                      <button type="button" onClick={() => openSubject(sub.id)} className="w-full py-2 rounded-xl bg-kh-accent/15 hover:bg-kh-accent hover:text-[#0c171b] text-kh-accent text-xs font-black flex items-center justify-center gap-1.5 transition">
                        <span>ابدأ المراجعة وحل امتحانات المادة</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mainTab === 'agenda' && (
        <div className="space-y-4">
          <div className="glass-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-black text-base flex items-center gap-2 text-sky-400">
                <CalendarRange className="w-5 h-5" /><span>الأجندة الأكاديمية الرسمية — {activeTerm?.title}</span>
              </h2>
            </div>
            {termAgenda.notes && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-bold text-kh-gold">
                📌 {termAgenda.notes}
              </div>
            )}
            {!filledMilestones.length ? (
              <div className="py-10 text-center text-xs font-bold text-slate-400">لم تقم الإدارة بإضافة تواريخ الأجندة الأكاديمية لهذا الترم بعد.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filledMilestones.map((m) => {
                  const dateVal = termAgenda[m.key];
                  const dLeft = daysUntilDate(dateVal);
                  return (
                    <div key={m.key} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg">{m.icon}</span>
                        {dLeft !== null && (
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${dLeft < 0 ? 'bg-slate-200 dark:bg-[#192d35] text-slate-400' : dLeft === 0 ? 'bg-emerald-500/20 text-emerald-400' : dLeft <= 7 ? 'bg-rose-500/20 text-rose-400' : 'bg-sky-500/15 text-sky-300'}`}>
                            {dLeft < 0 ? 'انتهى' : dLeft === 0 ? 'اليوم! 🔥' : `متبقي ${dLeft} يوم`}
                          </span>
                        )}
                      </div>
                      <div className="font-black text-sm">{m.label}</div>
                      <div className="text-xs font-black font-latin text-kh-accent">📅 {dateVal}</div>
                    </div>
                  );
                })}
              </div>
            )}
            {termHolidays.length > 0 && (
              <div className="pt-4 mt-2 border-t border-slate-200 dark:border-[#213840] space-y-2.5">
                <h3 className="font-black text-sm text-emerald-400">🌴 الإجازات والعطلات الرسمية</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {termHolidays.map((h) => (
                    <div key={h.id} className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-1">
                      <div className="font-black text-sm text-emerald-400">🌴 {h.name}</div>
                      <div className="text-xs font-black font-latin text-kh-gold">📅 {h.date}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
