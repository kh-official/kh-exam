import React, { useState, useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeFirstAttemptLeaderboard } from '../utils/grading';
import { maskFirstNameOnly } from '../utils/formatters';

export default function LeaderboardPage() {
  const { state, activeTermSubjects, activeTermSubjectIds, currentUserKey, isAdmin } = useApp();
  const [subFilter, setSubFilter] = useState('all');

  const rows = useMemo(() => {
    return computeFirstAttemptLeaderboard({
      attempts: state.attempts,
      users: state.users,
      activeTermSubjectIds,
      subjectId: subFilter
    });
  }, [state.attempts, state.users, activeTermSubjectIds, subFilter]);

  const top10 = rows.slice(0, 10);
  const myEntry = rows.find((r) => r.userKey === currentUserKey);

  return (
    <div className="space-y-6 animate-fade">
      <div className="glass-card glass-glow rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
              <Trophy className="w-6 h-6 text-kh-gold" />
              <span>لوحة المراكز والنقاط (Top 10)</span>
            </h1>
            <p className="text-xs text-slate-400 font-bold mt-1">أوائل الدفعة للترم النشط فقط — مع حماية خصوصية الأسماء</p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-extrabold">
            المتنافسون: <strong className="text-kh-accent font-latin">{rows.length}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-bold">
          <span>⚖️</span>
          <span>قانون العدالة في الترتيب: يتم احتساب <strong>المحاولة الأولى فقط</strong> لكل امتحان في النقاط والمراكز (الإعادات للتدريب لا تغير الترتيب).</span>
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

      {!top10.length ? (
        <div className="glass-card rounded-3xl p-12 text-center space-y-2">
          <div className="text-4xl">🏆</div>
          <div className="font-black text-base">لا توجد نقاط مسجلة بعد</div>
          <p className="text-xs text-slate-400 font-bold">بمجرد حل أول امتحان منشور، ستظهر المراكز هنا تلقائياً.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {top10.map((item) => {
            const isMe = item.userKey === currentUserKey;
            const medal = item.rank === 1 ? '🥇' : item.rank === 2 ? '🥈' : item.rank === 3 ? '🥉' : `#${item.rank}`;
            return (
              <div key={item.userKey} className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-3 ${isMe ? 'border-2 border-kh-accent bg-kh-accent/5' : ''}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 text-center font-black text-lg shrink-0">{medal}</div>
                  <div className="min-w-0">
                    <div className="font-black text-sm truncate flex items-center gap-1.5">
                      <span>{isMe || isAdmin ? item.fullName : maskFirstNameOnly(item.fullName)}</span>
                      {isMe && <span className="px-1.5 py-0.5 rounded bg-kh-accent text-[#0c171b] text-[10px]">أنت</span>}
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

      {myEntry && myEntry.rank > 10 && (
        <div className="glass-card rounded-2xl p-4 border border-kh-accent/40 flex items-center justify-between">
          <div className="font-black text-sm">ترتيبك الحالي: <span className="text-kh-accent">#{myEntry.rank}</span></div>
          <div className="font-black font-latin text-kh-gold">{myEntry.points} نقطة</div>
        </div>
      )}
    </div>
  );
}
