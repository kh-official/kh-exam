import React, { useState, useEffect } from 'react';
import { useApp } from './context/AppContext';
import { getUpcomingHolidayNeedingPrompt } from './utils/scheduleHelpers';
import { broadcastLiveSignal } from './services/dataService';
import Sidebar from './components/layout/Sidebar';
import Header from './components/layout/Header';
import BottomNav from './components/layout/BottomNav';
import NotifDrawer from './components/layout/NotifDrawer';
import InstallPwaBar from './components/common/InstallPwaBar';
import Modal from './components/common/Modal';
import { STUDENT_GROUP_OPTIONS, SECTION_NUMBERS } from './utils/scheduleHelpers';
import AuthPage from './pages/AuthPage';
import HomePage from './pages/HomePage';
import SchedulesPage from './pages/SchedulesPage';
import SubjectPage from './pages/SubjectPage';
import LessonReaderPage from './pages/LessonReaderPage';
import ExamRunnerPage from './pages/ExamRunnerPage';
import LeaderboardPage from './pages/LeaderboardPage';
import ChatPage from './pages/ChatPage';
import ProfilePage from './pages/ProfilePage';
import AdminLayout from './pages/admin/AdminLayout';

export default function App() {
  const { state, bootReady, updateState, currentUser, currentUserKey, isAdmin, isSuperAdmin, activeTerm, view, toast, showToast, logout } = useApp();
  const [pickGroup, setPickGroup] = useState('A');
  const [pickSection, setPickSection] = useState('1');
  const [pickTrack, setPickTrack] = useState('accounting');
  const [handledReqIds, setHandledReqIds] = useState({});
  const [dismissedHolIds, setDismissedHolIds] = useState({});
  const [holPromptEnd, setHolPromptEnd] = useState('');

  const needsTrackInModal = Boolean(
    activeTerm?.hasTracks && (
      activeTerm.id === 'y3t1' || !currentUser?.track || currentUser.track === 'general'
    )
  );

  const needsTermSection = Boolean(
    currentUser &&
    currentUser.role === 'student' &&
    activeTerm?.id &&
    !currentUser.termSections?.[activeTerm.id]
  );

  const pendingAdminReq = (
    currentUser?.role === 'super_admin' &&
    state.config?.adminSecurity?.pendingApproval?.status === 'pending' &&
    !handledReqIds[state.config.adminSecurity.pendingApproval.id] &&
    (Date.now() - new Date(state.config.adminSecurity.pendingApproval.createdAt).getTime() < 5 * 60 * 1000)
  ) ? state.config.adminSecurity.pendingApproval : null;

  const respondAdminReq = async (decision) => {
    if (!pendingAdminReq) return;
    setHandledReqIds((prev) => ({ ...prev, [pendingAdminReq.id]: true }));
    const reqId = pendingAdminReq.id;
    updateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        adminSecurity: {
          ...(prev.config?.adminSecurity || {}),
          pendingApproval: { ...pendingAdminReq, status: decision }
        }
      }
    }), { immediate: true });
    broadcastLiveSignal('admin_approval_res', { reqId, status: decision });
    showToast(decision === 'approved' ? 'تمت الموافقة والسماح بالدخول ✓' : 'تم رفض طلب الدخول وإيقافه ⛔', decision === 'approved' ? 'success' : 'warning');
  };

  // Proactive Admin Prompt 0–2 days before an upcoming official holiday
  const todayIsoLocal = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const upcomingHolidayPrompt = (currentUser?.role === 'super_admin' && activeTerm?.id)
    ? (() => {
        const h = getUpcomingHolidayNeedingPrompt(state.academicAgenda?.[activeTerm.id], todayIsoLocal);
        return h && !dismissedHolIds[h.id] ? h : null;
      })()
    : null;

  const confirmUpcomingHolidayRange = (endDateStr) => {
    if (!upcomingHolidayPrompt || !activeTerm?.id) return;
    const curAg = state.academicAgenda?.[activeTerm.id] || {};
    const finalEnd = endDateStr && endDateStr >= upcomingHolidayPrompt.date ? endDateStr : '';
    const nextHolidays = (curAg.holidays || []).map((h) =>
      h.id === upcomingHolidayPrompt.id ? { ...h, endDate: finalEnd, rangeConfirmed: true } : h
    );
    const nextAgenda = { ...curAg, holidays: nextHolidays, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: nextAgenda }
    }), { immediate: true });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: nextAgenda });
    setDismissedHolIds((prev) => ({ ...prev, [upcomingHolidayPrompt.id]: true }));
    setHolPromptEnd('');
    showToast(`تم تأكيد فترة إجازة «${upcomingHolidayPrompt.name}» وإيقاف محاضراتها للطلاب لحظياً ✓`, 'success');
  };

  const saveTermSection = (e) => {
    e.preventDefault();
    if (!currentUserKey || !activeTerm?.id) return;
    updateState((prev) => {
      const u = prev.users[currentUserKey];
      if (!u) return prev;
      return {
        ...prev,
        users: {
          ...prev.users,
          [currentUserKey]: {
            ...u,
            track: needsTrackInModal ? pickTrack : (u.track || 'general'),
            termSections: { ...(u.termSections || {}), [activeTerm.id]: { group: pickGroup, section: pickSection } }
          }
        }
      };
    });
    showToast(`تم حفظ مجموعتك (مجموعة ${pickGroup} — سكشن ${pickSection}) لهذا الترم ✓`, 'success');
  };

  // V5.5.3 Live Scheduled Maintenance Engine (auto-switches without page reload)
  const [maintTick, setMaintTick] = useState(() => Date.now());
  const maintSched = state.config?.maintenanceSchedule || null;
  useEffect(() => {
    if (!maintSched?.startAt) return;
    setMaintTick(Date.now());
    const id = setInterval(() => setMaintTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, [maintSched?.startAt, maintSched?.endAt]);

  const schedStartMs = maintSched?.startAt ? new Date(maintSched.startAt).getTime() : NaN;
  const schedEndMs = maintSched?.endAt ? new Date(maintSched.endAt).getTime() : NaN;
  const isSchedMaintActive = Number.isFinite(schedStartMs) && maintTick >= schedStartMs && (!Number.isFinite(schedEndMs) || maintTick < schedEndMs);
  const upcomingMaintMins = (Number.isFinite(schedStartMs) && maintTick < schedStartMs && (schedStartMs - maintTick) <= 3600000)
    ? Math.max(1, Math.ceil((schedStartMs - maintTick) / 60000))
    : 0;
  const effectiveMaintOn = Boolean(state.config?.maintenanceMode) || isSchedMaintActive;
  const effectiveMaintLockSub = Boolean(state.config?.maintenanceLockSubAdmins) || Boolean(maintSched?.lockSubAdmins);
  const lowerCurKey = currentUser?.userKey ? String(currentUser.userKey).toLowerCase() : '';
  const isQaSandboxUser = Boolean(lowerCurKey && Array.isArray(state.config?.qaSandboxUsers) && state.config.qaSandboxUsers.map((k) => String(k).toLowerCase()).includes(lowerCurKey));
  const isExemptFromMaint = Boolean(isQaSandboxUser || (currentUser?.role === 'student' && lowerCurKey && Array.isArray(state.config?.maintenanceExemptUsers) && state.config.maintenanceExemptUsers.map((k) => String(k).toLowerCase()).includes(lowerCurKey)));
  const blockedByMaint = effectiveMaintOn && !isExemptFromMaint && (!isAdmin || (effectiveMaintLockSub && !isSuperAdmin));

  return (
    <>
      {!bootReady ? (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#0b161a] text-white gap-4">
          <div className="w-11 h-11 rounded-full border-4 border-kh-accent/30 border-t-kh-accent animate-spin" />
          <div className="text-sm font-black tracking-wide text-slate-300">KH EXAM — جاري التحميل...</div>
        </div>
      ) : !currentUser ? (
        <AuthPage />
      ) : currentUser?.suspended && currentUser.role !== 'super_admin' ? (
        <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-[#081115] via-[#1c0f15] to-[#081115] text-white">
          <div className="glass-card rounded-3xl p-8 max-w-md w-full text-center space-y-4 border border-rose-500/45">
            <div className="text-5xl">🚫</div>
            <h1 className="text-2xl font-black text-rose-400">تم تجميد حسابك مؤقتاً</h1>
            <p className="text-xs font-bold text-slate-300 leading-relaxed">
              تم إيقاف وصول حسابك ({currentUser.fullName}) بواسطة إدارة منصة KH EXAM. يرجى التواصل مع الإدارة للمراجعة.
            </p>
            {state.config?.whatsappAdminUrl && (
              <a
                href={state.config.whatsappAdminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black transition"
              >
                💬 التواصل مع الأدمن عبر واتساب
              </a>
            )}
            <button type="button" onClick={logout} className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black">تسجيل الخروج</button>
          </div>
        </div>
      ) : blockedByMaint ? (
        <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-[#081115] via-[#0e1d23] to-[#081115] text-white">
          <div className="glass-card glass-glow rounded-3xl p-8 max-w-md w-full text-center space-y-4">
            <div className="text-5xl">🚧</div>
            <h1 className="text-2xl font-black text-kh-gold">المنصة في وضع الصيانة والتحديث</h1>
            <p className="text-xs font-bold text-slate-300 leading-relaxed">
              {state.config?.maintenanceReason || `نقوم حالياً بتحديث ${state.config?.platformName || 'KH EXAM'} وإضافة محتوى جديد لضمان أفضل تجربة لك. سنعود خلال دقائق!`}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button type="button" onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">تحديث الصفحة ↻</button>
              <button type="button" onClick={logout} className="px-4 py-2 rounded-xl bg-rose-500/20 text-rose-400 text-xs font-black">تسجيل الخروج</button>
            </div>
          </div>
        </div>
      ) : view === 'lesson' ? (
        <LessonReaderPage />
      ) : (
        <div className="min-h-screen flex bg-slate-50 dark:bg-kh-bg text-slate-900 dark:text-slate-100">
          <Sidebar />
          <div className="flex-1 flex flex-col min-w-0">
            {effectiveMaintOn && isAdmin && (
              <div className="bg-rose-600 text-white px-4 py-1.5 text-center text-xs font-black">
                {effectiveMaintLockSub ? '🚧 وضع الصيانة مفعّل حالياً (مغلقة عن الطلاب والأدمن الفرعيين — مفتوحة لـ KH فقط)' : '🚧 وضع الصيانة مفعّل حالياً (المنصة مغلقة عن الطلاب ومفتوحة للإدارة فقط)'}
              </div>
            )}
            {!effectiveMaintOn && upcomingMaintMins > 0 && (
              <div className="bg-amber-500/90 text-[#0c171b] px-4 py-1.5 text-center text-xs font-black">
                ⏰ تنبيه صيانة مجدولة: ستدخل المنصة وضع الصيانة تلقائياً خلال {upcomingMaintMins} دقيقة — يرجى إنهاء امتحانك قبل الموعد.
              </div>
            )}
            {state.config?.urgentBanner && (
              <div className="bg-amber-500 text-[#0c171b] px-4 py-2 text-center text-xs font-black">
                📢 {state.config.urgentBanner}
              </div>
            )}
            <Header />
            <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-8">
              {view === 'home' && <HomePage />}
              {view === 'schedules' && <SchedulesPage />}
              {view === 'subject' && <SubjectPage />}
              {view === 'exam' && <ExamRunnerPage />}
              {view === 'leaderboard' && <LeaderboardPage />}
              {view === 'chat' && <ChatPage />}
              {view === 'profile' && <ProfilePage />}
              {view === 'admin' && <AdminLayout />}
            </main>
            <footer className="hidden lg:flex items-center justify-between px-6 py-3 border-t border-slate-200 dark:border-[#1c3037] text-[11px] font-bold text-slate-400">
              <span>{state.config?.texts?.footerBrand || state.config?.platformName || 'KH EXAM'}</span>
              <span>{state.config?.texts?.footerCopyright || '© KH'}</span>
            </footer>
            <BottomNav />
          </div>
          <NotifDrawer />
        </div>
      )}

      {/* Automatic Term-Start Prompt: asks student for Group (A/B) & Section (1-20) on any new term */}
      <Modal open={needsTermSection} onClose={() => {}} title={`🎓 حدد مجموعتك والسكشن — ${activeTerm?.title || ''}`}>
        <form onSubmit={saveTermSection} className="space-y-4 text-xs">
          <p className="font-bold text-slate-400">
            لكي يظهر لك جدول محاضراتك وسكاشنك الخاصة بك فقط بدقة في هذا الترم (ويمكنك تعديلها في أي وقت من ملفك الشخصي):
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-black text-kh-accent mb-1">المجموعة</label>
              <select value={pickGroup} onChange={(e) => setPickGroup(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 font-bold">
                {STUDENT_GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-black text-kh-gold mb-1">رقم السكشن</label>
              <select value={pickSection} onChange={(e) => setPickSection(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                {SECTION_NUMBERS.map((n) => <option key={n} value={n}>سكشن {n}</option>)}
              </select>
            </div>
          </div>
          {needsTrackInModal && (
            <div>
              <label className="block font-black text-emerald-400 mb-1">🎓 اختر تخصصك (يستمر معك في الفرقة الثالثة والرابعة)</label>
              <select value={pickTrack} onChange={(e) => setPickTrack(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-emerald-500/40 font-bold">
                <option value="accounting">تخصص محاسبة</option>
                <option value="management">تخصص إدارة أعمال</option>
              </select>
            </div>
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black">حفظ وعرض جدولي الخاص ✓</button>
        </form>
      </Modal>


      {/* Step 3(b): Global Trusted Device Approval Popup for Super Admin KH */}
      <Modal open={Boolean(pendingAdminReq)} onClose={() => {}} title="🛡️ طلب دخول جديد لحساب الأدمن (KH)">
        {pendingAdminReq && (
          <div className="space-y-4 text-center text-xs">
            <div className="text-4xl">📱</div>
            <p className="font-bold text-slate-300 leading-relaxed">
              هناك محاولة دخول الآن لحساب الأدمن الرئيسي <strong>KH</strong> من جهاز آخر بعد اجتياز كلمة المرور والرمز السداسي:
            </p>
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 font-black text-kh-gold">
              {pendingAdminReq.device}
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button type="button" onClick={() => respondAdminReq('approved')} className="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black">
                ✅ موافقة والسماح بالدخول
              </button>
              <button type="button" onClick={() => respondAdminReq('rejected')} className="py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black">
                ⛔ رفض الطلب
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Proactive Admin Prompt: Confirm Upcoming Official Holiday Duration */}
      <Modal
        open={Boolean(upcomingHolidayPrompt && !pendingAdminReq)}
        onClose={() => upcomingHolidayPrompt && setDismissedHolIds((prev) => ({ ...prev, [upcomingHolidayPrompt.id]: true }))}
        title="🌴 تذكير ذكي: إجازة رسمية قريبة"
      >
        {upcomingHolidayPrompt && (
          <div className="space-y-3.5 text-xs">
            <p className="font-bold text-slate-300 leading-relaxed">
              إجازة <strong className="text-emerald-400">«{upcomingHolidayPrompt.name}»</strong> تبدأ بتاريخ{' '}
              <strong className="font-latin text-kh-gold">{upcomingHolidayPrompt.date}</strong>{' '}
              ({upcomingHolidayPrompt.diffDays === 0 ? 'اليوم' : upcomingHolidayPrompt.diffDays === 1 ? 'غداً' : 'بعد غد'}).
              الجامعة أعلنتها كام يوم؟ حدد تاريخ النهاية لإيقاف محاضرات الأيام دي تلقائياً للطلاب:
            </p>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((days) => {
                const [y, m, d] = upcomingHolidayPrompt.date.split('-').map(Number);
                const endDt = new Date(y, m - 1, d + (days - 1));
                const endIso = `${endDt.getFullYear()}-${String(endDt.getMonth() + 1).padStart(2, '0')}-${String(endDt.getDate()).padStart(2, '0')}`;
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => confirmUpcomingHolidayRange(days === 1 ? '' : endIso)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/35 font-black"
                  >
                    {days === 1 ? 'يوم واحد فقط' : `${days} أيام (حتى ${endIso})`}
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-[#213840] flex items-end gap-2">
              <div className="flex-1">
                <label className="block font-black text-slate-400 mb-1">أو حدد تاريخ النهاية يدوياً (إلى تاريخ):</label>
                <input
                  type="date"
                  min={upcomingHolidayPrompt.date}
                  value={holPromptEnd}
                  onChange={(e) => setHolPromptEnd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold"
                />
              </div>
              <button
                type="button"
                onClick={() => confirmUpcomingHolidayRange(holPromptEnd)}
                className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] font-black"
              >
                حفظ ✓
              </button>
            </div>
          </div>
        )}
      </Modal>

      <InstallPwaBar />

      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] px-4 py-2.5 rounded-2xl bg-[#0e1b20] text-white border border-kh-accent/50 shadow-2xl text-xs font-black animate-fade">
          {toast.message}
        </div>
      )}
    </>
  );
}
