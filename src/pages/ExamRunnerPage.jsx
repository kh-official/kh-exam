import React, { useState, useEffect } from 'react';
import { Clock, Flag, CheckCircle2, RotateCcw, ArrowRight, Bookmark, Copy, Camera } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Watermark from '../components/common/Watermark';
import Modal from '../components/common/Modal';
import { getEgyptianGrade } from '../utils/grading';
import { uid } from '../utils/crypto';

export default function ExamRunnerPage() {
  const {
    state, updateState, activeExamSession, setActiveExamSession, currentUser,
    currentUserKey, recordExamAttempt, addNotification, showToast, goBackFromPreview, startExam
  } = useApp();

  if (!activeExamSession) return null;
  const { exam, mode, questions, isTestMode } = activeExamSession;
  const draftKey = `${currentUserKey}__${exam.id}`;
  const savedDraft = isTestMode ? null : state.drafts?.[draftKey];
  const resolvedExamChapId = exam.chapterId || (Array.isArray(exam.chapters) && exam.chapters.length === 1 ? exam.chapters[0] : (exam.category === 'exam' ? '__comp__' : ''));

  const [answers, setAnswers] = useState(() => savedDraft?.answers || {});
  const [idx, setIdx] = useState(() => savedDraft?.currentIdx || 0);
  const [secLeft, setSecLeft] = useState(() => savedDraft?.remainingSec || (exam.durationMin || 20) * 60);
  const [submittedResult, setSubmittedResult] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportNote, setReportNote] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [reviewIdx, setReviewIdx] = useState(0);

  useEffect(() => {
    if (submittedResult || mode === 'study') return;
    const t = setInterval(() => {
      setSecLeft((s) => {
        if (s <= 1) { clearInterval(t); handleSubmit(answers); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [submittedResult, mode]);

  useEffect(() => {
    try { sessionStorage.setItem('kh_in_active_exam', submittedResult ? '0' : '1'); } catch {}
    return () => { try { sessionStorage.setItem('kh_in_active_exam', '0'); } catch {} };
  }, [submittedResult]);

  useEffect(() => {
    if (submittedResult || !currentUserKey || isTestMode) return;
    updateState((prev) => ({
      ...prev,
      drafts: {
        ...(prev.drafts || {}),
        [draftKey]: {
          answers,
          currentIdx: idx,
          remainingSec: secLeft,
          shuffledQuestions: questions,
          updatedAt: new Date().toISOString()
        }
      }
    }), { localOnly: true });
  }, [answers, idx]);

  const handleSubmit = (finalAns = answers) => {
    let correct = 0;
    const wrongQIds = [];
    const wrongQuestions = [];
    const topicStats = {};
    questions.forEach((q, qi) => {
      const origQi = typeof q.origIdx === 'number' ? q.origIdx : qi;
      const topic = q.topic || 'عام';
      if (!topicStats[topic]) topicStats[topic] = { correct: 0, total: 0 };
      topicStats[topic].total += 1;
      if (finalAns[qi] === q.correct) {
        correct += 1;
        topicStats[topic].correct += 1;
      } else {
        wrongQIds.push(origQi);
        wrongQuestions.push({ qIdx: origQi, origIdx: origQi, examId: exam.id, subjectId: exam.subjectId || '', chapterId: resolvedExamChapId, q: q.q, passage: q.passage || '', options: q.options, correct: q.correct, explanation: q.explanation || '' });
      }
    });
    const total = questions.length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const att = {
      id: uid('att'), userKey: currentUserKey, username: currentUser?.username,
      fullName: currentUser?.fullName, studentId: currentUser?.studentId || '',
      examId: exam.id, examTitle: exam.title, subjectId: exam.subjectId, chapterId: resolvedExamChapId, termId: exam.termId,
      mode: mode || 'exam', isTestMode: Boolean(isTestMode),
      correct, total, pct, durationSec: Math.round((Date.now() - activeExamSession.startedAt) / 1000),
      wrongQIds, wrongQuestions, createdAt: new Date().toISOString()
    };
    if (!isTestMode) {
      recordExamAttempt(att);
    } else {
      showToast('🧪 وضع التجربة: تم عرض النتيجة بدون حفظها في السجل أو المراكز ✓', 'info');
    }
    setSubmittedResult({ att, topicStats, wrongQuestions, finalAnswers: { ...finalAns } });
  };

  const toggleBookmark = (q, qi) => {
    const origQi = typeof q?.origIdx === 'number' ? q.origIdx : qi;
    const myBms = state.bookmarks?.[currentUserKey] || [];
    const exists = myBms.some((b) => b.examId === exam.id && b.qIdx === origQi);
    updateState((prev) => {
      const cur = prev.bookmarks?.[currentUserKey] || [];
      const next = exists
        ? cur.filter((b) => !(b.examId === exam.id && b.qIdx === origQi))
        : [{ id: uid('bm'), examId: exam.id, examTitle: exam.title, subjectId: exam.subjectId || '', chapterId: resolvedExamChapId, qIdx: origQi, origIdx: origQi, q: q.q, passage: q.passage || '', options: q.options, correct: q.correct, explanation: q.explanation || '' }, ...cur];
      return { ...prev, bookmarks: { ...(prev.bookmarks || {}), [currentUserKey]: next } };
    });
    showToast(exists ? 'تمت إزالة السؤال من المحفوظات' : 'تم حفظ السؤال للمراجعة لاحقاً 🔖', 'info');
  };

  const copyMistakesReport = (wrongQuestions) => {
    const lines = wrongQuestions.map((wq, i) => `${i + 1}) ${wq.q}\n   ✅ الصحيح: ${(wq.options || [])[wq.correct] || ''}${wq.explanation ? `\n   💡 الشرح: ${wq.explanation}` : ''}`);
    navigator.clipboard?.writeText(`تقرير أخطائي — ${exam.title}\n\n${lines.join('\n\n')}`);
    showToast('تم نسخ تقرير الأخطاء بنجاح ✓', 'success');
  };

  const saveShareCardPng = (att, grade) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900; canvas.height = 500;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0b1519'; ctx.fillRect(0, 0, 900, 500);
    ctx.strokeStyle = '#4ead8a'; ctx.lineWidth = 6; ctx.strokeRect(20, 20, 860, 460);
    ctx.fillStyle = '#4ead8a'; ctx.font = 'bold 34px Cairo, Arial'; ctx.textAlign = 'center';
    ctx.fillText('KH EXAM — بطاقة نتيجة امتحان', 450, 90);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 28px Cairo, Arial';
    ctx.fillText(exam.title, 450, 155);
    ctx.fillStyle = '#eab308'; ctx.font = 'bold 88px Inter, Arial';
    ctx.fillText(`${att.pct}%`, 450, 275);
    ctx.fillStyle = '#4ead8a'; ctx.font = 'bold 32px Cairo, Arial';
    ctx.fillText(`التقدير: ${grade.label} (${att.correct} / ${att.total})`, 450, 345);
    ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 22px Cairo, Arial';
    ctx.fillText(currentUser?.fullName || '', 450, 420);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `kh_exam_result_${att.pct}pct.png`;
    a.click();
    showToast('تم حفظ بطاقة النتيجة كصورة للمشاركة 📸', 'success');
  };

  const submitReportModal = (e) => {
    e.preventDefault();
    if (!reportTarget || !reportNote.trim()) return;
    const { q, qi } = reportTarget;
    const origQi = typeof q?.origIdx === 'number' ? q.origIdx : qi;
    const rep = {
      id: uid('rep'), examId: exam.id, examTitle: exam.title, qIdx: origQi,
      qPreview: String(q.q || '').slice(0, 80), note: reportNote.trim(),
      byKey: currentUserKey, byName: currentUser?.fullName || currentUserKey,
      resolved: false, adminReply: '', createdAt: new Date().toISOString()
    };
    updateState((prev) => ({ ...prev, questionReports: [rep, ...(prev.questionReports || [])] }), { immediate: true });
    addNotification({ title: `🚩 بلاغ خطأ في سؤال — ${exam.title}`, message: `أبلغ ${rep.byName} عن السؤال الأصلي #${origQi + 1}: ${rep.note}`, examId: exam.id, targetUserKey: 'kh' });
    setReportTarget(null); setReportNote('');
    showToast('تم إرسال بلاغك للأدمن بنجاح ✓', 'success');
  };

  if (submittedResult && reviewOpen) {
    const myBms = state.bookmarks?.[currentUserKey] || [];
    const finalAnsMap = submittedResult.finalAnswers || {};
    const enriched = questions.map((item, qi) => {
      const oIdx = typeof item.origIdx === 'number' ? item.origIdx : qi;
      const chosenIdx = finalAnsMap[qi];
      const isCorrect = chosenIdx === item.correct;
      const isBm = myBms.some((b) => b.examId === exam.id && b.qIdx === oIdx);
      return { item, qi, oIdx, chosenIdx, isCorrect, isBm };
    });
    const counts = {
      all: enriched.length,
      wrong: enriched.filter((x) => !x.isCorrect).length,
      correct: enriched.filter((x) => x.isCorrect).length,
      bookmarked: enriched.filter((x) => x.isBm).length
    };
    const list = enriched.filter((x) => {
      if (reviewFilter === 'wrong') return !x.isCorrect;
      if (reviewFilter === 'correct') return x.isCorrect;
      if (reviewFilter === 'bookmarked') return x.isBm;
      return true;
    });
    const safeIdx = Math.min(reviewIdx, Math.max(0, list.length - 1));
    const cur = list[safeIdx] || null;
    return (
      <div className="max-w-3xl mx-auto space-y-5 animate-fade pb-6">
        {/* Full-Page Header */}
        <div className="glass-card rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border border-kh-accent/35">
          <div className="min-w-0">
            <div className="text-xs font-black text-kh-accent">📋 مراجعة ورقة الإجابة الكاملة</div>
            <h1 className="font-black text-sm sm:text-base truncate mt-0.5">{exam.title}</h1>
          </div>
          <button
            type="button"
            onClick={() => setReviewOpen(false)}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] hover:bg-kh-accent hover:text-[#0c171b] text-xs font-black transition shrink-0"
          >
            ← العودة لصفحة النتيجة
          </button>
        </div>

        {/* 4 Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            ['all', `الكل (${counts.all})`],
            ['wrong', `❌ الخاطئة (${counts.wrong})`],
            ['correct', `✅ الصحيحة (${counts.correct})`],
            ['bookmarked', `🔖 للمراجعة (${counts.bookmarked})`]
          ].map(([fk, lbl]) => (
            <button
              key={fk}
              type="button"
              onClick={() => { setReviewFilter(fk); setReviewIdx(0); }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${reviewFilter === fk ? 'bg-kh-accent text-[#0c171b] shadow-md' : 'glass-card text-slate-400'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {!cur ? (
          <div className="glass-card rounded-3xl p-10 text-center text-sm font-bold text-slate-400">
            لا توجد أسئلة في هذا التصنيف.
          </div>
        ) : (
          <>
            {/* Spacious Question Number Navigator */}
            <div className="glass-card rounded-2xl p-3 flex flex-wrap gap-2">
              {list.map((entry, pos) => {
                const active = pos === safeIdx;
                return (
                  <button
                    key={entry.qi}
                    type="button"
                    onClick={() => setReviewIdx(pos)}
                    className={`w-9 h-9 rounded-xl font-black font-latin text-xs transition flex items-center justify-center relative ${
                      active
                        ? 'bg-kh-accent text-[#0c171b] ring-2 ring-white scale-105'
                        : entry.isCorrect
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                    }`}
                  >
                    {entry.qi + 1}
                    {entry.isBm && <span className="absolute -top-1.5 -right-1 text-[10px]">🔖</span>}
                  </button>
                );
              })}
            </div>

            {/* Full-Width Exam-Style Question Card */}
            <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-[#243d46]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#213840]">
                <span className="text-xs font-black text-kh-accent">
                  سؤال #{cur.qi + 1} من {questions.length} {cur.item.topic ? `• ${cur.item.topic}` : ''}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {cur.isBm && <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-kh-gold text-[11px] font-black">🔖 محفوظ للمراجعة</span>}
                  <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${cur.isCorrect ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                    {cur.isCorrect ? '✅ إجابتك صحيحة' : cur.chosenIdx === undefined ? '⚠️ لم تُجب' : '❌ إجابتك خاطئة'}
                  </span>
                </div>
              </div>

              <h2 className="text-base sm:text-lg font-black leading-relaxed">{cur.item.q}</h2>

              {/* Full-Width 4 Choices (Badges on clean bottom row so Arabic text never squeezes!) */}
              <div className="space-y-2.5">
                {(cur.item.options || []).map((opt, oi) => {
                  const isStudentChoice = cur.chosenIdx === oi;
                  const isRightOpt = cur.item.correct === oi;
                  let cls = 'bg-slate-50 dark:bg-[#0d181c] border-slate-200 dark:border-[#213840] text-slate-500 dark:text-slate-300';
                  if (isRightOpt) cls = 'bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200';
                  else if (isStudentChoice && !isRightOpt) cls = 'bg-rose-500/15 border-rose-500 text-rose-900 dark:text-rose-200';
                  return (
                    <div key={oi} className={`w-full p-3.5 sm:p-4 rounded-2xl border-2 space-y-2 transition ${cls}`}>
                      <div className="text-xs sm:text-sm font-black leading-relaxed">{opt}</div>
                      {(isStudentChoice || isRightOpt) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {isStudentChoice && (
                            <span className="px-2.5 py-0.5 rounded-md bg-black/20 dark:bg-black/35 text-[10px] font-black">اختيارك</span>
                          )}
                          {isRightOpt && (
                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/25 text-emerald-400 text-[10px] font-black">✅ الإجابة الصحيحة</span>
                          )}
                          {isStudentChoice && !isRightOpt && (
                            <span className="px-2.5 py-0.5 rounded-md bg-rose-500/25 text-rose-400 text-[10px] font-black">❌ إجابة خاطئة</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {cur.item.explanation && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs sm:text-sm font-bold text-amber-200 leading-relaxed">
                  💡 الشرح: {cur.item.explanation}
                </div>
              )}
            </div>

            {/* Spacious Next / Previous Bar */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setReviewIdx((i) => Math.max(0, i - 1))}
                className="px-5 py-2.5 rounded-xl glass-card text-xs font-black disabled:opacity-40"
              >
                → السؤال السابق
              </button>
              <span className="text-xs font-black text-slate-400 font-latin">{safeIdx + 1} / {list.length}</span>
              <button
                type="button"
                disabled={safeIdx >= list.length - 1}
                onClick={() => setReviewIdx((i) => Math.min(list.length - 1, i + 1))}
                className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black disabled:opacity-40"
              >
                السؤال التالي ←
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (submittedResult) {
    const { att, topicStats, wrongQuestions } = submittedResult;
    const grade = getEgyptianGrade(att.pct);
    const topics = Object.entries(topicStats).sort((a, b) => a[1].correct / a[1].total - b[1].correct / b[1].total);
    return (
      <div className="space-y-6 animate-fade">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 glass-card rounded-3xl p-6 text-center sm:text-right space-y-3">
            <div className="text-4xl font-black font-latin text-kh-accent">{att.pct}%</div>
            <div className="text-xl font-black">التقدير: <span className="text-kh-gold">{grade.label} ★</span></div>
            {att.isTestMode && (
              <div className="inline-block px-3 py-1 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/40 text-xs font-black">
                🧪 وضع التجربة (Sandbox) — لم تُسجّل هذه المحاولة في سجلك أو في المراكز
              </div>
            )}
            <div className="text-xs font-bold text-slate-400">
              الإجابات الصحيحة: {att.correct} من {att.total} • {att.mode === 'study' ? '📖 وضع المذاكرة (تدريب فوري — لا يُحتسب في الترتيب)' : '⚖️ وضع المحاكاة — يُحتسب في الترتيب المحاولة الأولى فقط'}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button type="button" onClick={() => { setReviewFilter('all'); setReviewIdx(0); setReviewOpen(true); }} className="px-3.5 py-2 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/35 text-xs font-black inline-flex items-center gap-1">
                <span>📋 مراجعة الامتحان كاملاً ({questions.length})</span>
              </button>
              {wrongQuestions.length > 0 && (
                <>
                  <button type="button" onClick={() => startExam({ ...exam, title: `إعادة أخطاء: ${exam.title}` }, 'study', wrongQuestions)} className="px-3.5 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /><span>إعادة حل الأخطاء ({wrongQuestions.length})</span></button>
                  <button type="button" onClick={() => copyMistakesReport(wrongQuestions)} className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5" /><span>نسخ الأخطاء</span></button>
                </>
              )}
              <button type="button" onClick={() => saveShareCardPng(att, grade)} className="px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 text-xs font-black inline-flex items-center gap-1"><Camera className="w-3.5 h-3.5" /><span>حفظ بطاقة النتيجة</span></button>
              <button type="button" onClick={() => goBackFromPreview(exam.subjectId)} className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black">العودة للمادة</button>
            </div>
          </div>

          <div className="lg:col-span-6 glass-card rounded-3xl p-6 space-y-3">
            <h2 className="font-black text-base">📊 تحليل نقاط الضعف الذكي</h2>
            <div className="space-y-2.5">
              {topics.map(([topic, st]) => {
                const p = Math.round((st.correct / st.total) * 100);
                return (
                  <div key={topic} className="space-y-1">
                    <div className="flex justify-between text-xs font-extrabold"><span>{topic}</span><span className={p >= 85 ? 'text-kh-accent' : p >= 65 ? 'text-kh-gold' : 'text-rose-400'}>{p}%</span></div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-[#0d181c] overflow-hidden"><div className={`h-full rounded-full ${p >= 85 ? 'bg-kh-accent' : p >= 65 ? 'bg-kh-gold' : 'bg-rose-500'}`} style={{ width: `${p}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

      </div>
    );
  }

  const q = questions[idx];
  const origQi = typeof q?.origIdx === 'number' ? q.origIdx : idx;
  const mins = Math.floor(secLeft / 60);
  const secs = String(secLeft % 60).padStart(2, '0');
  const chosen = answers[idx];
  const isBookmarked = (state.bookmarks?.[currentUserKey] || []).some((b) => b.examId === exam.id && b.qIdx === origQi);

  return (
    <div className="space-y-5 animate-fade max-w-3xl mx-auto">
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => goBackFromPreview(exam.subjectId)} className="p-2 rounded-xl bg-slate-100 dark:bg-[#192d35]"><ArrowRight className="w-4 h-4" /></button>
          <div><div className="font-black text-sm">{exam.title}</div><div className="text-[11px] font-bold text-slate-400 flex flex-wrap items-center gap-1.5"><span>سؤال {idx + 1} من {questions.length}</span><span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-black">{mode === 'study' ? '📖 وضع المذاكرة (تصحيح فوري)' : '⏱️ وضع المحاكاة (التصحيح بعد التسليم)'}</span><span className="px-1.5 py-0.5 rounded bg-kh-accent/15 text-kh-accent text-[10px] font-black">🔀 خلط ذكي</span></div></div>
        </div>
        <div className="flex items-center gap-2">
          {mode !== 'study' && <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold font-black font-latin text-xs inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{mins}:{secs}</span>}
          <button type="button" onClick={() => handleSubmit()} className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black">تسليم الامتحان</button>
        </div>
      </div>

      <div className="relative glass-card rounded-3xl p-6 space-y-5 overflow-hidden">
        <Watermark />
        <div className="relative z-10 space-y-4">
          {isTestMode && (
            <div className="px-3 py-1.5 rounded-xl bg-violet-500/15 border border-violet-500/35 text-violet-300 text-[11px] font-black">
              🧪 وضع التجربة مفعّل — الدرجة لن تُحفظ في سجلك أو المراكز
            </div>
          )}
          {q?.passage && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-1.5">
              <div className="text-[11px] font-black text-kh-gold">📋 بيانات التمرين / الحالة العملية المشتركة:</div>
              <div className="text-xs sm:text-sm font-bold text-slate-200 leading-relaxed whitespace-pre-wrap">{q.passage}</div>
            </div>
          )}
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base sm:text-lg font-black leading-relaxed">{q?.q}</h2>
            <div className="flex items-center gap-1.5 shrink-0">
              <button type="button" onClick={() => toggleBookmark(q, idx)} className={`p-2 rounded-xl ${isBookmarked ? 'bg-kh-gold text-[#0c171b]' : 'bg-amber-500/10 text-kh-gold'}`} title="حفظ السؤال في المحفوظات"><Bookmark className="w-4 h-4" /></button>
              <button type="button" onClick={() => { setReportTarget({ q, qi: idx }); setReportNote(''); }} className="p-2 rounded-xl bg-rose-500/10 text-rose-400" title="الإبلاغ عن خطأ في السؤال"><Flag className="w-4 h-4" /></button>
            </div>
          </div>

          <div className="space-y-2.5">
            {(q?.options || []).map((opt, oi) => {
              const isSel = chosen === oi;
              const showRight = mode === 'study' && chosen !== undefined;
              let cls = 'bg-slate-50 dark:bg-[#0d181c] border-slate-200 dark:border-[#213840] hover:border-kh-accent';
              if (showRight && oi === q.correct) cls = 'bg-emerald-500/20 border-emerald-500 text-emerald-300';
              else if (showRight && isSel && oi !== q.correct) cls = 'bg-rose-500/20 border-rose-500 text-rose-300';
              else if (isSel) cls = 'bg-sky-500/20 border-sky-400 text-sky-300';
              return (
                <button key={oi} type="button" onClick={() => setAnswers((prev) => ({ ...prev, [idx]: oi }))} className={`w-full text-right p-3.5 rounded-2xl border-2 text-xs sm:text-sm font-extrabold transition flex items-center justify-between gap-2 ${cls}`}>
                  <span>{opt}</span>
                  {showRight && oi === q.correct && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}{!showRight && isSel && <span className="px-2 py-0.5 rounded-md bg-sky-500/25 text-sky-300 text-[10px] font-black shrink-0">تم الاختيار</span>}
                </button>
              );
            })}
          </div>
          {mode === 'study' && chosen !== undefined && q?.explanation && <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-300">💡 الشرح: {q.explanation}</div>}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <button type="button" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} className="px-4 py-2.5 rounded-xl glass-card text-xs font-black disabled:opacity-40">→ السابق</button>
        {idx < questions.length - 1 ? <button type="button" onClick={() => setIdx((i) => i + 1)} className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">التالي ←</button> : <button type="button" onClick={() => handleSubmit()} className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-xs font-black">إنهاء وتسليم الامتحان ✓</button>}
      </div>

      <Modal open={Boolean(reportTarget)} onClose={() => setReportTarget(null)} title="🚩 الإبلاغ عن خطأ في السؤال">
        <form onSubmit={submitReportModal} className="space-y-3">
          <textarea value={reportNote} onChange={(e) => setReportNote(e.target.value)} required rows={3} placeholder="اكتب ملاحظتك أو التصحيح المقترح هنا..." className="w-full p-3 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-500 text-white text-xs font-black">إرسال البلاغ للإدارة KH ✓</button>
        </form>
      </Modal>
    </div>
  );
}
