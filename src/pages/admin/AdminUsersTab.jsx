import { broadcastLiveSignal, purgeUserFromStateObj, purgeUserFromAutoBackup, deleteUserDataFromSupabase, nextUniqueStudentId } from '../../services/dataService';
import React, { useState } from 'react';
import { UserPlus, Ban, CheckCircle2, Eye, Shield, KeyRound, Trash2, ArrowUpCircle, ArrowDownCircle, Construction, UserCheck, UserX } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { sha256, gen6DigitCode, validateFullName, validateUsername, validateSubAdminUsername, checkPasswordStrength } from '../../utils/crypto';
import { formatArabicDate } from '../../utils/formatters';
import { STUDENT_GROUP_OPTIONS, SECTION_NUMBERS } from '../../utils/scheduleHelpers';

const PERM_LABELS = [
  { key: 'manage_exams', label: 'إدارة وإنشاء الامتحانات والشروحات' },
  { key: 'publish_exams', label: 'نشر وإخفاء الامتحانات والشروحات مباشرة' },
  { key: 'manage_schedules', label: 'إدارة الجداول الجامعية وخطة اليوم' },
  { key: 'manage_academic', label: 'إدارة فصول المواد المسموح بها فقط' },
  { key: 'manage_notifications', label: 'إرسال الإشعارات العامة والخاصة' },
];

