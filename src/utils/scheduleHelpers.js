/**
 * University Weekly Schedule Helpers:
 * - Separate Groups (A / B / C) — no shared "All Groups" slot
 * - Individual Student Sections (1..20) mapped cleanly to Paired Double Sections (1&2, 3&4, ..., 19&20)
 * - Saturday-to-Friday Egyptian University Week engine (Regular, Compensatory/Makeup, Extra)
 * - Academic Term Agenda milestones
 */

export const GROUP_OPTIONS = [
  { id: 'A', label: 'مجموعة A' },
  { id: 'B', label: 'مجموعة B' },
  { id: 'C', label: 'مجموعة C' }
];

export const STUDENT_GROUP_OPTIONS = GROUP_OPTIONS;

export const SECTION_NUMBERS = Array.from({ length: 20 }, (_, i) => String(i + 1));

export const DOUBLE_SECTION_OPTIONS = Array.from({ length: 10 }, (_, i) => {
  const a = i * 2 + 1;
  const b = a + 1;
  return { id: `${a}-${b}`, label: `سكشن ${a} و ${b}`, members: [String(a), String(b)] };
});

export const SESSION_KINDS = [
  { id: 'lecture', label: 'محاضرة (مدرج — للمجموعة)' },
  { id: 'section', label: 'سكشن (قاعة/معمل — لسكشن مزدوج)' }
];

export const ENTRY_TYPES = [
  { id: 'regular', label: 'ثابتة أسبوعياً' },
  { id: 'makeup', label: 'محاضرة تعويضية' },
  { id: 'extra', label: 'محاضرة إضافية' }
];

export const AGENDA_MILESTONES = [
  { key: 'termStart', label: 'بداية الفصل الدراسي', icon: '🎓' },
  { key: 'quiz1Start', label: 'بداية أسبوع الكويز الأول', icon: '📝' },
  { key: 'midtermStart', label: 'بداية امتحانات الميدتيرم', icon: '📘' },
  { key: 'quiz2Start', label: 'بداية أسبوع الكويز الثاني', icon: '✍️' },
  { key: 'practicalStart', label: 'بداية الامتحانات العملية', icon: '🔬' },
  { key: 'carryoverStart', label: 'بداية امتحانات التخلفات', icon: '📌' },
  { key: 'lastLecture', label: 'آخر يوم للمحاضرات', icon: '🏁' },
  { key: 'finalStart', label: 'بداية امتحانات الفاينل (نهاية الفصل)', icon: '🏆' },
  { key: 'termEnd', label: 'نهاية الفصل الدراسي', icon: '✅' }
];

function toLocalIso(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekStartSaturday(refDate = new Date()) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const day = d.getDay();
  const diffToSat = day === 6 ? 0 : -(day + 1);
  d.setDate(d.getDate() + diffToSat);
  return toLocalIso(d);
}

export function getNextWeekStartSaturday(refDate = new Date()) {
  const satIso = getWeekStartSaturday(refDate);
  const [y, m, d] = satIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 7);
  return toLocalIso(dt);
}

export function formatWeekRangeAr(satIso) {
  if (!satIso) return '';
  const [y, m, d] = satIso.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  const end = new Date(y, m - 1, d + 6);
  const fmt = (dt) => dt.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
  return `${fmt(start)} — ${fmt(end)}`;
}

export function isLectureVisibleForWeek(lec, weekStartSat) {
  const type = lec.entryType || 'regular';
  if (type === 'regular') return true;
  if (!lec.targetWeekStart) return true;
  return lec.targetWeekStart === weekStartSat;
}

/**
 * Checks whether a student's section number (e.g. '1' or '2') matches a lecture's section rule:
 * - Lecture ('lecture') applies to the whole assigned Group (A, B, or C).
 * - Section ('section') applies ONLY to its paired double-section (e.g. '1-2' matches ONLY '1' or '2').
 */
export function doesSectionMatch(lecSection, studentSection) {
  if (!lecSection || lecSection === 'group_all' || lecSection === 'all') return true;
  const s = String(studentSection || '');
  if (lecSection.includes('-')) {
    const [a, b] = lecSection.split('-').map((x) => x.trim());
    return s === a || s === b;
  }
  return s === String(lecSection);
}

export function isLectureVisibleForStudent(lec, user, termId) {
  if (!user || user.role !== 'student') return true;
  const sel = user.termSections?.[termId];
  if (!sel) return false;
  const lecGroup = lec.group || 'A';
  const groupOk = lecGroup === 'all' || lecGroup === sel.group;
  if (!groupOk) return false;
  if (lec.sessionKind === 'section') {
    return doesSectionMatch(lec.section, sel.section);
  }
  return doesSectionMatch(lec.section, sel.section);
}

