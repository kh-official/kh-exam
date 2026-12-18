import React, { useMemo } from 'react';
import { CalendarDays, ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { daysUntilDate, SCHEDULE_TYPES } from '../../utils/formatters';
import { isExamScheduleVisibleForStudent } from '../../utils/scheduleHelpers';

const AGENDA_WATCH = [
  { key: 'finalStart', label: 'امتحانات الفاينل (نهاية الفصل)', icon: '🏆', windowDays: 10 },
  { key: 'midtermStart', label: 'امتحانات الميدتيرم', icon: '📘', windowDays: 10 },
  { key: 'quiz1Start', label: 'أسبوع الكويز الأول', icon: '📝', windowDays: 5 },
  { key: 'quiz2Start', label: 'أسبوع الكويز الثاني', icon: '✍️', windowDays: 5 },
  { key: 'practicalStart', label: 'الامتحانات العملية', icon: '🔬', windowDays: 5 },
  { key: 'carryoverStart', label: 'امتحانات التخلفات', icon: '📌', windowDays: 5 }
];

function formatArDate(iso) {
  if (!iso) return '';
  try {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return iso;
  }
}

export default function ExamCountdownBanner({ onOpenSchedule = null }) {
  const { state, currentUser, activeTerm, setView } = useApp();

  const upcomingAlerts = useMemo(() => {
    if (!activeTerm?.id) return [];
    const alerts = [];
    const seenDates = new Set();

    // 1. Check Academic Term Agenda milestones
    const termAgenda = state.academicAgenda?.[activeTerm.id] || {};
    AGENDA_WATCH.forEach((m) => {
      const dateStr = termAgenda[m.key];
      if (!dateStr) return;
      const dLeft = daysUntilDate(dateStr);
      if (dLeft !== null && dLeft >= 0 && dLeft <= m.windowDays) {
        alerts.push({
          id: `ag_${m.key}`,
          icon: m.icon,
          title: m.label,
          dateStr,
          daysLeft: dLeft
        });
        seenDates.add(`${m.key}_${dateStr}`);
      }
    });

    // 2. Check Official Exam Schedules (nearest upcoming per type if within window)
    const visibleScheds = (state.examSchedules || [])
      .filter((s) => s.termId === activeTerm.id && s.examDate)
      .filter((s) => isExamScheduleVisibleForStudent(s, currentUser, activeTerm.id))
      .sort((a, b) => (a.examDate || '').localeCompare(b.examDate || ''));

    const addedTypes = new Set();
    visibleScheds.forEach((s) => {
      const type = s.scheduleType || 'midterm';
      if (addedTypes.has(type)) return;
      const win = (type === 'final' || type === 'midterm') ? 10 : 5;
      const dLeft = daysUntilDate(s.examDate);
      if (dLeft !== null && dLeft >= 0 && dLeft <= win) {
        const subName = state.subjects.find((x) => x.id === s.subjectId)?.name || '';
        const typeLabel = SCHEDULE_TYPES[type]?.label || 'امتحان رسمي';
        // Avoid duplicating exact same date/type if agenda already showed it
        if (!alerts.some((a) => a.dateStr === s.examDate && a.title.includes(typeLabel))) {
          alerts.push({
            id: `sc_${s.id}`,
            icon: type === 'final' ? '🏆' : type === 'midterm' ? '📘' : '📝',
            title: `${typeLabel}${subName ? ` — ${subName}` : ''}`,
            dateStr: s.examDate,
            daysLeft: dLeft
          });
          addedTypes.add(type);
        }
      }
    });

    return alerts.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 2);
  }, [state.academicAgenda, state.examSchedules, state.subjects, activeTerm, currentUser]);

  if (!upcomingAlerts.length) return null;

  const handleGo = () => {
    if (onOpenSchedule) onOpenSchedule();
    else setView('schedules');
  };

  return (
    <div className="space-y-2.5 animate-fade">
      {upcomingAlerts.map((al) => {
        const isToday = al.daysLeft === 0;
        const isTomorrow = al.daysLeft === 1;
        const countdownText = isToday
          ? `🔥 اليوم موعد بداية ${al.title}!`
          : isTomorrow
            ? `⚡ غداً موعد بداية ${al.title}!`
            : `⏳ متبقي ${al.daysLeft} ${al.daysLeft <= 10 ? 'أيام' : 'يوماً'} على ${al.title}`;

        return (
          <div
            key={al.id}
            className="glass-card rounded-2xl p-4 border border-amber-500/45 bg-gradient-to-l from-amber-500/15 via-kh-accent/10 to-transparent flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="text-2xl shrink-0">{al.icon}</div>
              <div className="min-w-0">
                <div className="font-black text-xs sm:text-sm text-kh-gold">{countdownText}</div>
                <div className="text-[11px] font-bold text-slate-300 mt-0.5">
                  📅 البداية يوم {formatArDate(al.dateStr)} — راجع جدول امتحاناتك الرسمي الآن.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleGo}
              className="px-3.5 py-2 rounded-xl bg-kh-gold hover:brightness-110 text-[#0c171b] text-xs font-black inline-flex items-center gap-1.5 shrink-0 transition"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>عرض الجدول الرسمي</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
