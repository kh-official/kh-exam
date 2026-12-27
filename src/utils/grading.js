/**
 * Egyptian University Grading, First-Attempt-Only Leaderboard, and Hardest Questions Analytics
 */
export function getEgyptianGrade(pct) {
  const n = Number(pct) || 0;
  if (n >= 85) return { label: 'امتياز', cls: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35' };
  if (n >= 75) return { label: 'جيد جداً', cls: 'bg-kh-accent/20 text-kh-accent border border-kh-accent/35' };
  if (n >= 65) return { label: 'جيد', cls: 'bg-sky-500/20 text-sky-400 border border-sky-500/35' };
  if (n >= 50) return { label: 'مقبول', cls: 'bg-amber-500/20 text-kh-gold border border-amber-500/35' };
  return { label: 'يحتاج مراجعة', cls: 'bg-rose-500/20 text-rose-400 border border-rose-500/35' };
}

/**
 * Official Grading Scale for Misr Higher Institute for Commerce & Computers in Mansoura (MET)
 */
export function getMetOfficialGrade(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return { label: 'غير مسجل', passed: true, cls: 'bg-slate-200 dark:bg-[#192d35] text-slate-400' };
  if (n >= 85) return { label: 'امتياز', passed: true, cls: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35' };
  if (n >= 75) return { label: 'جيد جداً', passed: true, cls: 'bg-kh-accent/20 text-kh-accent border border-kh-accent/35' };
  if (n >= 65) return { label: 'جيد', passed: true, cls: 'bg-sky-500/20 text-sky-400 border border-sky-500/35' };
  if (n >= 50) return { label: 'مقبول', passed: true, cls: 'bg-amber-500/20 text-kh-gold border border-amber-500/35' };
  if (n >= 35) return { label: 'ضعيف (راسب)', passed: false, cls: 'bg-rose-500/20 text-rose-400 border border-rose-500/40' };
  return { label: 'ضعيف جداً (راسب)', passed: false, cls: 'bg-rose-600/25 text-rose-300 border border-rose-500/50' };
}

export function getRankBadge(points) {
  if (points >= 1000) return { title: 'أسطورة الدفعة 👑', cls: 'bg-amber-500/20 text-kh-gold border border-amber-400/40' };
  if (points >= 500) return { title: 'متفوق ذهبي ⭐', cls: 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/40' };
  if (points >= 200) return { title: 'منافس قوي 🔥', cls: 'bg-sky-500/20 text-sky-300 border border-sky-400/40' };
  return { title: 'بداية واعدة 🚀', cls: 'bg-slate-200 dark:bg-[#192d35] text-slate-500 dark:text-slate-300' };
}

export function getAttemptTime(att) {
  if (!att || !att.createdAt) return Number.MAX_SAFE_INTEGER;
  const t = new Date(att.createdAt).getTime();
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
}

/**
 * First-Attempt-Only Leaderboard Engine (V2.7+ Fairness Rule)
 * Counts ONLY each student's earliest attempt per exam; excludes admins; scopes to active term.
 */
export function computeFirstAttemptLeaderboard({ attempts, users, exams, qaSandboxUsers = [], activeTermSubjectIds, subjectId = 'all' }) {
  const privateExamIds = new Set((exams || []).filter((e) => e?.isPrivateMaster).map((e) => e.id));
  const sandboxSet = new Set((qaSandboxUsers || []).map((k) => String(k).toLowerCase()));
  const byUser = {};
  (attempts || []).forEach((att) => {
    if (!att || !att.userKey || !att.examId) return;
    // V6.0 QA Sandbox Isolation Rule: Designated test accounts NEVER enter real Leaderboard
    if (att.isTestMode || sandboxSet.has(String(att.userKey).toLowerCase())) return;
    // V5.8 Private Master Rule: Exclude personal KH study exams from Leaderboard points
    if (att.isPrivateMaster || privateExamIds.has(att.examId)) return;
    // V5.3 Fairness Rule: Count ONLY Simulation mode ('exam') attempts (exclude instant-correction 'study' mode)
    if (att.mode === 'study') return;
    if (subjectId === 'all' && activeTermSubjectIds && !activeTermSubjectIds.has(att.subjectId)) return;
    if (subjectId !== 'all' && att.subjectId !== subjectId) return;

    const u = users[att.userKey];
    if (!u || u.role === 'super_admin' || u.role === 'sub_admin') return;

    if (!byUser[att.userKey]) {
      byUser[att.userKey] = {
        userKey: att.userKey,
        username: u?.username || att.username || att.userKey,
        fullName: u?.fullName || att.fullName || att.userKey,
        studentId: u?.studentId || att.studentId || '',
        firstByExam: {}
      };
    }
    const prev = byUser[att.userKey].firstByExam[att.examId];
    if (!prev || getAttemptTime(att) <= getAttemptTime(prev)) {
      byUser[att.userKey].firstByExam[att.examId] = att;
    }
  });

  const rows = Object.values(byUser).map((entry) => {
    const firsts = Object.values(entry.firstByExam);
    let points = 0;
    let pctSum = 0;
    let totalCorrect = 0;
    firsts.forEach((a) => {
      const c = Number(a.correct) || 0;
      const p = Number(a.pct) || 0;
      totalCorrect += c;
      pctSum += p;
      points += c * 10;
      if (p >= 85) points += 50;
      if (p === 100) points += 100;
    });
    const examsCount = firsts.length;
    const avgPct = examsCount ? Math.round(pctSum / examsCount) : 0;
    return {
      ...entry,
      points,
      examsCount,
      totalCorrect,
      avgPct,
      badge: getRankBadge(points)
    };
  });

  rows.sort((a, b) => b.points - a.points || b.avgPct - a.avgPct || b.examsCount - a.examsCount);
  rows.forEach((r, idx) => { r.rank = idx + 1; });
  return rows;
}

/**
 * Hardest 10 Questions Analytics for Admin
 */
export function computeHardestQuestions(attempts, exams) {
  const missMap = {};
  const examMap = Object.fromEntries((exams || []).map((e) => [e.id, e]));
  (attempts || []).forEach((att) => {
    const ex = examMap[att.examId];
    if (!ex) return;
    (att.wrongQIds || []).forEach((qIdx) => {
      const key = `${ex.id}::${qIdx}`;
      const q = (ex.questions || [])[qIdx];
      if (!q) return;
      if (!missMap[key]) {
        missMap[key] = { examTitle: ex.title, qIdx: qIdx + 1, qText: q.q, topic: q.topic || 'عام', misses: 0 };
      }
      missMap[key].misses += 1;
    });
  });
  return Object.values(missMap).sort((a, b) => b.misses - a.misses).slice(0, 10);
}
