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
