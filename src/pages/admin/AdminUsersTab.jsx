import { broadcastLiveSignal, purgeUserFromStateObj, purgeUserFromAutoBackup, deleteUserDataFromSupabase, nextUniqueStudentId } from '../../services/dataService';
import React, { useState } from 'react';
import { UserPlus, Ban, CheckCircle2, Eye, Shield, KeyRound, Trash2, ArrowUpCircle, ArrowDownCircle, Construction, UserCheck, UserX, Pencil, Smartphone } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { sha256, gen6DigitCode, validateFullName, validateUsername, validateSubAdminUsername, checkPasswordStrength } from '../../utils/crypto';
import { formatArabicDate } from '../../utils/formatters';
import { STUDENT_GROUP_OPTIONS, SECTION_NUMBERS } from '../../utils/scheduleHelpers';

const PERM_LABELS = [
  { key: 'manage_exams', label: 'إدارة وإنشاء الامتحانات والشروحات' },
  { key: 'publish_exams', label: 'السماح بنشر/إخفاء الشروحات والامتحانات بعد الرفع' },
  { key: 'manage_schedules', label: 'إدارة الجداول الجامعية وخطة اليوم' },
  { key: 'manage_academic', label: 'إدارة فصول المواد المسموح بها فقط' },
];

function formatDateTime12h(dtStr = '') {
  if (!dtStr) return '';
  const dt = new Date(dtStr);
  if (Number.isNaN(dt.getTime())) return dtStr.replace('T', ' ');
  const y = dt.getFullYear(), m = String(dt.getMonth() + 1).padStart(2, '0'), d = String(dt.getDate()).padStart(2, '0');
  let h = dt.getHours();
  const min = String(dt.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'م' : 'ص';
  h = h % 12 || 12;
  return `${y}-${m}-${d} • ${h}:${min} ${ampm}`;
}

export default function AdminUsersTab() {
  const { state, updateState, isSuperAdmin, activeTerm, activeTermSubjects, addNotification, showToast } = useApp();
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
  const [renameUser, setRenameUser] = useState(null);
  const [renameVal, setRenameVal] = useState('');
  const [resetPwVal, setResetPwVal] = useState('');
  const [genCodeModal, setGenCodeModal] = useState(null);

  // Promote Student -> Sub-Admin Modal (with mandatory 3-char English username + permissions)
  const [promoteModal, setPromoteModal] = useState(null);
  const [promoteNewUsername, setPromoteNewUsername] = useState('');
  const [promotePerms, setPromotePerms] = useState({ manage_exams: true });
  const [promoteSubs, setPromoteSubs] = useState([]);

  const regOpen = state.config?.registrationOpen !== false;
  const maintenanceMode = Boolean(state.config?.maintenanceMode);
  const maintenanceLockSubAdmins = Boolean(state.config?.maintenanceLockSubAdmins);
  const maintSched = state.config?.maintenanceSchedule || null;
  const [mSchedStart, setMSchedStart] = useState(maintSched?.startAt || '');
  const [mSchedEnd, setMSchedEnd] = useState(maintSched?.endAt || '');
  const [mSchedLockSub, setMSchedLockSub] = useState(Boolean(maintSched?.lockSubAdmins));
  const [mSchedNotify, setMSchedNotify] = useState(true);
  // V5.6 Maintenance Reason + Multi-Select Exempt Students Whitelist
  const MAINT_REASONS = [
    'تحديث جديد للمنصة وإضافة ميزات',
    'إضافة شروحات وامتحانات جديدة',
    'صيانة تقنية سريعة وتحسين الأداء',
    'مراجعة وتنظيم الجداول والبيانات'
  ];
  const [mReason, setMReason] = useState(state.config?.maintenanceReason || MAINT_REASONS[0]);
  const [exemptQuery, setExemptQuery] = useState('');
  const exemptUsers = Array.isArray(state.config?.maintenanceExemptUsers) ? state.config.maintenanceExemptUsers : [];

  const saveMaintReason = (nextReason) => {
    setMReason(nextReason);
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, maintenanceReason: nextReason }
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { maintenanceReason: nextReason });
  };

  const updateExemptUsers = (nextList, toastMsg = '') => {
    const clean = Array.from(new Set(nextList));
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, maintenanceExemptUsers: clean }
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { maintenanceExemptUsers: clean });
    if (toastMsg) showToast(toastMsg, 'success');
  };

  const saveMaintenanceSchedule = (e) => {
    e.preventDefault();
    if (!mSchedStart) return showToast('اختر تاريخ ووقت بداية الصيانة أولاً', 'warning');
    if (mSchedEnd && mSchedEnd <= mSchedStart) return showToast('وقت الانتهاء يجب أن يكون بعد وقت البداية', 'warning');
    const sched = { startAt: mSchedStart, endAt: mSchedEnd || '', lockSubAdmins: mSchedLockSub };
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, maintenanceSchedule: sched },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: `جدولة وضع الصيانة (${mSchedStart.replace('T', ' ')})`, createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { maintenanceSchedule: sched });
    if (mSchedNotify) {
      addNotification({
        title: '⏰ تنبيه: صيانة مجدولة للمنصة',
        allowDuringMaintenance: true,
        message: `ستدخل منصة KH EXAM وضع الصيانة والتحديث (${formatDateTime12h(mSchedStart)})${mSchedEnd ? ` حتى (${formatDateTime12h(mSchedEnd)})` : ''}. يرجى إنهاء امتحاناتكم قبل هذا الموعد.`
      });
    }
    showToast('تمت جدولة وضع الصيانة بنجاح ⏰✓', 'success');
  };

  const clearMaintenanceSchedule = () => {
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, maintenanceSchedule: null },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: 'إلغاء جدولة وضع الصيانة', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { maintenanceSchedule: null });
    setMSchedStart(''); setMSchedEnd('');
    showToast('تم إلغاء جدولة وضع الصيانة ✓', 'info');
  };

  const subAdminPublishGlobalLocked = Boolean(state.config?.subAdminPublishGlobalLocked);
  const toggleGlobalSubAdminPublishLock = () => {
    const nextVal = !subAdminPublishGlobalLocked;
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, subAdminPublishGlobalLocked: nextVal },
      // V5.9: When re-enabling global publish, also clear explicit per-item locks so all items follow permissions seamlessly
      exams: nextVal ? prev.exams : (prev.exams || []).map((e) => (e.subAdminPublishLocked ? { ...e, subAdminPublishLocked: false, allowSubAdminPublish: true } : e)),
      lessons: nextVal ? prev.lessons : (prev.lessons || []).map((l) => (l.subAdminPublishLocked ? { ...l, subAdminPublishLocked: false, allowSubAdminPublish: true } : l)),
      auditLogs: [{ id: Date.now(), actor: 'KH', action: nextVal ? 'إيقاف النشر لجميع الأدمن الفرعيين دفعة واحدة' : 'إعادة فتح النشر للأدمن الفرعيين', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { subAdminPublishGlobalLocked: nextVal });
    if (!nextVal) broadcastLiveSignal('state_rev', { rev: Date.now() });
    showToast(nextVal ? '🔒 تم إيقاف النشر والإخفاء عن جميع الأدمن الفرعيين وعلى كل العناصر فوراً ✓' : '🔓 تم إعادة فتح النشر للكل (كل أدمن فرعي ينشر حسب صلاحية حسابه) ✓', nextVal ? 'warning' : 'success');
  };

  const toggleMaintenanceLockSubAdmins = () => {
    const nextVal = !maintenanceLockSubAdmins;
    setMSchedLockSub(nextVal);
    updateState((prev) => {
      const nextSched = prev.config?.maintenanceSchedule ? { ...prev.config.maintenanceSchedule, lockSubAdmins: nextVal } : prev.config?.maintenanceSchedule;
      return {
        ...prev,
        config: { ...prev.config, maintenanceLockSubAdmins: nextVal, maintenanceSchedule: nextSched },
        auditLogs: [{ id: Date.now(), actor: 'KH', action: nextVal ? 'قفل المنصة على الأدمن الفرعيين أثناء الصيانة' : 'السماح للأدمن الفرعيين بالدخول أثناء الصيانة', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
      };
    }, { immediate: true });
    const nextSchedBroadcast = state.config?.maintenanceSchedule ? { ...state.config.maintenanceSchedule, lockSubAdmins: nextVal } : undefined;
    broadcastLiveSignal('config_patch', nextSchedBroadcast ? { maintenanceLockSubAdmins: nextVal, maintenanceSchedule: nextSchedBroadcast } : { maintenanceLockSubAdmins: nextVal });
    showToast(nextVal ? '🔒 تم قفل المنصة على الأدمن الفرعيين أيضاً أثناء الصيانة (يدوي ومجدول)' : '🔓 تم السماح للأدمن الفرعيين بالدخول أثناء الصيانة (يدوي ومجدول)', 'info');
  };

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

  const saveAdminRename = async (e) => {
    e.preventDefault();
    if (!renameUser) return;
    const clean = renameVal.trim().replace(/\s+/g, ' ');
    if (clean.length < 3) return showToast('أدخل الاسم الجديد بشكل صحيح', 'error');
    const ok = await updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [renameUser.userKey]: { ...prev.users[renameUser.userKey], fullName: clean } },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: `تعديل اسم ${renameUser.fullName} إلى ${clean}`, createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('user_rename', { userKey: renameUser.userKey, fullName: clean });
    setRenameUser(null);
    setRenameVal('');
    showToast(ok ? `تم تعديل الاسم إلى «${clean}» بنجاح ✓` : 'تم التعديل محلياً — تأكد من الإنترنت', ok ? 'success' : 'warning');
  };

  const unlockUserDevice = async (u) => {
    if (!window.confirm(`فك قفل الجهاز المرتبط بحساب «${u.fullName}» للسماح بإنشاء حساب آخر من نفس الجهاز؟`)) return;
    const ok = await updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [u.userKey]: { ...prev.users[u.userKey], deviceId: '', deviceUnlockedByAdmin: true } },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: `فك قفل جهاز ${u.fullName}`, createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('user_unlock_device', { userKey: u.userKey });
    showToast(ok ? `تم فك قفل الجهاز لـ ${u.fullName} وإرسال التحديث فورياً ✓` : 'تم التعديل محلياً — تأكد من الإنترنت', ok ? 'success' : 'warning');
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
        <div className="space-y-4">
          <div className="glass-card rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-3 border border-slate-200 dark:border-[#243d46]">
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

          <div className="glass-card rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-3 border border-purple-500/35">
            <div>
              <div className="font-black text-sm">🛡️ المفتاح الرئيسي لنشر الأدمن الفرعيين (الكل دفعة واحدة)</div>
              <div className="text-[11px] font-bold text-slate-400 mt-0.5">
                {subAdminPublishGlobalLocked ? 'النشر والإخفاء موقوف حالياً عن جميع الأدمن الفرعيين فوراً (يرفعون مسودات فقط)' : 'الأدمن الفرعيون ينشرون حسب صلاحياتهم الفردية وأذونات كل عنصر'}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleGlobalSubAdminPublishLock}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black transition shrink-0 ${
                subAdminPublishGlobalLocked ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
              }`}
            >
              {subAdminPublishGlobalLocked ? '🔒 نشر الفرعيين: موقوف للكل' : '🔓 نشر الفرعيين: مسموح'}
            </button>
          </div>

          <div className="glass-card rounded-3xl p-5 space-y-3 border border-amber-500/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
            <div className="pt-2.5 border-t border-slate-200 dark:border-[#213840] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-300">
                {maintenanceLockSubAdmins ? '🔒 أثناء الصيانة: مقفولة على الطلاب والأدمن الفرعيين معاً (مفتوحة لـ KH فقط)' : '🔓 أثناء الصيانة: مقفولة على الطلاب فقط (الأدمن الفرعيون يدخلون عادي)'}
              </span>
              <button
                type="button"
                onClick={toggleMaintenanceLockSubAdmins}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition border ${
                  maintenanceLockSubAdmins
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-200/70 dark:bg-[#192d35] text-slate-300 border-slate-300 dark:border-[#243d46]'
                }`}
              >
                {maintenanceLockSubAdmins ? '🔒 قفل على الفرعيين: مفعّل' : '🔓 السماح للفرعيين: مفعّل'}
              </button>
            </div>

            {/* V5.5.3 Scheduled Maintenance Mode */}
            <form onSubmit={saveMaintenanceSchedule} className="pt-2.5 border-t border-slate-200 dark:border-[#213840] space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-kh-gold">⏰ جدولة وضع الصيانة تلقائياً</span>
                {maintSched?.startAt && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-kh-gold text-[10px] font-black font-latin">
                    مجدولة: {formatDateTime12h(maintSched.startAt)}{maintSched.endAt ? ` ← ${formatDateTime12h(maintSched.endAt)}` : ''}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 mb-0.5">بداية الصيانة (تاريخ ووقت)</label>
                  <input type="datetime-local" value={mSchedStart} onChange={(e) => setMSchedStart(e.target.value)} required className="w-full px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/35 font-bold text-[11px]" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 mb-0.5">نهاية الصيانة تلقائياً (اختياري)</label>
                  <input type="datetime-local" value={mSchedEnd} min={mSchedStart || undefined} onChange={(e) => setMSchedEnd(e.target.value)} className="w-full px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold text-[11px]" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={mSchedLockSub} onChange={(e) => setMSchedLockSub(e.target.checked)} className="accent-rose-500" />
                  <span>🔒 قفل المنصة على الأدمن الفرعيين أيضاً وقت الجدولة</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={mSchedNotify} onChange={(e) => setMSchedNotify(e.target.checked)} className="accent-kh-accent" />
                  <span>🔔 إرسال إشعار تنبيهي للطلاب</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-[#0c171b] text-[11px] font-black">⏰ حفظ الجدولة</button>
                {maintSched?.startAt && (
                  <button type="button" onClick={clearMaintenanceSchedule} className="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 text-[11px] font-black">✕ إلغاء الجدولة</button>
                )}
              </div>
            </form>

            {/* V5.6 Maintenance Reason + Multi-Select Exempt Students */}
            <div className="pt-2.5 border-t border-slate-200 dark:border-[#213840] space-y-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-black text-slate-400 mb-1">📝 سبب الصيانة الذي يظهر للطلاب (الفورية والمجدولة)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={MAINT_REASONS.includes(mReason) ? mReason : '__custom__'}
                    onChange={(e) => { if (e.target.value !== '__custom__') saveMaintReason(e.target.value); }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold text-[11px]"
                  >
                    {MAINT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    <option value="__custom__">سبب مخصص...</option>
                  </select>
                  <input
                    value={mReason}
                    onChange={(e) => setMReason(e.target.value)}
                    onBlur={() => saveMaintReason(mReason.trim())}
                    placeholder="اكتب سبباً مخصصاً للصيانة..."
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold text-[11px]"
                  />
                </div>
              </div>

              {(() => {
                const allStu = Object.values(state.users || {}).filter((u) => u.role === 'student');
                const q = exemptQuery.trim().toLowerCase();
                const shownStu = !q ? allStu : allStu.filter((u) =>
                  (u.fullName || '').toLowerCase().includes(q) ||
                  (u.userKey || '').toLowerCase().includes(q) ||
                  (u.studentId || '').toLowerCase().includes(q)
                );
                return (
                  <div className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-emerald-500/25">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-emerald-400">✅ طلاب مستثنون من الصيانة (يذاكرون عادي): {exemptUsers.length}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateExemptUsers([...exemptUsers, ...shownStu.map((u) => u.userKey)], `تم تحديد ${shownStu.length} طالب للاستثناء ✓`)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-black"
                        >
                          تحديد الكل ({shownStu.length})
                        </button>
                        {exemptUsers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => updateExemptUsers([], 'تم مسح قائمة الطلاب المستثنين ✓')}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 text-[10px] font-black"
                          >
                            مسح التحديد
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      value={exemptQuery}
                      onChange={(e) => setExemptQuery(e.target.value)}
                      placeholder="🔍 ابحث بالاسم أو @username أو كود ST-xxx لاختيار أكثر من طالب..."
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#081014] border border-slate-200 dark:border-[#243d46] text-[11px] font-bold"
                    />
                    <div className="max-h-40 overflow-y-auto custom-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {shownStu.map((stu) => {
                        const checked = exemptUsers.includes(stu.userKey);
                        return (
                          <label
                            key={stu.userKey}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${checked ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300' : 'bg-white dark:bg-[#112026] border-slate-200 dark:border-[#213840] text-slate-300'}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked ? exemptUsers.filter((k) => k !== stu.userKey) : [...exemptUsers, stu.userKey];
                                updateExemptUsers(next);
                              }}
                              className="accent-emerald-500 shrink-0"
                            />
                            <span className="truncate">{stu.fullName} ({stu.studentId})</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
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
                  <button type="button" onClick={() => { setRenameUser(u); setRenameVal(u.fullName || ''); }} className="px-3 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-300 text-xs font-black inline-flex items-center gap-1">
                    <Pencil className="w-3.5 h-3.5" /><span>تعديل الاسم</span>
                  </button>
                  {isSuperAdmin && u.deviceId && (
                    <button type="button" onClick={() => unlockUserDevice(u)} className="px-3 py-1.5 rounded-xl bg-teal-500/15 text-teal-300 text-xs font-black inline-flex items-center gap-1" title="فك قفل الجهاز">
                      <Smartphone className="w-3.5 h-3.5" /><span>فك قفل الجهاز</span>
                    </button>
                  )}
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
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black text-slate-300">سجل جميع محاولات الامتحانات ({atts.length}):</div>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`حذف جميع محاولات امتحانات «${inspectUser.fullName}» (${atts.length} محاولة)؟`)) return;
                          const delMap = Object.fromEntries(atts.map((x) => [x.id, Date.now()]));
                          updateState((prev) => ({
                            ...prev,
                            deletedAttemptIds: { ...(prev.deletedAttemptIds || {}), ...delMap },
                            attempts: (prev.attempts || []).filter((x) => x.userKey !== inspectUser.userKey)
                          }), { immediate: true });
                          showToast(`تم حذف ${atts.length} محاولة من سجل الطالب والترتيب ✓`, 'info');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[10px] font-black"
                      >
                        🗑️ حذف كل محاولاته ({atts.length})
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll">
                    {atts.map((a) => (
                      <div key={a.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14252c] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-black">{a.examTitle}</div>
                          <div className="text-[10px] text-slate-400">{a.mode === 'study' ? '📖 مذاكرة' : '⏱️ محاكاة'} • {formatArabicDate(a.createdAt)}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-latin text-kh-accent">{a.pct}% ({a.correct}/{a.total})</span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              title="حذف هذه المحاولة"
                              onClick={() => {
                                if (!window.confirm(`حذف محاولة «${a.examTitle}»؟`)) return;
                                updateState((prev) => ({
                                  ...prev,
                                  deletedAttemptIds: { ...(prev.deletedAttemptIds || {}), [a.id]: Date.now() },
                                  attempts: (prev.attempts || []).filter((x) => x.id !== a.id)
                                }), { immediate: true });
                                showToast('تم حذف المحاولة من سجل الطالب والترتيب ✓', 'info');
                              }}
                              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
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
      {/* Modal: Admin Rename Any Student Account */}
      <Modal open={Boolean(renameUser)} onClose={() => setRenameUser(null)} title={`✏️ تعديل اسم الحساب — ${renameUser?.studentId || ''}`}>
        {renameUser && (
          <form onSubmit={saveAdminRename} className="space-y-3 text-xs">
            <div className="text-slate-400 font-bold">الاسم الحالي: <strong className="text-white">{renameUser.fullName}</strong> (<span className="font-latin">@{renameUser.username}</span>)</div>
            <input value={renameVal} onChange={(e) => setRenameVal(e.target.value)} required placeholder="اكتب الاسم الصحيح الجديد..." className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">حفظ الاسم الجديد ✓</button>
          </form>
        )}
      </Modal>

            <Modal open={Boolean(resetPwUser)} onClose={() => setResetPwUser(null)} title={`🔑 تغيير كلمة المرور — ${resetPwUser?.fullName || ''}`}>
        <form onSubmit={saveResetPw} className="space-y-3">
          <input type="text" dir="ltr" value={resetPwVal} onChange={(e) => setResetPwVal(e.target.value)} required placeholder="كلمة المرور الجديدة (6+ حروف إنجليزية وأرقام)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin font-bold" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">حفظ كلمة المرور الجديدة ✓</button>
        </form>
      </Modal>
    </div>
  );
}
