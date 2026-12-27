import React, { useMemo } from 'react';
import { Download, AlertTriangle, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { computeFirstAttemptLeaderboard, computeHardestQuestions } from '../../utils/grading';
import { exportGradesCsv } from '../../utils/formatters';

export default function AdminAnalyticsTab() {
  const { state, activeTerm, activeTermSubjectIds } = useApp();

  const lbRows = useMemo(() => computeFirstAttemptLeaderboard({
    attempts: state.attempts,
    users: state.users,
    exams: state.exams,
    qaSandboxUsers: state.config?.qaSandboxUsers || [],
    activeTermSubjectIds,
    subjectId: 'all'
  }), [state.attempts, state.users, state.exams, state.config?.qaSandboxUsers, activeTermSubjectIds]);

  const hardest = useMemo(() => {
    const missMap = {};
    const sandboxSet = new Set((state.config?.qaSandboxUsers || []).map((k) => String(k).toLowerCase()));
    const examMap = Object.fromEntries((state.exams || []).map((e) => [e.id, e]));
    (state.attempts || []).forEach((att) => {
      if (att.isTestMode || sandboxSet.has(String(att.userKey || '').toLowerCase())) return;
      const ex = examMap[att.examId];
      if (!ex || ex.termId !== activeTerm?.id || ex.isPrivateMaster) return;
      (att.wrongQIds || []).forEach((qIdx) => {
        const q = (ex.questions || [])[qIdx];
        if (!q) return;
        const key = `${ex.id}::${qIdx}`;
        if (!missMap[key]) {
          missMap[key] = {
            examTitle: ex.title,
            qIdx: qIdx + 1,
            qText: q.q,
            options: q.options || [],
            correctAnswer: (q.options || [])[q.correct] || '',
            explanation: q.explanation || '',
            topic: q.topic || 'عام',
            misses: 0
          };
        }
        missMap[key].misses += 1;
      });
    });
    return Object.values(missMap).sort((a, b) => b.misses - a.misses).slice(0, 15);
  }, [state.attempts, state.exams, activeTerm]);

  // Anonymous Printable PDF Report for Batch Group (ZERO Student Names or Codes!)
  const exportHardestQuestionsPdf = () => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    const escHtml = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const cardsHtml = hardest.map((item, i) => `
      <div class="q-card">
        <div class="q-meta">
          <span class="badge">#${i + 1} • ${escHtml(item.examTitle)} (${escHtml(item.topic)})</span>
          <span class="miss-badge">تكرر الخطأ ${item.misses} مرة</span>
        </div>
        <div class="q-text">${escHtml(item.qText)}</div>
        <div class="ans-box">✅ الإجابة الصحيحة: <strong>${escHtml(item.correctAnswer)}</strong></div>
        ${item.explanation ? `<div class="exp-box">💡 الشرح: ${escHtml(item.explanation)}</div>` : ''}
      </div>
    `).join('');

    w.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>أهم الأسئلة التي أخطأ فيها الطلاب — KH EXAM</title>
  <style>
    body { font-family: 'Cairo', Tahoma, Arial, sans-serif; padding: 28px; color: #0f172a; max-width: 850px; margin: 0 auto; }
    .header { background: #0e1b20; color: #fff; padding: 20px 24px; border-radius: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
    .header h1 { margin: 0; font-size: 20px; color: #4ead8a; }
    .header p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
    .q-card { border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; margin-bottom: 12px; page-break-inside: avoid; }
    .q-meta { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 11px; font-weight: bold; }
    .badge { background: #f1f5f9; color: #334155; padding: 3px 10px; border-radius: 8px; }
    .miss-badge { background: #fee2e2; color: #b91c1c; padding: 3px 10px; border-radius: 8px; }
    .q-text { font-size: 14px; font-weight: 800; margin-bottom: 8px; line-height: 1.6; }
    .ans-box { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 8px 12px; border-radius: 10px; font-size: 13px; margin-bottom: 6px; }
    .exp-box { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 8px 12px; border-radius: 10px; font-size: 12px; }
    .print-btn { background: #4ead8a; color: #0b1519; border: none; padding: 10px 20px; border-radius: 10px; font-weight: 900; cursor: pointer; font-size: 13px; }
    @media print { .no-print { display: none !important; } body { padding: 10px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>KH EXAM — ملف مراجعة أصعب الأسئلة للدفعة</h1>
      <p>${escHtml(activeTerm?.title || '')} • ملخص عام للأسئلة الأكثر خطأً للتركيز عليها قبل الامتحان (بدون أسماء طلاب)</p>
    </div>
    <button class="print-btn no-print" onclick="window.print()">🖨️ حفظ كـ PDF / طباعة</button>
  </div>
  ${cardsHtml || '<p style="text-align:center;color:#64748b;">لا توجد أخطاء مسجلة بعد.</p>'}
</body>
</html>`);
    w.document.close();
  };

  return (
    <div className="space-y-5">
      <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-black text-base">📄 ملف مراجعة أصعب الأسئلة للدفعة (PDF بدون أسماء طلاب)</h2>
          <p className="text-xs font-bold text-slate-400 mt-0.5">يُصدر ملف PDF جاهز للنشر على جروب الدفعة بالأسئلة الأكثر خطأً وإجاباتها وشرحها فقط (بدون أي اسم أو كود طالب).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!hardest.length} onClick={exportHardestQuestionsPdf} className="px-4 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-40">
            <FileText className="w-4 h-4" /><span>تصدير PDF للدفعة (بدون أسماء)</span>
          </button>
          <button type="button" onClick={() => exportGradesCsv(lbRows, `kh_exam_grades_${new Date().toISOString().slice(0, 10)}.csv`)} className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1.5">
            <Download className="w-4 h-4" /><span>درجات الأدمن (CSV)</span>
          </button>
        </div>
      </div>

      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h2 className="font-black text-base flex items-center gap-2 text-rose-400">
          <AlertTriangle className="w-5 h-5" />
          <span>أكثر الأسئلة خطأً على مستوى الدفعة ({hardest.length})</span>
        </h2>
        {!hardest.length ? (
          <div className="text-xs font-bold text-slate-400 py-6 text-center">ستظهر هنا الأسئلة الأكثر خطأً بمجرد حل الطلاب للامتحانات لتتمكن من تصديرها PDF للدفعة.</div>
        ) : (
          <div className="space-y-2.5">
            {hardest.map((item, idx) => (
              <div key={idx} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-rose-500/25 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-kh-gold">{item.examTitle} • سؤال #{item.qIdx} ({item.topic})</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 text-[11px] font-black shrink-0">{item.misses} خطأ</span>
                </div>
                <div className="text-xs sm:text-sm font-black">{item.qText}</div>
                <div className="text-xs font-extrabold text-emerald-400">✅ الصحيح: {item.correctAnswer}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
