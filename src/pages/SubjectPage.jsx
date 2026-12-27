import React, { useState, useEffect } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Trophy, Play, Shuffle, Layers, Award, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Modal from '../components/common/Modal';
import { getAttemptTime, getEgyptianGrade } from '../utils/grading';
import { maskFirstNameOnly } from '../utils/formatters';
import { sortByAcademicOrder } from '../utils/smartDetect';

export default function SubjectPage() {
  const {
    state, activeSubjectId, setView, openLesson, startExam,
    isLessonCompleted, isExamVisibleToStudent, currentUserKey, currentUser, isAdmin, showToast
  } = useApp();

  const [tab, setTab] = useState('study');
  const [chapterFilter, setChapterFilter] = useState('');
  const [testModeOn, setTestModeOn] = useState(false);
  const [top10Exam, setTop10Exam] = useState(null);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [fcIdx, setFcIdx] = useState(0);
  const [fcFlipped, setFcFlipped] = useState(false);
  // Pre-warm PDF.js engine quietly in background so PDFs open noticeably faster
  useEffect(() => { import('pdfjs-dist').catch(() => {}); }, []);

  const sub = state.subjects.find((s) => s.id === activeSubjectId);
  const firstChapId = sub?.chapters?.[0]?.id || '';
  useEffect(() => {
    if (firstChapId) setChapterFilter(firstChapId);
  }, [activeSubjectId, firstChapId]);

  if (!sub) return null;

  const chapters = sub.chapters || [];
  const activeChapFilter = (chapterFilter && chapters.some((c) => c.id === chapterFilter)) ? chapterFilter : (chapters[0]?.id || '');
  const lowerCurKey = String(currentUserKey || '').toLowerCase();
  const canUseTestMode = Boolean(
    isAdmin
    || (state.config?.khPersonalStudyUserKey && String(state.config.khPersonalStudyUserKey).toLowerCase() === lowerCurKey)
    || (Array.isArray(state.config?.qaSandboxUsers) && state.config.qaSandboxUsers.map((k) => String(k).toLowerCase()).includes(lowerCurKey))
  );
  const allLessons = (state.lessons || []).filter((l) => l.subjectId === sub.id && l.published);
  const visibleExams = (state.exams || []).filter((e) => e.subjectId === sub.id && isExamVisibleToStudent(e));
  const chapterExams = visibleExams.filter((e) => e.category === 'chapter');
  const generalExams = visibleExams.filter((e) => e.category === 'exam');

  const canceledChapterIds = new Set(chapters.filter((c) => c.canceled).map((c) => c.id));
  const selectedChapterObj = chapters.find((c) => c.id === activeChapFilter) || null;
  const isSelectedChapterCanceled = Boolean(selectedChapterObj?.canceled);
  const activeLessons = allLessons.filter((l) => !canceledChapterIds.has(l.chapterId));
  const activeChapterExams = chapterExams.filter((e) => !(e.chapters || []).some((cid) => canceledChapterIds.has(cid)));
  const filteredLessons = isSelectedChapterCanceled ? [] : sortByAcademicOrder(
    activeChapFilter ? activeLessons.filter((l) => l.chapterId === activeChapFilter) : activeLessons,
    chapters
  );
  const filteredExams = isSelectedChapterCanceled ? [] : sortByAcademicOrder(
    tab === 'exams'
      ? generalExams
      : (activeChapFilter ? activeChapterExams.filter((e) => (e.chapters || []).includes(activeChapFilter)) : activeChapterExams),
    chapters
  );
  const isNewItem = (dt) => Boolean(dt && (Date.now() - new Date(dt).getTime() < 48 * 60 * 60 * 1000));
  const myAttempts = (state.attempts || []).filter((a) => a.userKey === currentUserKey && a.subjectId === sub.id);

  // Study Gate Check
  const getBlockingLesson = (examId) => {
    if (isAdmin) return null;
    return allLessons.find((l) => l.requireGate && (l.linkedExamIds || []).includes(examId) && !isLessonCompleted(l.id)) || null;
  };

  // Subject Mastery & Certificate (85%+ average across all visible exams)
  const bestByEx = {};
  myAttempts.forEach((a) => { if (!bestByEx[a.examId] || a.pct > bestByEx[a.examId]) bestByEx[a.examId] = a.pct; });
  const masteryPct = visibleExams.length ? Math.round(visibleExams.reduce((acc, e) => acc + (bestByEx[e.id] || 0), 0) / visibleExams.length) : 0;
  const eligibleCert = visibleExams.length > 0 && visibleExams.every((e) => bestByEx[e.id] !== undefined) && masteryPct >= 85;

  // All questions pool for Flashcards & Random Mix Exam
  const allSubQuestions = visibleExams.flatMap((ex) => (ex.questions || []).map((q) => ({ ...q, examTitle: ex.title })));

  const handleStartRandomMix = () => {
    if (!allSubQuestions.length) return showToast('لا توجد أسئلة متاحة بعد', 'warning');
    const mix = [...allSubQuestions].sort(() => Math.random() - 0.5).slice(0, 20);
    startExam({ id: `mix_${sub.id}`, subjectId: sub.id, termId: sub.termId, title: `🎲 امتحان عشوائي شامل — ${sub.name}`, durationMin: 20, questions: mix }, 'exam', mix);
  };

  const downloadCertificate = () => {
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>شهادة إتمام — ${sub.name}</title><style>body{font-family:Cairo,Tahoma,sans-serif;background:#0b1519;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}.cert{border:4px double #eab308;border-radius:24px;padding:44px;max-width:720px;width:100%;text-align:center;background:#112128}h1{color:#4ead8a;margin:0 0 12px}h2{color:#eab308;margin:12px 0}@media print{.no-print{display:none}}</style></head><body><div class="cert"><div style="font-size:48px">🎓</div><h1>شهادة تفوق وإتمام مادة — KH EXAM</h1><p>تشهد المنصة بأن الطالب:</p><h2>${currentUser?.fullName || ''}</h2><p>قد أتم جميع امتحانات مادة <strong>${sub.name}</strong> بتقدير <strong>امتياز (${masteryPct}%)</strong></p><button class="no-print" onclick="window.print()" style="margin-top:20px;padding:10px 24px;border-radius:12px;border:none;background:#4ead8a;color:#0b1519;font-weight:900;cursor:pointer">🖨️ طباعة / حفظ PDF</button></div></body></html>`);
    w.document.close();
  };

  const getTop10ForExam = (examId) => {
    const sandboxSet = new Set((state.config?.qaSandboxUsers || []).map((k) => String(k).toLowerCase()));
    const firstByUser = {};
    (state.attempts || []).filter((a) => a.examId === examId && a.mode !== 'study' && !a.isTestMode).forEach((a) => {
      if (sandboxSet.has(String(a.userKey || '').toLowerCase())) return;
      const u = state.users[a.userKey];
      if (!u || u.role === 'super_admin' || u.role === 'sub_admin') return;
      if (!firstByUser[a.userKey] || getAttemptTime(a) <= getAttemptTime(firstByUser[a.userKey])) firstByUser[a.userKey] = a;
    });
    return Object.values(firstByUser).sort((a, b) => b.pct - a.pct || (a.durationSec || 9999) - (b.durationSec || 9999)).slice(0, 10);
  };

  return (
    <div className="space-y-5 animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setView('home')} className="p-2.5 rounded-xl glass-card hover:border-kh-accent"><ArrowRight className="w-5 h-5" /></button>
          <div>
            <h1 className="text-xl sm:text-2xl font-black">{sub.name}</h1>
            <div className="text-xs font-bold text-slate-400">{chapters.length} فصول • {allLessons.length} شروحات • {visibleExams.length} امتحانات</div>
          </div>
        </div>
        {eligibleCert && (
          <button type="button" onClick={downloadCertificate} className="px-4 py-2.5 rounded-2xl bg-gradient-to-l from-amber-500 to-kh-gold text-[#0c171b] text-xs font-black inline-flex items-center gap-1.5 shadow-lg">
            <Award className="w-4 h-4" /><span>تحميل شهادة إتمام المادة ({masteryPct}%)</span>
          </button>
        )}
      </div>

      {/* Mastery Bar + Flashcards + Random Mix */}
      {visibleExams.length > 0 && (
        <div className="glass-card rounded-2xl p-4 space-y-3 border border-kh-accent/25">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-black">📈 نسبة إتقانك في المادة: <span className="text-kh-accent font-latin">{masteryPct}%</span></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleStartRandomMix} className="px-3.5 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1"><Shuffle className="w-3.5 h-3.5" /><span>امتحان عشوائي شامل</span></button>
              <button type="button" onClick={() => { setFcIdx(0); setFcFlipped(false); setFlashcardsOpen(true); }} className="px-3.5 py-2 rounded-xl bg-kh-gold/20 border border-kh-gold/45 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Layers className="w-3.5 h-3.5" /><span>بطاقات المراجعة ({allSubQuestions.length})</span></button>
            </div>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-[#0d181c] overflow-hidden"><div className="h-full rounded-full bg-kh-accent transition-all" style={{ width: `${masteryPct}%` }} /></div>
        </div>
      )}

      {/* V6.0 Test/Sandbox Mode Toggle for KH Personal & QA Accounts */}
      {canUseTestMode && (
        <div className="glass-card rounded-2xl p-3 border border-violet-500/35 bg-violet-500/5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-black text-violet-300">🧪 وضع التجربة (Sandbox): جرّب الامتحان كطالب بدون حفظ المحاولة أو التأثير على درجتك الأولى أو المراكز</span>
          <button
            type="button"
            onClick={() => setTestModeOn((v) => !v)}
            className={`px-3.5 py-1.5 rounded-xl font-black transition ${testModeOn ? 'bg-violet-500 text-white' : 'bg-slate-200 dark:bg-[#192d35] text-slate-300'}`}
          >
            {testModeOn ? '🧪 وضع التجربة: مفعّل ✓' : 'تفعيل وضع التجربة'}
          </button>
        </div>
      )}

      {/* 3 Primary Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl glass-card max-w-xl">
        <button type="button" onClick={() => setTab('study')} className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${tab === 'study' ? 'bg-emerald-400 text-[#0c171b]' : 'text-slate-400'}`}>📚 الشرح ({allLessons.length})</button>
        <button type="button" onClick={() => setTab('chapters')} className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${tab === 'chapters' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}>📝 امتحانات الفصول ({chapterExams.length})</button>
        <button type="button" onClick={() => setTab('exams')} className={`py-2.5 px-2 rounded-xl text-xs font-black transition ${tab === 'exams' ? 'bg-kh-gold text-[#0c171b]' : 'text-slate-400'}`}>🏆 الشاملة ({generalExams.length})</button>
      </div>

      {/* V6.0 Chapter-First Selector (No cluttered "الكل" dump) */}
      {(tab === 'study' || tab === 'chapters') && chapters.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-black text-kh-accent">
            📌 {tab === 'study' ? 'اختر الفصل الذي تريد مذاكرة شرحه:' : 'اختر الفصل الذي تريد الحل عليه:'}
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scroll">
            {chapters.map((ch) => {
              const cnt = tab === 'study' ? allLessons.filter((l) => l.chapterId === ch.id).length : chapterExams.filter((e) => (e.chapters || []).includes(ch.id)).length;
              return (
                <button key={ch.id} type="button" onClick={() => setChapterFilter(ch.id)} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 ${activeChapFilter === ch.id ? (ch.canceled ? 'bg-rose-500 text-white' : 'bg-kh-accent text-[#0c171b]') : 'glass-card text-slate-400'}`}>
                  <span>{ch.name} ({cnt})</span>
                  {ch.canceled && <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">ملغي</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'study' ? (
        isSelectedChapterCanceled ? <div className="glass-card rounded-3xl p-10 text-center space-y-2 border border-rose-500/40"><div className="text-3xl">🚫</div><div className="text-base font-black text-rose-400">هذا الفصل ملغي من المنهج هذا الترم</div><div className="text-xs font-bold text-slate-400">تم إخفاء محتوى «{selectedChapterObj?.name}» تلقائياً لأنه ملغي بقرار الإدارة.</div></div> : !filteredLessons.length ? <div className="glass-card rounded-3xl p-10 text-center text-sm font-bold text-slate-400">لا توجد شروحات منشورة في هذا الفصل حالياً.</div> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredLessons.map((l) => {
              const done = isLessonCompleted(l.id);
              const chObj = chapters.find((c) => c.id === l.chapterId);
              const linkedExams = (l.linkedExamIds || []).map((id) => state.exams.find((e) => e.id === id && (isExamVisibleToStudent(e) || (!e.isPrivateMaster && done)))).filter(Boolean);
              return (
                <div key={l.id} className={`glass-card rounded-2xl p-5 flex flex-col justify-between gap-3 border ${done ? 'border-emerald-500/45' : 'border-emerald-400/20'}`}>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black ${done ? 'bg-emerald-500/15 text-emerald-400' : 'bg-kh-accent/15 text-kh-accent'}`}>{done ? '✅ أتممت المذاكرة' : '📖 شرح الفصل'}{chObj ? ` • ${chObj.name}` : ''}</span>
                      {l.pdfUrl && <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0d181c] text-kh-gold text-[10px] font-black">📄 PDF مدمج</span>}
                    </div>
                    <h3 className="font-black text-sm sm:text-base flex items-center gap-1.5 flex-wrap"><span>{l.title}</span>{!done && isNewItem(l.updatedAt || l.createdAt) && <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black animate-pulse">جديد NEW</span>}</h3>
                  </div>
                  <div className="space-y-2">
                    <button type="button" onClick={() => openLesson(l.id)} className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-1.5"><BookOpen className="w-4 h-4" /><span>{done ? 'مراجعة الشرح مرة أخرى' : 'افتح الشرح داخل المنصة'}</span></button>
                    {done && linkedExams.length > 0 && (
                      <div className="p-3 rounded-xl bg-kh-accent/10 border border-kh-accent/35 space-y-1.5">
                        <div className="text-[11px] font-extrabold text-kh-accent flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /><span>الامتحانات المفتوحة بعد الشرح:</span></div>
                        {linkedExams.map((ex) => (
                          <div key={ex.id} className="flex items-center gap-1.5">
                            <button type="button" onClick={() => startExam(ex, 'study')} className="flex-1 py-2 px-2.5 rounded-lg bg-kh-accent text-[#0c171b] text-xs font-black">📖 مذاكرة: {ex.title}</button>
                            <button type="button" onClick={() => startExam(ex, 'exam')} className="py-2 px-3 rounded-lg bg-amber-500/20 text-kh-gold border border-amber-500/35 text-xs font-black shrink-0">⏱️ محاكاة</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {tab === 'exams' && (
            <div className="glass-card rounded-2xl p-3.5 border border-kh-gold/35 bg-amber-500/10 flex items-center gap-2 text-xs font-extrabold text-kh-gold"><Trophy className="w-4 h-4 shrink-0" /><span>الاختبارات الشاملة (ميدتيرم / فاينل / شاملة على المنهج بالكامل).</span></div>
          )}
          {isSelectedChapterCanceled ? (
            <div className="glass-card rounded-3xl p-10 text-center space-y-2 border border-rose-500/40"><div className="text-3xl">🚫</div><div className="text-base font-black text-rose-400">هذا الفصل ملغي من المنهج هذا الترم</div><div className="text-xs font-bold text-slate-400">تم إخفاء امتحانات «{selectedChapterObj?.name}» تلقائياً لأنه ملغي بقرار الإدارة.</div></div>
          ) : !filteredExams.length ? (
            <div className="glass-card rounded-3xl p-10 text-center text-sm font-bold text-slate-400">لا توجد امتحانات منشورة في هذا التصنيف حالياً.</div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredExams.map((ex) => {
              const blocker = getBlockingLesson(ex.id);
              // V6.0: Match Leaderboard rule — show first Simulation ('exam') attempt score
              const exAtt = myAttempts.filter((a) => a.examId === ex.id && a.mode !== 'study' && !a.isTestMode);
              const firstPct = exAtt.length ? exAtt[exAtt.length - 1].pct : null;
              return (
                <div key={ex.id} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0d181c] text-[11px] font-black font-latin">{ex.code}</span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-kh-accent/15 text-kh-accent text-[11px] font-black">{(ex.questions || []).length} سؤال • {ex.durationMin} دقيقة</span>
                    </div>
                    <h3 className="font-black text-base flex items-center gap-1.5 flex-wrap"><span>{ex.title}</span>{firstPct === null && isNewItem(ex.createdAt) && <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black animate-pulse">جديد NEW</span>}</h3>
                    {firstPct !== null && <div className="text-xs font-extrabold text-kh-gold">⚖️ درجة محاولتك الأولى: {firstPct}%</div>}
                    {blocker && <div className="text-[11px] font-extrabold text-rose-400 flex items-center gap-1"><Lock className="w-3.5 h-3.5" /><span>مغلق ببوابة الدراسة: أتمم شرح «{blocker.title}» أولاً</span></div>}
                  </div>
                  <div className="flex items-center gap-2">
                    {blocker ? (
                      <button type="button" onClick={() => openLesson(blocker.id)} className="flex-1 py-2.5 rounded-xl bg-amber-500/20 text-kh-gold text-xs font-black">📖 افتح الشرح المطلوب أولاً</button>
                    ) : (
                      <>
                        <button type="button" onClick={() => startExam(ex, 'study', null, true, null, testModeOn)} className="flex-1 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center justify-center gap-1"><Play className="w-3.5 h-3.5" /><span>{testModeOn ? '🧪 مذاكرة تجريبية' : 'مذاكرة'}</span></button>
                        <button type="button" onClick={() => startExam(ex, 'exam', null, true, null, testModeOn)} className="flex-1 py-2.5 rounded-xl bg-amber-500/15 text-kh-gold border border-amber-500/35 text-xs font-black">{testModeOn ? '🧪 محاكاة تجريبية' : 'محاكاة'}</button>
                      </>
                    )}
                    <button type="button" onClick={() => setTop10Exam(ex)} className="py-2.5 px-3 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Trophy className="w-3.5 h-3.5" /><span>Top 10</span></button>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* Per-Exam Top 10 Modal */}
      <Modal open={Boolean(top10Exam)} onClose={() => setTop10Exam(null)} title={`🏆 أوائل الامتحان (Top 10) — ${top10Exam?.title || ''}`}>
        {top10Exam && (() => {
          const rows = getTop10ForExam(top10Exam.id);
          return !rows.length ? <div className="text-center py-6 text-xs font-bold text-slate-400">لا توجد محاولات مسجلة لهذا الامتحان بعد.</div> : (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-amber-300">⚖️ المحاولة الأولى فقط لكل طالب • إظهار الاسم الأول فقط للخصوصية.</div>
              {rows.map((r, i) => {
                const g = getEgyptianGrade(r.pct);
                return (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] flex items-center justify-between text-xs font-bold">
                    <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} {r.userKey === currentUserKey ? r.fullName : maskFirstNameOnly(r.fullName)}</span>
                    <span className="flex items-center gap-2"><span className={`px-2 py-0.5 rounded-md text-[10px] ${g.cls}`}>{g.label}</span><strong className="font-latin text-kh-accent">{r.pct}%</strong></span>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </Modal>

      {/* Interactive Flashcards Modal */}
      <Modal open={flashcardsOpen} onClose={() => setFlashcardsOpen(false)} title={`🃏 بطاقات المراجعة السريعة — ${sub.name}`}>
        {!allSubQuestions.length ? <div className="text-center py-6 text-xs font-bold text-slate-400">لا توجد أسئلة للمراجعة بعد.</div> : (() => {
          const card = allSubQuestions[fcIdx % allSubQuestions.length];
          return (
            <div className="space-y-4 text-center">
              <div className="text-[11px] font-bold text-slate-400">بطاقة {(fcIdx % allSubQuestions.length) + 1} من {allSubQuestions.length} • {card.topic || 'عام'}</div>
              <div onClick={() => setFcFlipped(!fcFlipped)} className="cursor-pointer p-6 rounded-3xl bg-slate-100 dark:bg-[#0d181c] border-2 border-kh-accent/40 min-h-[170px] flex flex-col items-center justify-center gap-3">
                {!fcFlipped ? (
                  <><div className="font-black text-sm sm:text-base leading-relaxed">{card.q}</div><div className="text-[11px] font-black text-kh-accent">اضغط على البطاقة لإظهار الإجابة 👆</div></>
                ) : (
                  <><div className="text-xs font-bold text-slate-400">الإجابة الصحيحة:</div><div className="font-black text-base text-emerald-400">{(card.options || [])[card.correct]}</div>{card.explanation && <div className="text-xs font-bold text-amber-300 mt-1">💡 {card.explanation}</div>}</>
                )}
              </div>
              <div className="flex justify-between">
                <button type="button" onClick={() => { setFcFlipped(false); setFcIdx((i) => (i - 1 + allSubQuestions.length) % allSubQuestions.length); }} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black">→ السابقة</button>
                <button type="button" onClick={() => { setFcFlipped(false); setFcIdx((i) => (i + 1) % allSubQuestions.length); }} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">التالية ←</button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
