import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { TRACK_OPTIONS } from '../../services/seedData';
import { uid } from '../../utils/crypto';

export default function AdminAcademicTab() {
  const { state, updateState, currentUser, isSuperAdmin, activeTerm, addNotification, showToast } = useApp();
  const allowedSubIds = !isSuperAdmin && (currentUser?.allowedSubjects || []).length > 0 ? new Set(currentUser.allowedSubjects) : null;
  const [manageTermId, setManageTermId] = useState(activeTerm?.id || state.config.terms[0]?.id);
  const [newSubName, setNewSubName] = useState('');
  const [newSubTrack, setNewSubTrack] = useState('general');
  const [addChapSub, setAddChapSub] = useState(null);
  const [newChapName, setNewChapName] = useState('');

  const terms = state.config.terms || [];
  const managedTerm = terms.find((t) => t.id === manageTermId);
  const subs = (state.subjects || []).filter((s) => s.termId === (isSuperAdmin ? manageTermId : activeTerm?.id) && (!allowedSubIds || allowedSubIds.has(s.id)));

  const activateTerm = (tid) => {
    updateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        activeTermId: tid,
        terms: prev.config.terms.map((t) => ({
          ...t,
          status: t.id === tid ? 'active' : (t.status === 'active' ? 'completed' : t.status)
        }))
      }
    }), { immediate: true });
    broadcastLiveSignal('term_change', { activeTermId: tid });
    setManageTermId(tid);
    showToast('تم تفعيل الترم الجديد ومزامنته لحظياً — بيانات الترمات السابقة محفوظة بأمان ✓', 'success');
  };

  const addSubject = (e) => {
    e.preventDefault();
    if (!newSubName.trim()) return;
    const sub = {
      id: uid('sub'),
      termId: manageTermId,
      track: managedTerm?.hasTracks ? newSubTrack : 'general',
      name: newSubName.trim(),
      icon: 'book-open',
      chapters: [
        { id: 'ch1', name: 'الفصل الأول', canceled: false },
        { id: 'ch2', name: 'الفصل الثاني', canceled: false },
        { id: 'ch3', name: 'الفصل الثالث', canceled: false }
      ]
    };
    updateState((prev) => ({ ...prev, subjects: [...prev.subjects, sub] }), { immediate: true });
    broadcastLiveSignal('academic_patch', { type: 'add_sub', sub });
    setNewSubName('');
    showToast('تمت إضافة المادة بنجاح ✓', 'success');
  };

  const saveNewChapter = (e) => {
    e.preventDefault();
    if (!addChapSub || !newChapName.trim()) return;
    const newCh = { id: uid('ch'), name: newChapName.trim(), canceled: false };
    updateState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => s.id === addChapSub.id ? {
        ...s,
        chapters: [...(s.chapters || []), newCh]
      } : s)
    }), { immediate: true });
    broadcastLiveSignal('academic_patch', { type: 'add_ch', subId: addChapSub.id, ch: newCh });
    setAddChapSub(null); setNewChapName('');
    showToast('تمت إضافة الفصل بنجاح ✓', 'success');
  };

  const dedupChapters = (subId) => {
    updateState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => {
        if (s.id !== subId) return s;
        const seen = new Set();
        const unique = (s.chapters || []).filter((c) => {
          const k = String(c.name || '').trim();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        return { ...s, chapters: unique };
      })
    }));
    showToast('تم تنظيف الفصول المكررة بنجاح ✓', 'success');
  };

  const changeSubjectTrack = (subId, track) => {
    updateState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === subId ? { ...s, track } : s))
    }));
    showToast('تم تحديث تخصص المادة ✓', 'info');
  };

  const toggleCancelChapter = async (sub, chIdx) => {
    const ch = sub.chapters[chIdx];
    const nextCanceled = !ch.canceled;
    broadcastLiveSignal('chapter_cancel', { subId: sub.id, chIdx, canceled: nextCanceled });
    const ok = await updateState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => s.id === sub.id ? {
        ...s,
        chapters: s.chapters.map((c, i) => (i === chIdx ? { ...c, canceled: nextCanceled } : c))
      } : s)
    }), { immediate: true });
    showToast(ok ? (nextCanceled ? `تم إلغاء «${ch.name}» وحفظه سحابياً ✓` : `تم إعادة تفعيل «${ch.name}» وحفظه سحابياً ✓`) : 'تم التحديث محلياً — تأكد من الإنترنت', ok ? 'success' : 'warning');
    if (sub.termId === activeTerm?.id) {
      addNotification({
        title: nextCanceled ? `🚫 إلغاء فصل — ${sub.name}` : `✅ إعادة تفعيل فصل — ${sub.name}`,
        message: nextCanceled ? `تم تحديد «${ch.name}» كملغي في مادة ${sub.name}.` : `تم إعادة تفعيل «${ch.name}» في مادة ${sub.name}.`
      });
    }
  };

  const deleteChapter = (subId, chIdx) => {
    updateState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => s.id === subId ? { ...s, chapters: s.chapters.filter((_, i) => i !== chIdx) } : s)
    }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'del_ch', subId, chIdx });
  };

  return (
    <div className="space-y-5">
      {/* All 4 Years x 2 Terms = 8 Terms */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {terms.map((t) => {
          const isAct = t.id === state.config.activeTermId;
          const cnt = (state.subjects || []).filter((s) => s.termId === t.id).length;
          return (
            <div key={t.id} className={`glass-card rounded-2xl p-4 space-y-2.5 ${isAct ? 'border-2 border-kh-accent' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${isAct ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                  {isAct ? 'نشط حالياً' : t.status === 'completed' ? 'مؤرشف ✓' : 'قادم'}
                </span>
                {t.hasTracks && <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-kh-gold text-[10px] font-black">محاسبة / إدارة</span>}
              </div>
              <div className="font-black text-xs sm:text-sm">{t.title}</div>
              <div className="text-[11px] font-bold text-slate-400">{cnt} مواد مسجلة</div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setManageTermId(t.id)} className={`flex-1 py-1.5 rounded-lg text-[11px] font-black ${manageTermId === t.id ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-100 dark:bg-[#0d181c]'}`}>
                  إدارة المواد
                </button>
                {!isAct && (
                  <button type="button" onClick={() => activateTerm(t.id)} className="px-2.5 py-1.5 rounded-lg bg-kh-accent/15 text-kh-accent text-[11px] font-black">
                    تفعيل
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subjects & Chapters for Selected Term */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-base">مواد وفصول: {managedTerm?.title}</h3>
            {managedTerm?.hasTracks && (
              <p className="text-[11px] font-bold text-kh-gold mt-0.5">🎓 هذه الفرقة تدعم تخصصي (محاسبة) و(إدارة أعمال) — يرى كل طالب مواد تخصصه تلقائياً.</p>
            )}
          </div>
          <form onSubmit={addSubject} className="flex flex-wrap gap-2">
            <input value={newSubName} onChange={(e) => setNewSubName(e.target.value)} placeholder="اسم مادة جديدة..." className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            {managedTerm?.hasTracks && (
              <select value={newSubTrack} onChange={(e) => setNewSubTrack(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {TRACK_OPTIONS.map((tr) => <option key={tr.id} value={tr.id}>{tr.label}</option>)}
              </select>
            )}
            <button type="submit" className="px-3.5 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /><span>إضافة مادة</span></button>
          </form>
        </div>

        {!subs.length ? (
          <div className="text-center py-8 text-xs font-bold text-slate-400">لا توجد مواد مضافة في هذا الترم بعد.</div>
        ) : (
          <div className="space-y-3">
            {subs.map((sub) => (
              <div key={sub.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-sm">{sub.name}</span>
                    <span className="text-xs text-kh-accent font-bold">({(sub.chapters || []).length} فصول)</span>
                    {managedTerm?.hasTracks && (
                      <select value={sub.track || 'general'} onChange={(e) => changeSubjectTrack(sub.id, e.target.value)} className="px-2 py-1 rounded-lg bg-amber-500/15 text-kh-gold text-[11px] font-black border border-amber-500/30">
                        {TRACK_OPTIONS.map((tr) => <option key={tr.id} value={tr.id}>{tr.label}</option>)}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => { setAddChapSub(sub); setNewChapName(''); }} className="px-3 py-1 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black">+ فصل</button>
                    <button type="button" onClick={() => dedupChapters(sub.id)} className="px-2.5 py-1 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Sparkles className="w-3 h-3" /><span>حذف المكرر</span></button>
                    <button type="button" onClick={() => { updateState((p) => ({ ...p, subjects: p.subjects.filter((s) => s.id !== sub.id) }), { immediate: true }); broadcastLiveSignal('content_crud', { action: 'del_sub', id: sub.id }); }} className="p-1.5 rounded-xl bg-rose-500/15 text-rose-400"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(sub.chapters || []).map((ch, idx) => (
                    <span key={ch.id} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold ${ch.canceled ? 'border-rose-500/50 bg-rose-500/10 text-rose-400' : 'border-slate-200 dark:border-[#243d46] bg-white dark:bg-[#132329]'}`}>
                      <span className={ch.canceled ? 'line-through' : ''}>{ch.name}</span>
                      <button type="button" onClick={() => toggleCancelChapter(sub, idx)} className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#192d35]">{ch.canceled ? 'تفعيل' : 'ملغي'}</button>
                      <button type="button" style={{ display: isSuperAdmin ? undefined : 'none' }} onClick={() => deleteChapter(sub.id, idx)} className="text-rose-400 font-black">×</button>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Clean Add Chapter Modal */}
      <Modal open={Boolean(addChapSub)} onClose={() => setAddChapSub(null)} title={`+ إضافة فصل جديد — ${addChapSub?.name || ''}`}>
        <form onSubmit={saveNewChapter} className="space-y-3">
          <input value={newChapName} onChange={(e) => setNewChapName(e.target.value)} required placeholder="مثلاً: الفصل الرابع" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-sm font-bold" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">إضافة الفصل ✓</button>
        </form>
      </Modal>
    </div>
  );
}
