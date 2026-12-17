/**
 * Arabic Formatting, Privacy Masking, Countdowns & CSV Export Helpers
 */
export const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const SCHEDULE_TYPES = [
  { id: 'quiz1', label: 'كويز أول (محاضرات)', badge: 'bg-sky-500/15 text-sky-400 border-sky-500/35' },
  { id: 'quiz2', label: 'كويز ثاني (محاضرات)', badge: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/35' },
  { id: 'quiz1_sec', label: 'كويز أول (سكاشن)', badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35' },
  { id: 'quiz2_sec', label: 'كويز ثاني (سكاشن)', badge: 'bg-teal-500/15 text-teal-300 border-teal-500/35' },
  { id: 'midterm', label: 'الميدتيرم', badge: 'bg-amber-500/15 text-kh-gold border-amber-500/35' },
  { id: 'practical', label: 'العملي', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' },
  { id: 'final', label: 'الفاينل', badge: 'bg-rose-500/15 text-rose-400 border-rose-500/35' },
  { id: 'makeup', label: 'التخلفات', badge: 'bg-purple-500/15 text-purple-400 border-purple-500/35' }
];

export function maskFirstNameOnly(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || 'طالب';
  return `${parts[0]} •••`;
}

export function formatArabicDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(iso).slice(0, 10);
  }
}

export function formatTime12h(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  let h = Number(hStr);
  const suffix = h >= 12 ? 'م' : 'ص';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${mStr} ${suffix}`;
}

export function daysUntilDate(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

export function isExamLiveBySchedule(exam) {
  if (!exam) return false;
  if (exam.published) return true;
  if (exam.publishAt) {
    const t = new Date(exam.publishAt).getTime();
    if (Number.isFinite(t) && Date.now() >= t) return true;
  }
  return false;
}

export function exportGradesCsv(rows, filename = 'kh_exam_grades.csv') {
  const headers = ['الترتيب', 'الاسم', 'كود الطالب', 'عدد الامتحانات', 'المتوسط %', 'إجمالي النقاط'];
  const lines = [headers.join(',')];
  rows.forEach((r) => {
    lines.push([r.rank, `"${String(r.fullName || '').replace(/"/g, '""')}"`, r.studentId || '', r.examsCount, r.avgPct, r.points].join(','));
  });
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
