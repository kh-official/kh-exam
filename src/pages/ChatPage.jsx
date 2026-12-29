import React, { useState } from 'react';
import { Send, Plus, Trash2, MessageSquare, Lock, Unlock, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Watermark from '../components/common/Watermark';
import { uid } from '../utils/crypto';
import { broadcastLiveSignal, v5SendChatAtomic, triggerClosedAppWebPush, pushStateToSupabase } from '../services/dataService';

export default function ChatPage() {
  const {
    state, updateState, currentUser, currentUserKey, isSuperAdmin, isAdmin,
    activeTerm, activeTermSubjects, addNotification, showToast, mutedChatGroups, toggleMuteChatGroup
  } = useApp();

  const [tab, setTab] = useState('dm'); // dm | groups
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [activeDmId, setActiveDmId] = useState(null);
  const [msgText, setMsgText] = useState('');
  const [newGrpName, setNewGrpName] = useState('');
  const [newGrpSub, setNewGrpSub] = useState(activeTermSubjects[0]?.id || '');
  const [dmTargetKey, setDmTargetKey] = useState('');

  const groups = Object.values(state.chat?.groups || {}).filter((g) => !g.termId || g.termId === activeTerm?.id);
  const allDms = Object.values(state.chat?.dmThreads || {}).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  const visibleDms = isSuperAdmin
    ? allDms
    : isAdmin
      ? allDms.filter((t) => t.adminKey === currentUserKey)
      : allDms.filter((t) => t.studentKey === currentUserKey);

  const studentsList = Object.values(state.users || {}).filter((u) => u.role === 'student');
  const activeGroup = activeGroupId ? state.chat?.groups?.[activeGroupId] : null;
  const activeDm = activeDmId ? state.chat?.dmThreads?.[activeDmId] : null;

  const openOrCreateDm = (studentKey, adminKey = 'kh') => {
    const existing = Object.values(state.chat?.dmThreads || {}).find(
      (t) => t.studentKey === studentKey && t.adminKey === adminKey
    );
    if (existing) {
      setActiveDmId(existing.id);
      return;
    }
    const id = uid('dm');
    const stu = state.users[studentKey];
    const adm = state.users[adminKey];
    const thread = {
      id,
      studentKey,
      studentName: stu?.fullName || studentKey,
      studentId: stu?.studentId || '',
      adminKey,
      adminName: adm?.fullName || 'الإدارة KH',
      updatedAt: new Date().toISOString()
    };
    updateState((prev) => ({
      ...prev,
      chat: { ...prev.chat, dmThreads: { ...(prev.chat?.dmThreads || {}), [id]: thread } }
    }));
    setActiveDmId(id);
  };

  const handleCreateGroup = (e) => {
    e.preventDefault();
    if (!newGrpName.trim() || !newGrpSub) return;
    const id = uid('grp');
    const grp = { id, termId: activeTerm?.id, subjectId: newGrpSub, name: newGrpName.trim(), locked: false };
    updateState((prev) => ({
      ...prev,
      chat: { ...prev.chat, groups: { ...(prev.chat?.groups || {}), [id]: grp } }
    }), { immediate: true });
    const subName = state.subjects.find((s) => s.id === newGrpSub)?.name || '';
    addNotification({
      title: `👥 جروب جديد${subName ? ` — ${subName}` : ''}`,
      message: `تم إنشاء جروب «${grp.name}» — ادخل صفحة الشات للمشاركة الآن!`
    });
    setNewGrpName('');
    broadcastLiveSignal('chat_action', { type: 'create_group', grp });
    showToast('تم إنشاء جروب المادة وإرسال إشعار للطلاب ✓', 'success');
  };

  const handleToggleLockGroup = (grp) => {
    updateState((prev) => ({
      ...prev,
      chat: {
        ...prev.chat,
        groups: { ...(prev.chat?.groups || {}), [grp.id]: { ...grp, locked: !grp.locked } }
      }
    }), { immediate: true });
    broadcastLiveSignal('chat_action', { type: 'lock_group', gid: grp.id, locked: !grp.locked });
    showToast(grp.locked ? 'تم فتح الكتابة في الجروب' : 'تم قفل الكتابة في الجروب (للقراءة فقط)', 'info');
  };

  const handleDeleteGroup = (gid) => {
    updateState((prev) => {
      const nextGroups = { ...(prev.chat?.groups || {}) };
      const nextMsgs = { ...(prev.chat?.groupMsgs || {}) };
      delete nextGroups[gid];
      delete nextMsgs[gid];
      return { ...prev, chat: { ...prev.chat, groups: nextGroups, groupMsgs: nextMsgs } };
    }, { immediate: true });
    if (activeGroupId === gid) setActiveGroupId(null);
    broadcastLiveSignal('chat_action', { type: 'delete_group', gid });
    showToast('تم حذف الجروب نهائياً من عند الجميع ✓', 'info');
  };

  const handleDeleteDmThread = (tid) => {
    updateState((prev) => {
      const nextThreads = { ...(prev.chat?.dmThreads || {}) };
      const nextMsgs = { ...(prev.chat?.dmMsgs || {}) };
      delete nextThreads[tid];
      delete nextMsgs[tid];
      return { ...prev, deletedDmThreadIds: { ...(prev.deletedDmThreadIds || {}), [tid]: Date.now() }, chat: { ...prev.chat, dmThreads: nextThreads, dmMsgs: nextMsgs } };
    }, { immediate: true });
    if (activeDmId === tid) setActiveDmId(null);
    broadcastLiveSignal('chat_action', { type: 'delete_dm', tid });
    showToast('تم حذف المحادثة الخاصة بالكامل ✓', 'info');
  };

  const handleDeleteMessage = (roomType, roomId, msgId) => {
    const key = roomType === 'group' ? 'groupMsgs' : 'dmMsgs';
    updateState((prev) => ({
      ...prev,
      chat: {
        ...prev.chat,
        [key]: {
          ...(prev.chat?.[key] || {}),
          [roomId]: (prev.chat?.[key]?.[roomId] || []).map((m) => (m.id === msgId ? { ...m, deleted: true } : m))
        }
      }
    }), { immediate: true });
    broadcastLiveSignal('chat_action', { type: 'delete_msg', key, roomId, msgId });
    showToast('تم حذف الرسالة (تظل مرئية للأدمن الرئيسي KH فقط للرقابة)', 'info');
  };

  const handleSend = (e, roomType, roomId) => {
    e.preventDefault();
    if (!msgText.trim()) return;
    const m = {
      id: uid('msg'),
      senderKey: currentUserKey,
      senderName: currentUser?.fullName || currentUserKey,
      senderRole: currentUser?.role || 'student',
      body: msgText.trim(),
      deleted: false,
      createdAt: new Date().toISOString()
    };
    const key = roomType === 'group' ? 'groupMsgs' : 'dmMsgs';
    updateState((prev) => {
      const nextThreads = { ...(prev.chat?.dmThreads || {}) };
      if (roomType === 'dm' && nextThreads[roomId]) {
        nextThreads[roomId] = { ...nextThreads[roomId], updatedAt: m.createdAt };
      }
      return {
        ...prev,
        chat: {
          ...prev.chat,
          dmThreads: nextThreads,
          [key]: { ...(prev.chat?.[key] || {}), [roomId]: [...(prev.chat?.[key]?.[roomId] || []), m] }
        }
      };
    }, { localOnly: true });
    const dmThreadObj = roomType === 'dm' ? { ...(state.chat?.dmThreads?.[roomId] || {}), updatedAt: m.createdAt } : null;
    // V6.0.1 Ultra-Eco: Single atomic DB write via V5 Shield (eliminates double app_state write!)
    v5SendChatAtomic(currentUserKey, roomType, roomId, m, dmThreadObj).then((res) => {
      if (res === null) {
        // Fallback only if V5 Shield is not installed on Supabase
        pushStateToSupabase(state, true);
      } else if (res.ok === false && res.error === 'RATE_LIMITED') {
        showToast('تم تجاوز الحد المسموح للرسائل في الدقيقة — انتظر لحظة وحاول مرة أخرى', 'warning');
      }
    });
    const grpName = roomType === 'group' ? (state.chat?.groups?.[roomId]?.name || 'جروب المادة') : '';
    broadcastLiveSignal('chat_msg', { key, roomId, roomType, groupName: grpName, msg: m, thread: dmThreadObj });
    // Trigger Closed-App Background Web Push for DMs & Group chats
    if (roomType === 'dm' && dmThreadObj) {
      const recipientKey = dmThreadObj.studentKey === currentUserKey ? (dmThreadObj.adminKey || 'kh') : dmThreadObj.studentKey;
      if (recipientKey) {
        triggerClosedAppWebPush({
          title: `💬 رسالة من ${m.senderName}`,
          body: m.body.slice(0, 140),
          targetUserKey: recipientKey,
          excludeUserKey: currentUserKey
        });
      }
    } else if (roomType === 'group') {
      triggerClosedAppWebPush({
        title: `💬 ${grpName} — ${m.senderName}`,
        body: m.body.slice(0, 140),
        excludeUserKey: currentUserKey,
        groupId: roomId
      });
    }
    setMsgText('');
  };

  const renderMessageStream = (roomType, roomId, title, locked = false, onBack) => {
    const msgs = roomType === 'group' ? (state.chat?.groupMsgs?.[roomId] || []) : (state.chat?.dmMsgs?.[roomId] || []);
    return (
      <div className="relative glass-card rounded-3xl overflow-hidden flex flex-col h-[68vh]">
        <Watermark />
        <div className="relative z-10 p-4 border-b border-slate-200 dark:border-[#213840] flex items-center justify-between gap-2">
          <div className="font-black text-sm truncate">{title} {locked && <span className="text-xs text-amber-400">🔒 مغلق</span>}</div>
          <div className="flex items-center gap-1.5 shrink-0">
            {roomType === 'group' && (
              <button
                type="button"
                onClick={() => {
                  const wasMuted = Boolean(mutedChatGroups?.[roomId]);
                  toggleMuteChatGroup(roomId);
                  showToast(wasMuted ? 'تم تفعيل إشعارات الجروب 🔔' : 'تم كتم إشعارات هذا الجروب 🔕', 'info');
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${mutedChatGroups?.[roomId] ? 'bg-amber-500/20 text-kh-gold border border-amber-500/35' : 'bg-slate-100 dark:bg-[#192d35] text-slate-300'}`}
              >
                {mutedChatGroups?.[roomId] ? '🔕 مكتوم' : '🔔 كتم'}
              </button>
            )}
            <button type="button" onClick={onBack} className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-[#192d35] text-xs font-black shrink-0">رجوع</button>
          </div>
        </div>
        <div className="relative z-10 flex-1 overflow-y-auto custom-scroll p-4 space-y-2.5">
          {!msgs.length ? (
            <div className="text-center text-xs font-bold text-slate-400 py-10">لا توجد رسائل بعد — ابدأ المحادثة 👋</div>
          ) : (
            msgs.map((m) => {
              const mine = m.senderKey === currentUserKey;
              if (m.deleted && !isSuperAdmin) {
                return (
                  <div key={m.id} className="text-center text-[11px] font-bold text-slate-400 italic py-1">
                    تم حذف هذه الرسالة بواسطة الإدارة
                  </div>
                );
              }
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[84%] p-3 rounded-2xl text-xs font-bold space-y-1 ${m.deleted ? 'bg-rose-500/10 border border-rose-500/40' : mine ? 'bg-kh-accent/20 border border-kh-accent/40' : 'bg-slate-100 dark:bg-[#14252c] border border-slate-200 dark:border-[#243d46]'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[10px] font-black text-kh-gold">{m.senderName} {m.deleted ? '(محذوفة — رقابة KH)' : ''}</span>
                      {(isSuperAdmin || mine) && !m.deleted && (
                        <button type="button" onClick={() => handleDeleteMessage(roomType, roomId, m.id)} className="text-rose-400 hover:text-rose-300" title="حذف الرسالة">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div className="leading-relaxed break-words">{m.body}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        {locked && !isAdmin ? (
          <div className="relative z-10 p-3 border-t border-slate-200 dark:border-[#213840] text-center text-xs font-black text-amber-400">
            🔒 هذا الجروب للقراءة فقط حالياً بأمر الإدارة
          </div>
        ) : (
          <form onSubmit={(e) => handleSend(e, roomType, roomId)} className="relative z-10 p-3 border-t border-slate-200 dark:border-[#213840] flex gap-2">
            <input value={msgText} onChange={(e) => setMsgText(e.target.value)} placeholder="اكتب رسالتك هنا..." className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold outline-none focus:border-kh-accent" />
            <button type="submit" className="px-4 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1 shrink-0">
              <Send className="w-4 h-4" /><span>إرسال</span>
            </button>
          </form>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade">
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><MessageSquare className="w-5 h-5 text-kh-accent" /><span>الشات المباشر وجروبات المواد</span></h1>
          <p className="text-xs font-bold text-slate-400 mt-0.5">
            {isSuperAdmin ? '👑 سيطرة مطلقة: ترى جميع المحادثات المباشرة والرسائل المحذوفة وتتحكم بالكامل في الجروبات والرسائل.' : 'تواصل مباشر مع الإدارة وجروبات مواد الترم الحالي.'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] max-w-md">
          <button type="button" onClick={() => { setTab('dm'); setActiveGroupId(null); }} className={`py-2 rounded-xl text-xs font-black transition ${tab === 'dm' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}>
            💬 الشات المباشر ({visibleDms.length})
          </button>
          <button type="button" onClick={() => { setTab('groups'); setActiveDmId(null); }} className={`py-2 rounded-xl text-xs font-black transition ${tab === 'groups' ? 'bg-kh-gold text-[#0c171b]' : 'text-slate-400'}`}>
            👥 جروبات المواد ({groups.length})
          </button>
        </div>
      </div>

      {/* TAB 1: DIRECT MESSAGES (DM) */}
      {tab === 'dm' && (
        activeDm ? (
          renderMessageStream('dm', activeDm.id, `💬 محادثة: ${isAdmin ? activeDm.studentName : activeDm.adminName}`, false, () => setActiveDmId(null))
        ) : (
          <div className="space-y-4">
            {isAdmin ? (
              <div className="glass-card rounded-2xl p-4 flex flex-wrap gap-2.5 items-center">
                <select value={dmTargetKey} onChange={(e) => setDmTargetKey(e.target.value)} className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                  <option value="">— اختر طالباً لبدء محادثة خاصة معه —</option>
                  {studentsList.map((s) => <option key={s.userKey} value={s.userKey}>{s.fullName} ({s.studentId})</option>)}
                </select>
                <button type="button" disabled={!dmTargetKey} onClick={() => openOrCreateDm(dmTargetKey, currentUserKey)} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black disabled:opacity-40 inline-flex items-center gap-1">
                  <UserCheck className="w-4 h-4" /><span>بدء محادثة</span>
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => openOrCreateDm(currentUserKey, 'kh')} className="px-4 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
                💬 مراسلة الإدارة الرئيسية KH مباشرة
              </button>
            )}

            {!visibleDms.length ? (
              <div className="glass-card rounded-3xl p-10 text-center text-xs font-bold text-slate-400">لا توجد محادثات مباشرة بعد.</div>
            ) : (
              <div className="space-y-2.5">
                {visibleDms.map((t) => {
                  const cnt = (state.chat?.dmMsgs?.[t.id] || []).length;
                  return (
                    <div key={t.id} className="glass-card rounded-2xl p-4 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-sm">{isAdmin ? `${t.studentName} (${t.studentId})` : t.adminName}</div>
                        <div className="text-[11px] font-bold text-slate-400">{cnt} رسالة</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => setActiveDmId(t.id)} className="px-3.5 py-2 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black">فتح المحادثة</button>
                        {isSuperAdmin && (
                          <button type="button" onClick={() => handleDeleteDmThread(t.id)} className="p-2 rounded-xl bg-rose-500/15 text-rose-400" title="حذف المحادثة بالكامل">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* TAB 2: SUBJECT GROUPS */}
      {tab === 'groups' && (
        activeGroup ? (
          renderMessageStream('group', activeGroup.id, `👥 ${activeGroup.name}`, activeGroup.locked, () => setActiveGroupId(null))
        ) : (
          <div className="space-y-4">
            {isSuperAdmin && (
              <form onSubmit={handleCreateGroup} className="glass-card rounded-2xl p-4 flex flex-wrap gap-2.5 items-center">
                <select value={newGrpSub} onChange={(e) => setNewGrpSub(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                  {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input value={newGrpName} onChange={(e) => setNewGrpName(e.target.value)} placeholder="اسم الجروب الجديد (مثلاً: جروب القانون التجاري)" className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1">
                  <Plus className="w-4 h-4" /><span>إنشاء جروب</span>
                </button>
              </form>
            )}

            {!groups.length ? (
              <div className="glass-card rounded-3xl p-10 text-center text-sm font-bold text-slate-400">لا توجد جروبات مواد منشأة حالياً.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {groups.map((g) => {
                  const sub = state.subjects.find((s) => s.id === g.subjectId);
                  const count = (state.chat?.groupMsgs?.[g.id] || []).length;
                  return (
                    <div key={g.id} className="glass-card rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-kh-gold text-[10px] font-black">{sub?.name}</span>
                          <h3 className="font-black text-base mt-1">{g.name} {g.locked && <span className="text-xs text-rose-400">🔒</span>}</h3>
                        </div>
                        {isSuperAdmin && (
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => handleToggleLockGroup(g)} className="p-2 rounded-xl bg-amber-500/15 text-kh-gold" title={g.locked ? 'فتح الكتابة' : 'قفل الكتابة'}>
                              {g.locked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                            </button>
                            <button type="button" onClick={() => handleDeleteGroup(g.id)} className="p-2 rounded-xl bg-rose-500/15 text-rose-400" title="حذف الجروب">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <button type="button" onClick={() => setActiveGroupId(g.id)} className="w-full py-2.5 rounded-xl bg-kh-accent/15 hover:bg-kh-accent hover:text-[#0c171b] text-kh-accent text-xs font-black transition">
                        دخول الجروب ({count} رسالة)
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
