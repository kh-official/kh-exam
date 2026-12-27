import React, { useState, useMemo } from 'react';
import { Trophy, Flame } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeFirstAttemptLeaderboard } from '../utils/grading';
import { maskFirstNameOnly } from '../utils/formatters';

function getRankBadge(avgPct, examsCount) {
  if (avgPct >= 90 && examsCount >= 2) return { title: '👑 أسطورة الدفعة', cls: 'bg-amber-500/20 text-kh-gold border border-amber-400/40' };
  if (avgPct >= 85) return { title: '🌟 متفوق امتياز', cls: 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/40' };
  if (avgPct >= 75) return { title: '🔥 متميز جداً', cls: 'bg-sky-500/20 text-sky-300 border border-sky-400/40' };
  return { title: '📚 مجتهد', cls: 'bg-slate-200 dark:bg-[#192d35] text-slate-300' };
}

export default function LeaderboardPage() {
  const { state, activeTerm, activeTermSubjects, activeTermSubjectIds, currentUserKey, isAdmin, startExam, isExamVisibleToStudent } = useApp();
  const [subFilter, setSubFilter] = useState('all');
  const [showSimExams, setShowSimExams] = useState(false);
  const [simSubId, setSimSubId] = useState(null);
  const [simChapId, setSimChapId] = useState(null); // chapterId | '__comp__'

  const rows = useMemo(() => {
    return computeFirstAttemptLeaderboard({
      attempts: state.attempts,
      users: state.users,
      exams: state.exams,
      qaSandboxUsers: state.config?.qaSandboxUsers || [],
      activeTermSubjectIds,
      subjectId: subFilter
    });
  }, [state.attempts, state.users, state.exams, state.config?.qaSandboxUsers, activeTermSubjectIds, subFilter]);

  const selSub = activeTermSubjects.find((s) => s.id === subFilter);
  const top1 = rows[0] || null;
  const top2 = rows[1] || null;
  const top3 = rows[2] || null;
  const restTop10 = rows.slice(3, 10);
  const myEntry = rows.find((r) => r.userKey === currentUserKey);
  const aheadEntry = myEntry && myEntry.rank > 1 ? rows[myEntry.rank - 2] : null;
  const ptsToAhead = aheadEntry ? Math.max(1, aheadEntry.points - myEntry.points + 1) : 0;

  const displayFor = (item) => (item.userKey === currentUserKey ? item.fullName : maskFirstNameOnly(item.fullName));

  const renderPodiumCard = (item, place) => {
    if (!item) return null;
    const badge = getRankBadge(item.avgPct, item.examsCount);
    const isMe = item.userKey === currentUserKey;
    const cfg = place === 1
      ? { medal: '🥇', lbl: 'المركز الأول', cls: 'order-1 sm:order-2 border-amber-400/70 bg-gradient-to-b from-amber-500/20 to-[#0f1d23]/90 sm:-mt-5 sm:scale-105 shadow-xl shadow-amber-500/15 py-6', ptsCls: 'text-3xl text-kh-gold' }
      : place === 2
      ? { medal: '🥈', lbl: 'المركز الثاني', cls: 'order-2 sm:order-1 border-slate-300/50 bg-gradient-to-b from-slate-300/15 to-[#0f1d23]/80 py-5', ptsCls: 'text-2xl text-kh-accent' }
      : { medal: '🥉', lbl: 'المركز الثالث', cls: 'order-3 border-orange-400/50 bg-gradient-to-b from-orange-500/15 to-[#0f1d23]/80 py-5', ptsCls: 'text-2xl text-orange-300' };

    return (
      <div key={item.userKey} className={`glass-card rounded-3xl px-4 border-2 ${cfg.cls} text-center space-y-1.5`}>
        <div className={place === 1 ? 'text-5xl' : 'text-4xl'}>{cfg.medal}</div>
        <div className={`text-xs font-black ${place === 1 ? 'text-kh-gold' : 'text-slate-300'}`}>{cfg.lbl}</div>
        <div className="font-black text-sm sm:text-base truncate flex items-center justify-center gap-1.5">
          <span className="truncate">{displayFor(item)}</span>
          {isMe && <span className="text-[10px] px-1.5 py-0.5 rounded bg-kh-accent text-[#0c171b]">أنت</span>}
        </div>
        {isMe && item.studentId && (
          <div className="text-[10px] font-latin text-slate-400">{item.studentId}</div>
        )}
        <div className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black ${badge.cls}`}>{badge.title}</div>
        <div className={`font-black font-latin ${cfg.ptsCls} pt-1`}>
          {item.points} <span className="text-xs font-bold text-slate-300">نقطة</span>
        </div>
        <div className="text-[11px] font-bold text-slate-400">{item.examsCount} امتحانات • متوسط {item.avgPct}%</div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade">
      <div className="glass-card glass-glow rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
              <Trophy className="w-6 h-6 text-kh-gold" />
              <span>لوحة المراكز والنقاط (Top 10)</span>
            </h1>
            <p className="text-xs text-slate-400 font-bold mt-1">
              {selSub ? `أفضل 10 طلاب في مادة: ${selSub.name}` : 'اختر المادة لعرض أوائل كل مادة أو تصفح الترتيب العام للدفعة'}
            </p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-extrabold">
            المتنافسون: <strong className="text-kh-accent font-latin">{rows.length}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-bold">
          <span>⚖️</span>
          <span>قانون العدالة في الترتيب: يتم احتساب <strong>المحاولة الأولى فقط</strong> لكل امتحان في النقاط والمراكز (ويمكنك إعادة الامتحان للتدريب دون التأثير على ترتيبك).</span>
        </div>

        {/* V5.3 Simulation-Only Ranking Notice + Quick CTA */}
      <div className="glass-card rounded-2xl p-4 border border-amber-500/35 bg-amber-500/5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-amber-200">
            ⚖️ <span className="text-kh-gold font-black">قاعدة العدالة في الترتيب:</span> يُحتسب الترتيب والنقاط من <strong>أول محاولة في وضع المحاكاة فقط</strong> (التصحيح بعد التسليم) — وضع المذاكرة (التصحيح الفوري) للتدريب فقط ولا يؤثر على الترتيب.
          </div>
          <button
            type="button"
            onClick={() => { setShowSimExams((v) => !v); setSimSubId(null); setSimChapId(null); }}
            className="px-3.5 py-2 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black shrink-0"
          >
            {showSimExams ? 'إخفاء الامتحانات ▲' : '🚀 حل امتحان بنظام المحاكاة'}
          </button>
        </div>
        {showSimExams && (() => {
          const availExams = (state.exams || []).filter((ex) => ex.termId === activeTerm?.id && !ex.isPrivateMaster && isExamVisibleToStudent(ex));
          const lessonChapByExam = {};
          (state.lessons || []).forEach((l) => {
            (l.linkedExamIds || []).forEach((eid) => { if (l.chapterId && !lessonChapByExam[eid]) lessonChapByExam[eid] = l.chapterId; });
          });
          const getExamChapters = (ex) => {
            if (Array.isArray(ex.chapters) && ex.chapters.length) return ex.chapters;
            if (ex.chapterId) return [ex.chapterId];
            if (lessonChapByExam[ex.id]) return [lessonChapByExam[ex.id]];
            return [];
          };
          const isCompExam = (ex) => ex.category === 'exam' || getExamChapters(ex).length === 0 || getExamChapters(ex).length > 1;

          // Step 1: Subjects list
          if (!simSubId) {
            const subsWithExams = activeTermSubjects.filter((s) => availExams.some((e) => e.subjectId === s.id));
            return !subsWithExams.length ? (
              <div className="text-xs font-bold text-slate-400 py-1">لا توجد امتحانات متاحة حالياً في هذا الترم.</div>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="text-[11px] font-black text-slate-400">1) اختر المادة الدراسية:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {subsWithExams.map((s) => {
                    const cnt = availExams.filter((e) => e.subjectId === s.id).length;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => { setSimSubId(s.id); setSimChapId(null); }}
                        className="text-right p-3 rounded-xl bg-slate-900/60 border border-kh-accent/35 hover:border-kh-gold transition flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">📚 {s.name}</div>
                          <div className="text-[10px] font-bold text-slate-400">{cnt} امتحان متاح</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-kh-accent/20 text-kh-accent text-[10px] font-black shrink-0">فتح ←</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }

          const chosenSub = activeTermSubjects.find((s) => s.id === simSubId);
          const subExams = availExams.filter((e) => e.subjectId === simSubId);

          // Step 2: Chapters + Comprehensive (شوامل)
          if (!simChapId) {
            const compList = subExams.filter(isCompExam);
            const chapsWithExams = (chosenSub?.chapters || []).filter((ch) =>
              subExams.some((e) => !isCompExam(e) && getExamChapters(e).includes(ch.id))
            );
            return (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-black text-kh-gold">2) {chosenSub?.name} — اختر الفصل أو الشوامل:</div>
                  <button type="button" onClick={() => setSimSubId(null)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-black">→ كل المواد</button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {chapsWithExams.map((ch) => {
                    const cnt = subExams.filter((e) => !isCompExam(e) && getExamChapters(e).includes(ch.id)).length;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setSimChapId(ch.id)}
                        className="text-right p-3 rounded-xl bg-slate-900/60 border border-sky-500/35 hover:border-kh-accent transition flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate">📂 {ch.name || ch.title}</div>
                          <div className="text-[10px] font-bold text-slate-400">{cnt} امتحان</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-300 text-[10px] font-black shrink-0">عرض ←</span>
                      </button>
                    );
                  })}
                  {compList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSimChapId('__comp__')}
                      className="text-right p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 hover:border-kh-gold transition flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-black text-kh-gold truncate">🏆 الامتحانات الشاملة والفاينل</div>
                        <div className="text-[10px] font-bold text-amber-200/80">{compList.length} امتحان شامل</div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-kh-gold text-[10px] font-black shrink-0">عرض ←</span>
                    </button>
                  )}
                </div>
              </div>
            );
          }

          // Step 3: Exams inside chosen Chapter or Comprehensive
          const finalExams = simChapId === '__comp__'
            ? subExams.filter(isCompExam)
            : subExams.filter((e) => !isCompExam(e) && getExamChapters(e).includes(simChapId));
          const chapLabel = simChapId === '__comp__'
            ? '🏆 الامتحانات الشاملة'
            : (chosenSub?.chapters || []).find((c) => c.id === simChapId)?.name || 'الفصل';

          return (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-black text-kh-accent">3) {chosenSub?.name} • {chapLabel}</div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setSimChapId(null)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-black">→ الفصول</button>
                  <button type="button" onClick={() => { setSimSubId(null); setSimChapId(null); }} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-black">كل المواد</button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {finalExams.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => startExam(ex, 'exam')}
                    className="text-right p-3 rounded-xl bg-slate-900/60 border border-kh-accent/35 hover:border-kh-gold transition flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">{ex.title}</div>
                      <div className="text-[10px] font-bold text-slate-400 truncate">{(ex.questions || []).length} سؤال • {ex.durationMin || 20} دقيقة</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-kh-accent/20 text-kh-accent text-[10px] font-black shrink-0">محاكاة ←</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setSubFilter('all')} className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${subFilter === 'all' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>
            🌟 الترتيب العام (كل المواد)
          </button>
          {activeTermSubjects.map((s) => (
            <button key={s.id} type="button" onClick={() => setSubFilter(s.id)} className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${subFilter === s.id ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-slate-400'}`}>
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {!rows.length ? (
        <div className="glass-card rounded-3xl p-12 text-center space-y-2">
          <div className="text-4xl">🏆</div>
          <div className="font-black text-base">لا توجد نقاط مسجلة {selSub ? `في مادة «${selSub.name}»` : ''} بعد</div>
          <p className="text-xs text-slate-400 font-bold">بمجرد حل أول امتحان منشور، ستظهر منصة التتويج والمراكز هنا تلقائياً.</p>
        </div>
      ) : (
        <>
          {/* Olympic Top 3 Podium (#2 | #1 Elevated Gold Center | #3) */}
          <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            {renderPodiumCard(top2, 2)}
            {renderPodiumCard(top1, 1)}
            {renderPodiumCard(top3, 3)}
          </div>

          {/* Personal Motivation Bar */}
          {myEntry && (
            <div className="glass-card rounded-2xl p-4 border border-kh-accent/40 flex flex-wrap items-center justify-between gap-2 text-xs font-black">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-kh-gold" />
                <span>ترتيبك الحالي: <strong className="text-kh-accent text-sm">#{myEntry.rank}</strong> ({myEntry.points} نقطة)</span>
              </div>
              {aheadEntry ? (
                <span className="text-kh-gold">⚡ يتبقى لك {ptsToAhead} نقطة فقط لتتقدم إلى المركز #{myEntry.rank - 1}!</span>
              ) : (
                <span className="text-emerald-400">👑 أنت متصدر المركز الأول — حافظ على القمة!</span>
              )}
            </div>
          )}

          {/* Ranks #4 to #10 */}
          {restTop10.length > 0 && (
            <div className="space-y-2">
              {restTop10.map((item) => {
                const isMe = item.userKey === currentUserKey;
                const badge = getRankBadge(item.avgPct, item.examsCount);
                return (
                  <div key={item.userKey} className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-3 ${isMe ? 'border-2 border-kh-accent bg-kh-accent/5' : ''}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] flex items-center justify-center font-black font-latin text-sm shrink-0">
                        #{item.rank}
                      </div>
                      <div className="min-w-0">
                        <div className="font-black text-sm truncate flex items-center gap-1.5">
                          <span>{displayFor(item)}</span>
                          {isMe && <span className="px-1.5 py-0.5 rounded bg-kh-accent text-[#0c171b] text-[10px]">أنت</span>}
                          <span className={`hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${badge.cls}`}>{badge.title}</span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-400">{item.examsCount} امتحانات • متوسط {item.avgPct}%</div>
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="font-black font-latin text-lg text-kh-gold">{item.points}</div>
                      <div className="text-[10px] font-bold text-slate-400">نقطة</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