export function formatLectureAudience(lec) {
  const g = lec.group && lec.group !== 'all' ? `مجموعة ${lec.group}` : 'مجموعة A';
  if (lec.sessionKind === 'section' && lec.section && lec.section !== 'group_all' && lec.section !== 'all') {
    const pair = DOUBLE_SECTION_OPTIONS.find((d) => d.id === lec.section);
    return `${g} • ${pair ? pair.label : `سكشن ${lec.section}`}`;
  }
  return `${g} (محاضرة المجموعة)`;
}

/**
 * Given a Saturday week start ISO ('YYYY-MM-DD') and JS dayOfWeek (6=Sat, 0=Sun..5=Fri),
 * returns the exact calendar ISO date for that day in that week.
 */
export function computeDateForDayInWeek(weekStartSatIso, dayOfWeek) {
  const [y, m, d] = weekStartSatIso.split('-').map(Number);
  const offset = dayOfWeek === 6 ? 0 : dayOfWeek + 1;
  const dt = new Date(y, m - 1, d + offset);
  return toLocalIso(dt);
}

/**
 * Auto-generates Quiz exam schedule entries directly from the regular weekly timetable:
 * - quiz1 / quiz2 -> pulls from regular lectures (sessionKind === 'lecture')
 * - quiz1_sec / quiz2_sec -> pulls from regular sections (sessionKind === 'section')
 */
