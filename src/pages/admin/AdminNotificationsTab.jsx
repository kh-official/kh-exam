import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState } from 'react';
import { BellRing, Flag, CheckCircle2, Send, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { formatArabicDate } from '../../utils/formatters';

export default function AdminNotificationsTab() {
  const { state, updateState, isSuperAdmin, activeTerm, addNotification, showToast } = useApp();
  const [mode, setMode] = useState('public'); // public | private
  const [targetUser, setTargetUser] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [linkedExamId, setLinkedExamId] = useState('');
  const [actionType, setActionType] = useState(''); // '' | wa_admin | wa_group | dm_admin

  // Reply to Question Error Report Modal
  const [replyRep, setReplyRep] = useState(null);
  const [replyText, setReplyText] = useState('');

  const students = Object.values(state.users || {}).filter((u) => u.role === 'student');
  const termExams = (state.exams || []).filter((e) => e.termId === activeTerm?.id && e.published && !e.isPrivateMaster);
  const reports = state.questionReports || [];

  const handleSendNotif = (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    const effectiveMode = isSuperAdmin ? mode : 'public';
    if (effectiveMode === 'private' && !targetUser) return showToast('اختر الطالب المستلم أولاً', 'warning');
    addNotification({
      title: title.trim() || (effectiveMode === 'private' ? 'رسالة خاصة من الإدارة KH' : '📢 إشعار عام KH EXAM'),
      message: message.trim(),
      examId: linkedExamId,
      actionType: actionType || '',
      targetUserKey: effectiveMode === 'private' ? targetUser : ''
    });
    setTitle(''); setMessage(''); setLinkedExamId(''); setActionType('');
    showToast('تم إرسال الإشعار بنجاح ✓', 'success');
  };

  const handleClearAllNotifs = () => {
    if (!isSuperAdmin) return;
    if (!window.confirm('هل أنت متأكد من مسح جميع الإشعارات الحالية؟ (لن يؤثر ذلك على الامتحانات أو الشروحات أو الطلاب)')) return;
    updateState((prev) => ({ ...prev, notifications: [], readNotifs: {} }), { immediate: true });
    broadcastLiveSignal('clear_notifs', {});
    showToast('تم مسح جميع الإشعارات التجريبية لحظياً ✓', 'success');
  };

  const handleReplySubmit = (e) => {
    e.preventDefault();
    if (!replyRep || !replyText.trim()) return;
    updateState((prev) => ({
      ...prev,
      questionReports: (prev.questionReports || []).map((r) =>
        r.id === replyRep.id ? { ...r, resolved: true, adminReply: replyText.trim(), repliedAt: new Date().toISOString() } : r
      )
    }));
    addNotification({
      title: `✅ رد الإدارة على بلاغك — ${replyRep.examTitle}`,
      message: `سؤال #${replyRep.qIdx + 1}: ${replyText.trim()}`,
      examId: replyRep.examId,
      targetUserKey: replyRep.byKey
    });
    setReplyRep(null); setReplyText('');
    showToast('تم إرسال ردك للطالب وتحديث البلاغ ✓', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Send General / Private Notification */}
      <form onSubmit={handleSendNotif} className="glass-card rounded-3xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-black text-base flex items-center gap-2"><BellRing className="w-5 h-5 text-kh-accent" /><span>{isSuperAdmin ? 'إرسال إشعار عام أو رسالة خاصة لطالب' : 'إرسال إشعار عام لجميع الطلاب'}</span></h2>
          {isSuperAdmin && (state.notifications || []).length > 0 && (
            <button type="button" onClick={handleClearAllNotifs} className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black inline-flex items-center gap-1">
              <Trash2 className="w-3.5 h-3.5" /><span>مسح كل الإشعارات ({(state.notifications || []).length})</span>
            </button>
          )}
        </div>
        {isSuperAdmin && (
          <>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0d181c] max-w-sm">
              <button type="button" onClick={() => setMode('public')} className={`py-2 rounded-lg text-xs font-black ${mode === 'public' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}>📢 عام لكل الطلاب</button>
              <button type="button" onClick={() => setMode('private')} className={`py-2 rounded-lg text-xs font-black ${mode === 'private' ? 'bg-kh-gold text-[#0c171b]' : 'text-slate-400'}`}>🔒 خاص لطالب محدد</button>
            </div>
            {mode === 'private' && (() => {
              const q = studentQuery.trim().toLowerCase();
              const filteredStudents = !q ? students : students.filter((s) =>
                (s.fullName || '').toLowerCase().includes(q) ||
                (s.userKey || '').toLowerCase().includes(q) ||
                (s.studentId || '').toLowerCase().includes(q)
              );
              return (
                <div className="space-y-2">
                  <input
                    value={studentQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStudentQuery(val);
                      const vq = val.trim().toLowerCase();
                      if (vq) {
                        const exact = students.find((s) =>
                          (s.userKey || '').toLowerCase() === vq ||
                          (s.studentId || '').toLowerCase() === vq
                        );
                        if (exact) setTargetUser(exact.userKey);
                      }
                    }}
                    placeholder="🔍 ابحث عن الطالب بالاسم أو @username أو كود ST-xxx..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold"
                  />
                  <select value={targetUser} onChange={(e) => setTargetUser(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                    <option value="">— اختر الطالب المستلم ({filteredStudents.length} طالب مطابق) —</option>
                    {filteredStudents.map((s) => <option key={s.userKey} value={s.userKey}>{s.fullName} • @{s.userKey} ({s.studentId})</option>)}
                  </select>
                </div>
              );
            })()}
          </>
        )}
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الإشعار (اختياري)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} required rows={3} placeholder="اكتب نص الإشعار أو التنبيه هنا..." className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
        <select value={linkedExamId} onChange={(e) => setLinkedExamId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
          <option value="">— بدون ربط بامتحان —</option>
          {termExams.map((ex) => <option key={ex.id} value={ex.id}>ربط بـ: {ex.title}</option>)}
        </select>
        <select value={actionType} onChange={(e) => setActionType(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/35 text-xs font-bold">
          <option value="">— بدون زر تواصل/إجراء سريع —</option>
          <option value="wa_admin">💬 زر تواصل مباشر مع الأدمن على واتساب</option>
          <option value="wa_group">👥 زر فتح جروب الواتساب الرسمي</option>
          <option value="dm_admin">🎫 زر فتح تذكرة / محادثة مباشرة مع الأدمن داخل المنصة</option>
        </select>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1.5">
          <Send className="w-4 h-4" /><span>إرسال الإشعار الآن</span>
        </button>
      </form>

      {/* Question Error Reports Queue (V5.5 Cleanup Controls) */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-black text-base flex items-center gap-2 text-rose-400">
            <Flag className="w-5 h-5" /><span>بلاغات أخطاء الأسئلة الواردة من الطلاب ({reports.length})</span>
          </h2>
          {reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {reports.some((r) => r.resolved) && (
                <button
                  type="button"
                  onClick={() => {
                    const resolvedIds = reports.filter((r) => r.resolved).map((r) => r.id);
                    if (!window.confirm(`حذف جميع البلاغات التي تم الرد عليها (${resolvedIds.length} بلاغ)؟`)) return;
                    const delMap = Object.fromEntries(resolvedIds.map((id) => [id, Date.now()]));
                    updateState((prev) => ({
                      ...prev,
                      deletedReportIds: { ...(prev.deletedReportIds || {}), ...delMap },
                      questionReports: (prev.questionReports || []).filter((r) => !delMap[r.id])
                    }), { immediate: true });
                    showToast(`تم حذف ${resolvedIds.length} بلاغ تم الرد عليه ✓`, 'success');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold border border-amber-500/30 text-[11px] font-black"
                >
                  🧹 حذف التي تم الرد عليها ({reports.filter((r) => r.resolved).length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(`⚠️ حذف جميع بلاغات أخطاء الأسئلة بالكامل (${reports.length} بلاغ)؟`)) return;
                  const delMap = Object.fromEntries(reports.map((r) => [r.id, Date.now()]));
                  updateState((prev) => ({
                    ...prev,
                    deletedReportIds: { ...(prev.deletedReportIds || {}), ...delMap },
                    questionReports: []
                  }), { immediate: true });
                  showToast('تم مسح جميع البلاغات بنجاح ✓', 'info');
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-black inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /><span>حذف الكل</span>
              </button>
            </div>
          )}
        </div>
        {!reports.length ? (
          <div className="text-center py-6 text-xs font-bold text-slate-400">لا توجد بلاغات أخطاء أسئلة حالياً.</div>
        ) : (
          <div className="space-y-2.5">
            {reports.map((r) => (
              <div key={r.id} className={`p-4 rounded-2xl border space-y-1.5 ${r.resolved ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-rose-500/5 border-rose-500/35'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-kh-gold">{r.examTitle} • سؤال #{r.qIdx + 1}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-400">{r.byName} • {formatArabicDate(r.createdAt)}</span>
                    <button
                      type="button"
                      title="حذف هذا البلاغ"
                      onClick={() => {
                        if (!window.confirm('حذف هذا البلاغ نهائياً؟')) return;
                        updateState((prev) => ({
                          ...prev,
                          deletedReportIds: { ...(prev.deletedReportIds || {}), [r.id]: Date.now() },
                          questionReports: (prev.questionReports || []).filter((x) => x.id !== r.id)
                        }), { immediate: true });
                        showToast('تم حذف البلاغ ✓', 'info');
                      }}
                      className="p-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs font-bold text-slate-300">«{r.qPreview}»</div>
                <div className="text-xs font-extrabold text-rose-300">ملاحظة الطالب: {r.note}</div>
                {r.resolved ? (
                  <div className="text-xs font-black text-emerald-400 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /><span>تم الرد: {r.adminReply}</span></div>
                ) : (
                  <button type="button" onClick={() => { setReplyRep(r); setReplyText('تمت مراجعة السؤال وتصحيحه، شكراً لملاحظتك!'); }} className="px-3.5 py-1.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
                    الرد على الطالب وإغلاق البلاغ
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={Boolean(replyRep)} onClose={() => setReplyRep(null)} title={`💬 الرد على بلاغ — ${replyRep?.examTitle || ''}`}>
        <form onSubmit={handleReplySubmit} className="space-y-3">
          <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} required rows={3} className="w-full p-3 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">إرسال الرد كإشعار خاص للطالب ✓</button>
        </form>
      </Modal>
    </div>
  );
}