export default function AdminUsersTab() {
  const { state, updateState, isSuperAdmin, activeTerm, activeTermSubjects, showToast } = useApp();
  const [filter, setFilter] = useState('student');
  const [searchQ, setSearchQ] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [newName, setNewName] = useState('');
  const [newUser, setNewUser] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newRole, setNewRole] = useState('student');
  const [newGroup, setNewGroup] = useState('A');
  const [newSection, setNewSection] = useState('1');
  const [newTrack, setNewTrack] = useState('accounting');
  const [newPerms, setNewPerms] = useState({ manage_exams: true });
  const [newAllowedSubs, setNewAllowedSubs] = useState([]);

  // Modals
  const [inspectUser, setInspectUser] = useState(null);
  const [permsUser, setPermsUser] = useState(null);
  const [resetPwUser, setResetPwUser] = useState(null);
  const [resetPwVal, setResetPwVal] = useState('');
  const [genCodeModal, setGenCodeModal] = useState(null);

  // Promote Student -> Sub-Admin Modal (with mandatory 3-char English username + permissions)
  const [promoteModal, setPromoteModal] = useState(null);
  const [promoteNewUsername, setPromoteNewUsername] = useState('');
  const [promotePerms, setPromotePerms] = useState({ manage_exams: true });
  const [promoteSubs, setPromoteSubs] = useState([]);

  const regOpen = state.config?.registrationOpen !== false;
  const maintenanceMode = Boolean(state.config?.maintenanceMode);

  const toggleRegistration = () => {
    const nextVal = !regOpen;
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, registrationOpen: nextVal },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: nextVal ? 'فتح تسجيل الطلاب الجدد' : 'إغلاق تسجيل الطلاب الجدد', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { registrationOpen: nextVal });
    showToast(nextVal ? 'تم فتح تسجيل الطلاب الجدد ومزامنته فوراً ✓' : 'تم إغلاق تسجيل الحسابات الجديدة ومزامنته فوراً ✕', 'info');
  };

  const toggleMaintenance = () => {
    const nextVal = !maintenanceMode;
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, maintenanceMode: nextVal },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: nextVal ? 'تشغيل وضع الصيانة' : 'إيقاف وضع الصيانة', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { maintenanceMode: nextVal });
    showToast(nextVal ? '🚧 تم تفعيل وضع الصيانة فوراً (الطلاب يرون شاشة الصيانة الآن)' : '✅ تم إيقاف وضع الصيانة وعادت المنصة للعمل فوراً', 'info');
  };

  const allStudents = Object.values(state.users || {}).filter((u) => u && u.role === 'student');
  const groupCounts = {
    all: allStudents.length,
    A: allStudents.filter((u) => u.termSections?.[activeTerm?.id]?.group === 'A').length,
    B: allStudents.filter((u) => u.termSections?.[activeTerm?.id]?.group === 'B').length,
    C: allStudents.filter((u) => u.termSections?.[activeTerm?.id]?.group === 'C').length,
  };
  const users = Object.values(state.users || {}).filter((u) => {
    if (!u || u.role === 'super_admin') return false;
    if (filter !== 'all' && u.role !== filter) return false;
    if (filter === 'student' || u.role === 'student') {
      const sel = u.termSections?.[activeTerm?.id];
      if (groupFilter !== 'all' && sel?.group !== groupFilter) return false;
      if (sectionFilter !== 'all' && String(sel?.section || '') !== String(sectionFilter)) return false;
    }
    const q = searchQ.trim().toLowerCase();
    if (q) {
      const hay = `${u.fullName || ''} ${u.username || ''} ${u.studentId || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    const trimmedUser = newUser.trim();
    const k = trimmedUser.toLowerCase();
    if (!validateFullName(newName)) return showToast('يرجى كتابة الاسم ثلاثياً (3 كلمات على الأقل)', 'error');
    if (k === 'kh') return showToast('اسم المستخدم KH محجوز للإدارة الرئيسية (حرفين)', 'error');

    if (newRole === 'sub_admin') {
      if (!validateSubAdminUsername(trimmedUser)) {
        return showToast('اسم المستخدم للأدمن الفرعي يجب أن يكون 3 أحرف إنجليزية بالضبط (مثلاً: KHA)', 'error');
      }
    } else if (!validateUsername(trimmedUser)) {
      return showToast('اسم المستخدم للطالب يجب أن يكون 4 أحرف إنجليزية على الأقل', 'error');
    }

    if (state.users[k]) return showToast('اسم المستخدم موجود بالفعل — اختر اسماً آخر', 'error');
    if (!checkPasswordStrength(newPw)) return showToast('كلمة المرور يجب أن تكون 6 أحرف على الأقل (حروف إنجليزية وأرقام)', 'error');

    const stNum = Object.values(state.users).filter((u) => u.role === 'student').length + 101;
    const rec = {
      userKey: k, username: trimmedUser, fullName: newName.trim().replace(/\s+/g, ' '),
      studentId: nextUniqueStudentId(state.users, newRole === 'student' ? 'ST' : 'ADM'),
      passwordHash: await sha256(newPw), recoveryHash: '', role: newRole,
      track: newRole === 'student' && activeTerm?.hasTracks ? newTrack : 'general',
      termSections: newRole === 'student' && activeTerm?.id ? { [activeTerm.id]: { group: newGroup, section: newSection } } : {},
      permissions: newRole === 'sub_admin' ? { ...newPerms } : {},
      allowedSubjects: newRole === 'sub_admin' ? [...newAllowedSubs] : [],
      suspended: false, createdAt: new Date().toISOString()
    };
    updateState((prev) => ({ ...prev, users: { ...prev.users, [k]: rec } }));
    setNewName(''); setNewUser(''); setNewPw(''); setNewPerms({ manage_exams: true }); setNewAllowedSubs([]);
    showToast(`تم إنشاء حساب ${rec.fullName} (@${rec.username}) بنجاح ✓`, 'success');
  };

  const openPromoteModal = (u) => {
    setPromoteModal(u);
    setPromoteNewUsername('');
    setPromotePerms({ manage_exams: true });
    setPromoteSubs([]);
  };

  const confirmPromoteToSubAdmin = (e) => {
    e.preventDefault();
    if (!promoteModal) return;
    const sameKey = promoteModal.userKey;
    const promoted = {
      ...promoteModal,
      role: 'sub_admin',
      permissions: { ...promotePerms },
      allowedSubjects: [...promoteSubs]
    };
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [sameKey]: promoted }
    }), { immediate: true });
    setPromoteModal(null);
    broadcastLiveSignal('role_change', { userKey: sameKey, role: 'sub_admin', permissions: promoted.permissions, allowedSubjects: promoted.allowedSubjects });
    showToast(`تمت ترقية ${promoted.fullName} إلى أدمن فرعي بنفس اسم المستخدم (@${promoted.username}) ✓`, 'success');
  };

  const demoteToStudent = (u) => {
    const sameKey = u.userKey;
    const demoted = {
      ...u,
      role: 'student',
      permissions: {},
      allowedSubjects: []
    };
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [sameKey]: demoted }
    }), { immediate: true });
    broadcastLiveSignal('role_change', { userKey: sameKey, role: 'student', permissions: {}, allowedSubjects: [] });
    showToast(`تم إرجاع ${u.fullName} إلى حساب طالب بنفس اسم المستخدم (@${u.username}) ✓`, 'info');
  };

  const toggleSuspend = (u) => {
    const nextSuspended = !u.suspended;
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [u.userKey]: { ...u, suspended: nextSuspended } }
    }), { immediate: true });
    broadcastLiveSignal('user_suspend', { userKey: u.userKey, suspended: nextSuspended });
    showToast(nextSuspended ? 'تم تجميد الحساب فوراً ⛔' : 'تم فك تجميد الحساب فوراً ✓', 'info');
  };

  const deleteUser = async (u) => {
    const delTs = Date.now();
    broadcastLiveSignal('user_del', { userKey: u.userKey, deletedAt: delTs });
    purgeUserFromAutoBackup(u.userKey);
    deleteUserDataFromSupabase(u.userKey);
    const ok = await updateState((prev) => purgeUserFromStateObj(prev, u.userKey, delTs), { immediate: true });
    broadcastLiveSignal('user_del', { userKey: u.userKey, deletedAt: delTs });
    if (ok) {
      showToast('تم حذف الحساب نهائياً وتأكيد المسح من السيرفر ✓', 'info');
    } else {
      showToast('تم حذف الحساب محلياً — تأكد من الإنترنت لإتمام المزامنة', 'warning');
    }
  };

  const generateAdminRecoveryCode = async (u) => {
    const code = gen6DigitCode();
    const hash = await sha256(code);
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [u.userKey]: { ...prev.users[u.userKey], recoveryHash: hash } },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: `توليد رمز استعادة سداسي لـ ${u.fullName}`, createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }));
    setGenCodeModal({ fullName: u.fullName, username: u.username, code });
    showToast(`تم توليد رمز 6 أرقام جديد لـ ${u.fullName} ✓`, 'success');
  };

  const saveResetPw = async (e) => {
    e.preventDefault();
    if (!resetPwUser || !checkPasswordStrength(resetPwVal)) {
      return showToast('كلمة المرور يجب أن تكون 6 أحرف على الأقل (حروف إنجليزية وأرقام)', 'warning');
    }
    const hash = await sha256(resetPwVal);
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [resetPwUser.userKey]: { ...prev.users[resetPwUser.userKey], passwordHash: hash } }
    }));
    setResetPwUser(null); setResetPwVal('');
    showToast('تم تحديث كلمة مرور الحساب بنجاح ✓', 'success');
  };

  const savePerms = () => {
    if (!permsUser) return;
    const saved = { ...permsUser };
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [saved.userKey]: saved }
    }), { immediate: true });
    broadcastLiveSignal('role_change', {
      userKey: saved.userKey,
      role: saved.role || 'sub_admin',
      permissions: saved.permissions || {},
      allowedSubjects: saved.allowedSubjects || []
    });
    setPermsUser(null);
    showToast('تم حفظ صلاحيات ونطاق الأدمن الفرعي ومزامنتها فوراً ✓', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Master Access Controls: Registration Open/Close & Site Maintenance Mode (Exclusive to KH) */}
      {isSuperAdmin && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="glass-card rounded-3xl p-5 flex items-center justify-between gap-3 border border-slate-200 dark:border-[#243d46]">
            <div>
              <div className="font-black text-sm">قفل / فتح تسجيل الطلاب الجدد</div>
              <div className="text-[11px] font-bold text-slate-400 mt-0.5">التحكم الفوري في إتاحة أو إغلاق إنشاء حسابات جديدة</div>
            </div>
            <button
              type="button"
              onClick={toggleRegistration}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black inline-flex items-center gap-1.5 transition shrink-0 ${
                regOpen ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              }`}
            >
              {regOpen ? <><UserCheck className="w-4 h-4" /><span>التسجيل مفتوح ✓</span></> : <><UserX className="w-4 h-4" /><span>التسجيل مغلق ✕</span></>}
            </button>
          </div>

          <div className="glass-card rounded-3xl p-5 flex items-center justify-between gap-3 border border-amber-500/35">
            <div>
              <div className="font-black text-sm flex items-center gap-1.5">
                <Construction className="w-4 h-4 text-kh-gold" /><span>وضع صيانة الموقع (حصري لـ KH)</span>
              </div>
              <div className="text-[11px] font-bold text-slate-400 mt-0.5">يقفل المنصة مؤقتاً عن الطلاب أثناء التحديثات</div>
            </div>
            <button
              type="button"
              onClick={toggleMaintenance}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black shrink-0 transition ${
                maintenanceMode ? 'bg-amber-500 text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35] text-slate-200'
              }`}
            >
              {maintenanceMode ? '🚧 الصيانة مفعّلة (إيقاف)' : 'تشغيل وضع الصيانة'}
            </button>
          </div>
        </div>
      )}
      {isSuperAdmin && (
        <form onSubmit={handleCreateAccount} className="glass-card rounded-2xl p-4 space-y-3 border border-kh-accent/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black text-kh-accent">+ إنشاء حساب جديد (طالب أو أدمن فرعي بصلاحياته فوراً)</div>
            <div className="text-[10px] font-bold text-slate-400">
              قواعد اليوزر: الإدارة الرئيسية (حرفين KH) • الأدمن الفرعي (3 أحرف إنجليزي) • الطالب (4+ أحرف إنجليزي)
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="الاسم الثلاثي بالعربية" className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            <input
              value={newUser}
              onChange={(e) => setNewUser(e.target.value)}
              required
              dir="ltr"
              maxLength={newRole === 'sub_admin' ? 3 : 24}
              placeholder={newRole === 'sub_admin' ? '3 أحرف إنجليزي (مثلاً: AHM)' : '4+ أحرف إنجليزي'}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin"
            />
            <input value={newPw} onChange={(e) => setNewPw(e.target.value)} required dir="ltr" placeholder="كلمة المرور (6+ حروف وأرقام)" className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin" />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
              <option value="student">طالب 🎓 (4+ أحرف)</option>
              <option value="sub_admin">أدمن فرعي 🛡️ (3 أحرف)</option>
            </select>
            <button type="submit" className="py-2 px-4 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center justify-center gap-1">
              <UserPlus className="w-4 h-4" /><span>إنشاء الحساب</span>
            </button>
          </div>

          {newRole === 'student' && (
            <div className="p-3 rounded-2xl bg-kh-accent/10 border border-kh-accent/30 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-black text-kh-accent mb-1">المجموعة ({activeTerm?.title?.split('—')[1]?.trim() || 'الترم'})</label>
                <select value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-kh-accent/40 font-bold">
                  {STUDENT_GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-kh-gold mb-1">رقم السكشن (1 إلى 20)</label>
                <select value={newSection} onChange={(e) => setNewSection(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                  {SECTION_NUMBERS.map((n) => <option key={n} value={n}>سكشن {n}</option>)}
                </select>
              </div>
              {activeTerm?.hasTracks && (
                <div>
                  <label className="block text-[10px] font-black text-kh-gold mb-1">التخصص</label>
                  <select value={newTrack} onChange={(e) => setNewTrack(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                    <option value="accounting">تخصص محاسبة</option>
                    <option value="management">تخصص إدارة أعمال</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {newRole === 'sub_admin' && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs animate-fade">
              <div className="space-y-1.5">
                <div className="font-black text-kh-gold">🛡️ حدد صلاحيات الأدمن الفرعي قبل الإنشاء:</div>
                {PERM_LABELS.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(newPerms[p.key])}
                      onChange={(e) => setNewPerms((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
              <div className="space-y-1.5">
                <div className="font-black text-kh-accent">📚 المواد المسموح له بإدارتها (الترم النشط):</div>
                {activeTermSubjects.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newAllowedSubs.includes(s.id)}
                      onChange={(e) => setNewAllowedSubs((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
                    />
                    <span>{s.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setFilter('student')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${filter === 'student' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>الطلاب 🎓 ({groupCounts.all})</button>
            <button type="button" onClick={() => { setFilter('sub_admin'); setGroupFilter('all'); setSectionFilter('all'); }} className={`px-3.5 py-2 rounded-xl text-xs font-black ${filter === 'sub_admin' ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-slate-400'}`}>الأدمن الفرعيون 🛡️</button>
            <button type="button" onClick={() => setFilter('all')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${filter === 'all' ? 'bg-slate-200 dark:bg-[#192d35]' : 'glass-card text-slate-400'}`}>الكل</button>
          </div>
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="🔍 بحث فوري بالاسم أو @username أو كود ST..."
            className="flex-1 min-w-[210px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold outline-none focus:border-kh-accent"
          />
        </div>
        {filter !== 'sub_admin' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-[#213840]">
            <span className="text-[11px] font-black text-slate-400">المجموعة:</span>
            {['all', 'A', 'B', 'C'].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-black ${groupFilter === g ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-100 dark:bg-[#0d181c] text-slate-300 border border-slate-200 dark:border-[#243d46]'}`}
              >
                {g === 'all' ? `كل المجموعات (${groupCounts.all})` : `مجموعة ${g} (${groupCounts[g]})`}
              </button>
            ))}
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-[11px] font-black text-kh-accent"
            >
              <option value="all">كل السكاشن (اختياري)</option>
              {SECTION_NUMBERS.map((n) => <option key={n} value={n}>سكشن {n}</option>)}
            </select>
            {(searchQ || groupFilter !== 'all' || sectionFilter !== 'all') && (
              <button type="button" onClick={() => { setSearchQ(''); setGroupFilter('all'); setSectionFilter('all'); }} className="text-[11px] font-black text-rose-400 hover:underline px-2">مسح الفلتر ✕</button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {!users.length ? (
          <div className="glass-card rounded-2xl p-8 text-center text-xs font-bold text-slate-400">لا توجد حسابات في هذا التصنيف بعد.</div>
        ) : (
          users.map((u) => {
            const uAtts = (state.attempts || []).filter((a) => a.userKey === u.userKey);
            return (
              <div key={u.userKey} className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-black text-sm">{u.fullName} <span className="text-xs font-latin text-kh-gold">({u.studentId})</span></div>
                  <div className="text-[11px] font-bold text-slate-400">@{u.username} • {u.role === 'sub_admin' ? 'أدمن فرعي 🛡️' : `طالب (${uAtts.length} محاولة)${u.termSections?.[activeTerm?.id] ? ` • مجموعة ${u.termSections[activeTerm.id].group} — سكشن ${u.termSections[activeTerm.id].section}` : ''}`} {u.suspended ? '• ⛔ مجمد' : ''}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => setInspectUser(u)} className="px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-300 text-xs font-black inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" /><span>التفاصيل</span>
                  </button>
                  {isSuperAdmin && u.role === 'student' && (
                    <button type="button" onClick={() => openPromoteModal(u)} className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-black inline-flex items-center gap-1">
                      <ArrowUpCircle className="w-3.5 h-3.5" /><span>ترقية لأدمن فرعي</span>
                    </button>
                  )}
                  {isSuperAdmin && u.role === 'sub_admin' && (
                    <>
                      <button type="button" onClick={() => setPermsUser(JSON.parse(JSON.stringify(u)))} className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1">
                        <Shield className="w-3.5 h-3.5" /><span>الصلاحيات</span>
                      </button>
                      <button type="button" onClick={() => demoteToStudent(u)} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1">
                        <ArrowDownCircle className="w-3.5 h-3.5" /><span>إرجاع لطالب</span>
                      </button>
                    </>
                  )}
                  {isSuperAdmin && (
                    <>
                      <button type="button" onClick={() => generateAdminRecoveryCode(u)} className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1">
                        <KeyRound className="w-3.5 h-3.5" /><span>رمز 6 أرقام</span>
                      </button>
                      <button type="button" onClick={() => { setResetPwUser(u); setResetPwVal(''); }} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1">
                        <KeyRound className="w-3.5 h-3.5" /><span>تغيير كلمة المرور</span>
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => toggleSuspend(u)} className={`px-3 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1 ${u.suspended ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                    {u.suspended ? <><CheckCircle2 className="w-3.5 h-3.5" /><span>فك التجميد</span></> : <><Ban className="w-3.5 h-3.5" /><span>تجميد</span></>}
                  </button>
                  {isSuperAdmin && (
                    <button type="button" onClick={() => deleteUser(u)} className="p-2 rounded-xl bg-rose-500/15 text-rose-400" title="حذف الحساب">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal 1: Full User Details */}
      <Modal open={Boolean(inspectUser)} onClose={() => setInspectUser(null)} title={`👤 تفاصيل الحساب — ${inspectUser?.fullName || ''}`}>
        {inspectUser && (() => {
          const atts = (state.attempts || []).filter((a) => a.userKey === inspectUser.userKey);
          const avg = atts.length ? Math.round(atts.reduce((s, a) => s + a.pct, 0) / atts.length) : 0;
          return (
            <div className="space-y-3 text-xs font-bold">
              <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-[#0d181c] space-y-1.5">
                <div>الاسم الكامل: <strong className="text-kh-accent">{inspectUser.fullName}</strong></div>
                <div>اسم المستخدم: <strong className="font-latin">@{inspectUser.username}</strong> • الكود: <strong className="text-kh-gold font-latin">{inspectUser.studentId}</strong></div>
                <div>تاريخ التسجيل: {formatArabicDate(inspectUser.createdAt)} • الحالة: {inspectUser.suspended ? '⛔ مجمد' : '✅ نشط'}</div>
                <div>إجمالي المحاولات: <strong>{atts.length}</strong> • متوسط الدرجات: <strong className="text-kh-accent">{avg}%</strong></div>
              </div>
              {isSuperAdmin && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { const u = inspectUser; setInspectUser(null); setResetPwUser(u); setResetPwVal(''); }} className="px-3.5 py-2 rounded-xl bg-kh-accent text-[#0c171b] font-black">🔑 تغيير كلمة المرور</button>
                  <button type="button" onClick={() => { const u = inspectUser; setInspectUser(null); generateAdminRecoveryCode(u); }} className="px-3.5 py-2 rounded-xl bg-amber-500/20 text-kh-gold font-black">🔢 إنشاء رمز 6 أرقام جديد</button>
                  {inspectUser.role === 'student' && (
                    <button type="button" onClick={() => { const u = inspectUser; setInspectUser(null); openPromoteModal(u); }} className="px-3.5 py-2 rounded-xl bg-amber-500/20 text-kh-gold font-black">⬆️ ترقية لأدمن فرعي</button>
                  )}
                </div>
              )}
              {atts.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-black text-slate-300">آخر المحاولات:</div>
                  {atts.slice(0, 6).map((a) => (
                    <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14252c] flex justify-between">
                      <span className="truncate">{a.examTitle}</span>
                      <span className="font-latin text-kh-accent shrink-0">{a.pct}% ({a.correct}/{a.total})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Modal 2: Promote Student to Sub-Admin (Requires 3-char English username + Permissions) */}
      <Modal open={Boolean(promoteModal)} onClose={() => setPromoteModal(null)} title={`⬆️ ترقية إلى أدمن فرعي — ${promoteModal?.fullName || ''}`}>
        {promoteModal && (
          <form onSubmit={confirmPromoteToSubAdmin} className="space-y-4 text-xs">
            <div>
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs font-bold text-emerald-400">سيتم الترقية بنفس اسم المستخدم الحالي: <strong className="font-latin">@{promoteModal?.username}</strong> (بدون الحاجة لتسجيل خروج)</div>
            </div>
            <div className="space-y-1.5">
              <div className="font-black text-kh-gold">الصلاحيات الممنوحة:</div>
              {PERM_LABELS.map((p) => (
                <label key={p.key} className="flex items-center gap-2 font-bold cursor-pointer">
                  <input type="checkbox" checked={Boolean(promotePerms[p.key])} onChange={(e) => setPromotePerms((prev) => ({ ...prev, [p.key]: e.target.checked }))} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="font-black text-kh-accent">المواد المسموح له بإدارتها:</div>
              {activeTermSubjects.map((s) => (
                <label key={s.id} className="flex items-center gap-2 font-bold cursor-pointer">
                  <input type="checkbox" checked={promoteSubs.includes(s.id)} onChange={(e) => setPromoteSubs((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))} />
                  <span>{s.name}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">تأكيد الترقية وحفظ اسم المستخدم الثلاثي ✓</button>
          </form>
        )}
      </Modal>

      {/* Modal 3: Edit Existing Sub-Admin Permissions */}
      <Modal open={Boolean(permsUser)} onClose={() => setPermsUser(null)} title={`🛡️ صلاحيات الأدمن الفرعي — ${permsUser?.fullName || ''}`}>
        {permsUser && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="font-black text-kh-accent">الصلاحيات الممنوحة:</div>
              {PERM_LABELS.map((p) => (
                <label key={p.key} className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(permsUser.permissions?.[p.key])}
                    onChange={(e) => setPermsUser((prev) => ({ ...prev, permissions: { ...(prev.permissions || {}), [p.key]: e.target.checked } }))}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <div className="space-y-2">
              <div className="font-black text-kh-gold">المواد المسموح له بإدارتها (الترم النشط):</div>
              {activeTermSubjects.map((s) => (
                <label key={s.id} className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(permsUser.allowedSubjects || []).includes(s.id)}
                    onChange={(e) => setPermsUser((prev) => {
                      const cur = prev.allowedSubjects || [];
                      return { ...prev, allowedSubjects: e.target.checked ? [...cur, s.id] : cur.filter((x) => x !== s.id) };
                    })}
                  />
                  <span>{s.name}</span>
                </label>
              ))}
            </div>
            <button type="button" onClick={savePerms} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">حفظ الصلاحيات ✓</button>
          </div>
        )}
      </Modal>

      {/* Modal 4a: Generated 6-Digit Recovery Code for Student/Sub-Admin */}
      <Modal open={Boolean(genCodeModal)} onClose={() => setGenCodeModal(null)} title={`🔢 رمز الاستعادة السداسي — ${genCodeModal?.fullName || ''}`}>
        {genCodeModal && (
          <div className="space-y-4 text-center text-xs">
            <p className="font-bold text-slate-400">
              أرسل هذا الرمز إلى <strong>{genCodeModal.fullName}</strong> (<span className="font-latin">@{genCodeModal.username}</span>) ليتمكن من تغيير أو استعادة كلمة مروره فوراً:
            </p>
            <div className="p-4 rounded-2xl bg-kh-accent/15 border border-kh-accent/40 text-3xl font-black font-latin tracking-widest text-kh-accent">
              {genCodeModal.code}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(genCodeModal.code).catch(() => {});
                showToast('تم نسخ الرمز السداسي ✓', 'success');
              }}
              className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black"
            >
              📋 نسخ الرمز لإرساله للمستخدم
            </button>
          </div>
        )}
      </Modal>

      {/* Modal 4: Reset Password */}
      <Modal open={Boolean(resetPwUser)} onClose={() => setResetPwUser(null)} title={`🔑 تغيير كلمة المرور — ${resetPwUser?.fullName || ''}`}>
        <form onSubmit={saveResetPw} className="space-y-3">
          <input type="text" dir="ltr" value={resetPwVal} onChange={(e) => setResetPwVal(e.target.value)} required placeholder="كلمة المرور الجديدة (6+ حروف إنجليزية وأرقام)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin font-bold" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">حفظ كلمة المرور الجديدة ✓</button>
        </form>
      </Modal>
    </div>
  );
}