export function generateQuizScheduleFromTimetable({
  lecturesSchedule = [],
  termId,
  scheduleType,
  weekStartDate,
  groupFilter = 'all',
  syllabusBySubject = {},
  idFactory = () => `esch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
}) {
  const targetKind = scheduleType === 'quiz1_sec' || scheduleType === 'quiz2_sec' ? 'section' : 'lecture';
  const refDate = weekStartDate ? new Date(`${weekStartDate}T00:00:00`) : new Date();
  const satIso = getWeekStartSaturday(refDate);

  const matching = lecturesSchedule.filter((l) => {
    if (l.termId !== termId) return false;
    if ((l.entryType || 'regular') !== 'regular') return false;
    if ((l.sessionKind || 'lecture') !== targetKind) return false;
    if (groupFilter !== 'all' && l.group !== groupFilter) return false;
    return true;
  });

  return matching.map((l) => ({
    id: idFactory(),
    termId,
    scheduleType,
    subjectId: l.subjectId,
    examDate: computeDateForDayInWeek(satIso, Number(l.dayOfWeek)),
    examTime: l.startTime || '10:00',
    group: l.group || 'A',
    section: l.section || 'group_all',
    sessionKind: targetKind,
    syllabusNotes: (syllabusBySubject[l.subjectId] || '').trim(),
    generatedFromTimetable: true
  }));
}

/**
 * Filters an exam schedule item for a student:
 * - General exams (Midterm/Final/Practical/Carryover without group) -> visible to all students.
 * - Group/Section-specific quizzes -> visible ONLY to matching Group & Double Section!
 */
export function isExamScheduleVisibleForStudent(item, user, termId) {
  if (!user || user.role !== 'student') return true;
  if (!item.group) return true;
  return isLectureVisibleForStudent(item, user, termId);
}

export function isLectureCanceledForWeek(lec, weekStartSat) {
  if (!lec?.canceled) return false;
  if (!lec.canceledWeekStart) return true;
  return lec.canceledWeekStart === weekStartSat;
}

function addDaysIso(iso, days) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return toLocalIso(dt);
}

/**
 * Evaluates whether regular lectures/sections are paused on a given ISO date ('YYYY-MM-DD')
 * based on the term's Academic Agenda & Official Holidays:
 * - Official Holiday (single day or multi-day range date..endDate) -> PAUSED
 * - Before termStart -> PAUSED
 * - After lastLecture or termEnd -> PAUSED
 * - Midterm week (midtermStart .. +6 days) -> PAUSED (Midterm exams only)
 * - Practical / Carryover week (practicalStart / carryoverStart .. +6 days) -> PAUSED
 * - Finals (finalStart onwards) -> PAUSED
 * - Quizzes weeks -> ACTIVE (lectures & sections continue normally alongside quizzes!)
 */
export function getAcademicDayStatus(dateIso, termAgenda = {}) {
  if (!dateIso || !termAgenda) return { paused: false };

  // 1. Official Holidays (supports single day OR multi-day range date .. endDate)
  const holidays = Array.isArray(termAgenda.holidays) ? termAgenda.holidays : [];
  for (const h of holidays) {
    if (!h?.date) continue;
    const end = h.endDate && h.endDate >= h.date ? h.endDate : h.date;
    if (dateIso >= h.date && dateIso <= end) {
      const rangeLabel = end > h.date ? ` (${h.date} إلى ${end})` : ` (${h.date})`;
      return {
        paused: true,
        type: 'holiday',
        icon: '🌴',
        title: `إجازة رسمية — ${h.name}`,
        reason: `عطلة رسمية${rangeLabel} — لا توجد محاضرات أو سكاشن في هذا اليوم.`
      };
    }
  }

  // 2. Before Term Start
  if (termAgenda.termStart && dateIso < termAgenda.termStart) {
    return {
      paused: true,
      type: 'before_term',
      icon: '⏳',
      title: 'لم تبدأ المحاضرات بعد',
      reason: `يبدأ جدول المحاضرات والسكاشن تلقائياً مع بداية الفصل الدراسي (${termAgenda.termStart}).`
    };
  }

  // 3. Finals period
  if (termAgenda.finalStart && dateIso >= termAgenda.finalStart) {
    return {
      paused: true,
      type: 'final',
      icon: '🏆',
      title: 'فترة امتحانات الفاينل (نهاية الفصل)',
      reason: 'توقفت المحاضرات والسكاشن تلقائياً — التركيز على جدول امتحانات الفاينل. بالتوفيق!'
    };
  }

  // 4. Practical / Carryover exams week (typically the week before Finals)
  const pracStart = termAgenda.practicalStart || '';
  const carryStart = termAgenda.carryoverStart || '';
  const inPrac = pracStart && dateIso >= pracStart && dateIso <= addDaysIso(pracStart, 6);
  const inCarry = carryStart && dateIso >= carryStart && dateIso <= addDaysIso(carryStart, 6);
  if (inPrac || inCarry) {
    return {
      paused: true,
      type: 'practical',
      icon: '🔬',
      title: 'أسبوع الامتحانات العملية والتخلفات',
      reason: 'تتوقف المحاضرات والسكاشن تلقائياً خلال أسبوع العملي والتخلفات — راجع جدول الامتحانات.'
    };
  }

  // 5. After Last Lecture / Term End
  const endBound = termAgenda.lastLecture || termAgenda.termEnd || '';
  if (endBound && dateIso > endBound) {
    return {
      paused: true,
      type: 'after_term',
      icon: '🏁',
      title: 'انتهت المحاضرات والسكاشن لهذا الفصل',
      reason: 'تم إيقاف جدول المحاضرات والسكاشن تلقائياً بعد آخر محاضرة — استغل الوقت في المراجعة وحل الامتحانات.'
    };
  }

  // 6. Midterm Week (7 days: midtermStart .. +6 days)
  if (termAgenda.midtermStart && dateIso >= termAgenda.midtermStart && dateIso <= addDaysIso(termAgenda.midtermStart, 6)) {
    return {
      paused: true,
      type: 'midterm',
      icon: '📘',
      title: 'أسبوع امتحانات الميدتيرم',
      reason: 'تتوقف المحاضرات والسكاشن خلال أسبوع الميدتيرم — راجع جدول الميدتيرم فقط.'
    };
  }

  return { paused: false };
}

/**
 * Finds an upcoming official holiday 0..2 days away whose multi-day range hasn't been confirmed yet,
 * so Super Admin gets a proactive prompt asking how many days the university announced.
 */
export function getUpcomingHolidayNeedingPrompt(termAgenda = {}, todayIso) {
  if (!todayIso || !Array.isArray(termAgenda?.holidays)) return null;
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const todayDt = new Date(ty, tm - 1, td);
  for (const h of termAgenda.holidays) {
    if (!h?.date || h.rangeConfirmed) continue;
    const [hy, hm, hd] = h.date.split('-').map(Number);
    const holDt = new Date(hy, hm - 1, hd);
    const diffDays = Math.round((holDt - todayDt) / (24 * 60 * 60 * 1000));
    if (diffDays >= 0 && diffDays <= 2) {
      return { ...h, diffDays };
    }
  }
  return null;
}

/**
 * V5.3 Dynamic Quiz-Week Detector:
 * Uses quiz1Start / quiz2Start from Academic Agenda as a 6-day window trigger;
 * UI attaches the badge ONLY to the student's actual scheduled lectures & sections that day (ignoring Rest days).
 */
export function getActiveQuizWeekLabel(dateIso, termAgenda = {}) {
  if (!dateIso || !termAgenda) return '';
  const inWindow = (startIso, days = 6) => {
    if (!startIso) return false;
    const s = new Date(`${startIso}T00:00:00`);
    const d = new Date(`${dateIso}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(d.getTime())) return false;
    const diffDays = Math.floor((d.getTime() - s.getTime()) / 86400000);
    return diffDays >= 0 && diffDays < days;
  };
  if (inWindow(termAgenda.quiz1Start, 6)) return 'اختبار مصغر أول';
  if (inWindow(termAgenda.quiz2Start, 6)) return 'اختبار مصغر ثان';
  return '';
}
