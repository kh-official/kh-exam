import React, { useState, useMemo } from 'react';
import { Eye, EyeOff, ShieldCheck, UserPlus, LogIn, KeyRound, Sparkles, CheckCircle2, AlertCircle, Fingerprint } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Modal from '../components/common/Modal';
import { sha256, gen6DigitCode, validateFullName, validateUsername, suggestUsernames, checkPasswordStrength, verifyWebAuthnBiometric } from '../utils/crypto';
import { STUDENT_GROUP_OPTIONS, SECTION_NUMBERS } from '../utils/scheduleHelpers';

export default function AuthPage() {
  const { state, updateState, activeTerm, login, showToast } = useApp();
  const [tab, setTab] = useState('login');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [track, setTrack] = useState('accounting');
  const [stuGroup, setStuGroup] = useState('A');
  const [stuSection, setStuSection] = useState('1');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [recoveryModal, setRecoveryModal] = useState(null);

  // Forgot Password via 6-Digit Recovery Code Modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [fUser, setFUser] = useState('');
  const [fCode, setFCode] = useState('');
  const [fNewPw, setFNewPw] = useState('');
  const [fNewPw2, setFNewPw2] = useState('');
  const [showFPw, setShowFPw] = useState(false);
  const [pinPromptUser, setPinPromptUser] = useState(null);
  const [pinInput, setPinInput] = useState('');
  const [subBioUser, setSubBioUser] = useState(null);
  const quickBioUserKey = typeof localStorage !== 'undefined' ? localStorage.getItem('kh_bio_quick_user') : null;
  const quickBioUser = quickBioUserKey && state.users?.[quickBioUserKey]?.role === 'student' && state.users?.[quickBioUserKey]?.biometricEnabled ? state.users[quickBioUserKey] : null;

  // Live username check & smart suggestions during student registration
  const cleanKey = username.trim().toLowerCase();
  const isValidStudentFormat = validateUsername(username);
  // Only check availability AFTER username passes the 4+ English chars rule (never reveal KH or 3-char admin accounts)
  const isUsernameTaken = tab === 'register' && isValidStudentFormat && Boolean(state.users?.[cleanKey]);
  const usernameSuggestions = useMemo(() => {
    if (!isUsernameTaken) return [];
    return suggestUsernames(username, state.users || {});
  }, [isUsernameTaken, username, state.users]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const key = username.trim().toLowerCase();
    if (!key) return showToast('أدخل اسم المستخدم أولاً', 'warning');

    const logKhAttempt = (status, note) => {
      const ua = navigator.userAgent || '';
      const isMob = /Android|iPhone|iPad|Mobile/i.test(ua);
      const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Linux/i.test(ua) ? 'Linux' : /Win/i.test(ua) ? 'Windows' : 'OS';
      const br = /Chrome/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : 'Browser';
      const entry = { date: new Date().toISOString(), device: `${isMob ? 'هاتف/تابلت' : 'كمبيوتر/لاب'} (${os} — ${br})`, note, status };
      updateState((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          adminSecurity: {
            ...(prev.config?.adminSecurity || {}),
            loginLogs: [entry, ...(prev.config?.adminSecurity?.loginLogs || [])].slice(0, 30)
          }
        }
      }));
    };

    if (tab === 'login') {
      const rec = state.users[key];
      const hash = await sha256(password);
      if (!rec || rec.passwordHash !== hash) {
        if (key === 'kh') logKhAttempt('wrong_password', 'كلمة مرور خاطئة');
        return showToast('اسم المستخدم أو كلمة المرور غير صحيحة', 'error');
      }
      if (rec.suspended && rec.role !== 'super_admin') return showToast('حسابك مجمد مؤقتاً من الإدارة', 'error');
      const sec = state.config?.adminSecurity;
      if (rec.role === 'super_admin' && sec?.requirePin && sec?.pinHash) {
        setPinPromptUser({ key, rec });
        setPinInput('');
        return;
      }
      if (rec.role === 'sub_admin' && rec.biometricEnabled) {
        setSubBioUser({ key, rec });
        return;
      }
      if (rec.role === 'super_admin') logKhAttempt('success', 'دخول ناجح');
      showToast(`أهلاً بك يا ${rec.fullName}`, 'success');
      login(key);
    } else {
      if (!state.config.registrationOpen) return showToast(state.config?.texts?.regClosedMsg || 'تسجيل الحسابات الجديدة مغلق حالياً من قِبل الإدارة.', 'warning');
      if (!validateFullName(fullName)) return showToast('يرجى كتابة الاسم ثلاثياً بالعربية (3 كلمات على الأقل)', 'error');
      if (!validateUsername(username)) {
        return showToast('اسم المستخدم غير صحيح — يجب أن يبدأ بحرف إنجليزي ويتكون من 4 أحرف على الأقل', 'error');
      }
      if (!validateUsername(username)) {
        return showToast('اسم المستخدم للطالب يجب أن يبدأ بحرف إنجليزي ويكون 4 أحرف على الأقل (إنجليزي وأرقام فقط)', 'error');
      }
      if (state.users[key]) return showToast('اسم المستخدم مسجل مسبقاً — اختر أحد الاقتراحات المتاحة', 'error');
      if (!checkPasswordStrength(password)) return showToast('كلمة المرور يجب أن تكون 6 أحرف على الأقل وتحتوي على حروف إنجليزية وأرقام', 'error');
      if (password !== password2) return showToast('كلمتا المرور غير متطابقتين', 'error');

      const recCode = gen6DigitCode();
      const studentNum = Object.values(state.users).filter((u) => u.role === 'student').length + 101;
      const studentId = `ST-${studentNum}`;
      const termSections = activeTerm?.id ? { [activeTerm.id]: { group: stuGroup, section: stuSection } } : {};
      const newUser = {
        userKey: key, username: username.trim(), fullName: fullName.trim().replace(/\s+/g, ' '),
        studentId, passwordHash: await sha256(password), recoveryHash: await sha256(recCode),
        role: 'student', track: activeTerm?.hasTracks ? track : 'general',
        termSections,
        permissions: {}, allowedSubjects: [], suspended: false, streakCount: 0, createdAt: new Date().toISOString()
      };
      updateState((prev) => ({ ...prev, users: { ...prev.users, [key]: newUser } }));
      setRecoveryModal({ key, fullName: newUser.fullName, studentId, recCode });
    }
  };

  const handleRecoverPassword = async (e) => {
    e.preventDefault();
    const k = fUser.trim().toLowerCase();
    const rec = state.users[k];
    if (!rec) return showToast('اسم المستخدم غير موجود', 'error');
    if (!rec.recoveryHash || (await sha256(fCode.trim())) !== rec.recoveryHash) return showToast('رمز الاستعادة السداسي غير صحيح', 'error');
    if (!checkPasswordStrength(fNewPw)) return showToast('كلمة المرور الجديدة 6 أحرف على الأقل (حروف وأرقام)', 'error');
    if (fNewPw !== fNewPw2) return showToast('كلمتا المرور غير متطابقتين', 'error');
    const hash = await sha256(fNewPw);
    updateState((prev) => ({ ...prev, users: { ...prev.users, [k]: { ...rec, passwordHash: hash } } }));
    setForgotOpen(false); setFUser(''); setFCode(''); setFNewPw(''); setFNewPw2('');
    showToast('تمت استعادة كلمة المرور بنجاح — سجل دخولك الآن ✓', 'success');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-[#081115] via-[#0e1d23] to-[#081115]">
      <div className="w-full max-w-md glass-card glass-glow rounded-3xl p-6 sm:p-8 space-y-5 animate-fade">
        <div className="text-center space-y-2">
          <img src="./icon-192.png" alt="KH EXAM" className="w-14 h-14 rounded-2xl mx-auto shadow-lg border border-kh-accent/40" />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-kh-accent/15 border border-kh-accent/35 text-kh-accent text-xs font-black">
            <ShieldCheck className="w-3.5 h-3.5" /><span>{state.config.platformName || 'KH EXAM'}</span>
          </div>
          <h1 className="text-2xl font-black text-white">المنصة الجامعية الذكية</h1>
          <p className="text-xs font-bold text-slate-400">{state.config?.texts?.platformSubtitle || 'KH By Khairy'} • الشرح، الامتحانات، الجداول الجامعية، والمراكز</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#0b1519] border border-[#213840]">
          <button type="button" onClick={() => setTab('login')} className={`py-2.5 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${tab === 'login' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}><LogIn className="w-4 h-4" /><span>تسجيل الدخول</span></button>
          <button type="button" onClick={() => setTab('register')} className={`py-2.5 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${tab === 'register' ? 'bg-kh-accent text-[#0c171b]' : 'text-slate-400'}`}><UserPlus className="w-4 h-4" /><span>تسجيل حساب جديد</span></button>
        </div>

        {tab === 'register' && state.config?.registrationOpen === false ? (
          <div className="p-6 rounded-2xl bg-amber-500/15 border border-amber-500/45 text-center space-y-2 animate-fade">
            <div className="text-base sm:text-lg font-black text-kh-gold leading-relaxed">
              {state.config?.texts?.regClosedMsg || 'تسجيل الحسابات الجديدة مغلق حالياً من قِبل الإدارة.'}
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {tab === 'register' && (
            <>
              <div>
                <label className="block text-xs font-extrabold mb-1 text-slate-300">الاسم ثلاثي بالعربية</label>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} required placeholder="مثلاً: خيري حاسم محمد" className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-sm font-bold text-white outline-none focus:border-kh-accent" />
                {fullName.trim().length > 0 && (
                  <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${validateFullName(fullName) ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {validateFullName(fullName) ? <><CheckCircle2 className="w-3 h-3" /><span>الاسم ثلاثي صحيح ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>يجب كتابة الاسم ثلاثياً (3 كلمات على الأقل)</span></>}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-extrabold mb-1 text-kh-accent">مجموعتك (مجموعة A / B / C)</label>
                  <select value={stuGroup} onChange={(e) => setStuGroup(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-xs font-bold text-white outline-none focus:border-kh-accent">
                    {STUDENT_GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold mb-1 text-kh-gold">سكشنك (1 إلى 20)</label>
                  <select value={stuSection} onChange={(e) => setStuSection(e.target.value)} className="w-full px-3 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-xs font-bold text-white outline-none focus:border-kh-accent">
                    {SECTION_NUMBERS.map((n) => <option key={n} value={n}>سكشن {n}</option>)}
                  </select>
                </div>
              </div>

              {activeTerm?.hasTracks && (
                <div>
                  <label className="block text-xs font-extrabold mb-1 text-kh-gold">اختر التخصص ({activeTerm.title})</label>
                  <select value={track} onChange={(e) => setTrack(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1519] border border-amber-500/40 text-sm font-bold text-white">
                    <option value="accounting">تخصص محاسبة</option>
                    <option value="management">تخصص إدارة أعمال</option>
                  </select>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs font-extrabold mb-1 text-slate-300">
              اسم المستخدم {tab === 'register' && <span className="text-[10px] text-slate-400">(4 أحرف إنجليزية على الأقل)</span>}
            </label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} required dir="ltr" placeholder={tab === 'register' ? 'ahmed2026' : 'username'} className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-sm font-bold text-white font-latin outline-none focus:border-kh-accent" />
            {tab === 'register' && cleanKey.length > 0 && (
              <div className="mt-1.5 space-y-1.5">
                {isUsernameTaken ? (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                    <div className="text-[11px] font-black text-rose-400">⛔ اسم المستخدم «{username.trim()}» مستخدم بالفعل — جرّب أحد الاقتراحات المتاحة:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {usernameSuggestions.map((sug) => (
                        <button key={sug} type="button" onClick={() => setUsername(sug)} className="px-2.5 py-1 rounded-lg bg-kh-accent/15 hover:bg-kh-accent hover:text-[#0c171b] text-kh-accent text-[11px] font-black font-latin transition inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /><span>{sug}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : validateUsername(username) ? (
                  <div className="text-[10px] font-bold text-emerald-400 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /><span>اسم المستخدم متاح وصحيح ✓</span></div>
                ) : (
                  <div className="text-[10px] font-bold text-amber-400 flex items-center gap-1"><AlertCircle className="w-3 h-3" /><span>اسم المستخدم غير صحيح — يجب أن يبدأ بحرف إنجليزي ويتكون من 4 أحرف على الأقل</span></div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-extrabold mb-1 text-slate-300">
              كلمة المرور {tab === 'register' && <span className="text-[10px] text-slate-400">(6+ أحرف إنجليزية وأرقام)</span>}
            </label>
            <div className="relative">
              <input type={showPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required dir="ltr" placeholder="••••••" className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-sm font-bold text-white outline-none focus:border-kh-accent" />
              <button type="button" onClick={() => setShowPw(!showPw)} title={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-kh-accent transition p-1">
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {tab === 'register' && password.length > 0 && (
              <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${checkPasswordStrength(password) ? 'text-emerald-400' : 'text-amber-400'}`}>
                {checkPasswordStrength(password) ? <><CheckCircle2 className="w-3 h-3" /><span>كلمة مرور قوية ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>يجب أن تكون 6 أحرف على الأقل وتحتوي حروف إنجليزية وأرقام</span></>}
              </div>
            )}
          </div>

          {tab === 'register' && (
            <div>
              <label className="block text-xs font-extrabold mb-1 text-slate-300">تأكيد كلمة المرور</label>
              <div className="relative">
                <input type={showPw ? 'text' : 'password'} value={password2} onChange={(e) => setPassword2(e.target.value)} required dir="ltr" placeholder="••••••" className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-[#0b1519] border border-[#243d46] text-sm font-bold text-white outline-none focus:border-kh-accent" />
                <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-kh-accent transition p-1">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {password2.length > 0 && (
                <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${password === password2 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {password === password2 ? <><CheckCircle2 className="w-3 h-3" /><span>كلمتا المرور متطابقتان ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>كلمتا المرور غير متطابقتين</span></>}
                </div>
              )}
            </div>
          )}

          <button type="submit" className="w-full py-3 rounded-xl bg-kh-accent hover:bg-kh-accentDark text-[#0c171b] text-sm font-black shadow-lg transition">{tab === 'login' ? 'دخول للمنصة ←' : 'إنشاء حسابي الآن ←'}</button>
          {tab === 'login' && quickBioUser && !quickBioUser.suspended && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await verifyWebAuthnBiometric();
                  showToast(`تم الدخول السريع بالبصمة — أهلاً يا ${quickBioUser.fullName} ✓`, 'success');
                  login(quickBioUser.userKey);
                } catch (err) {
                  showToast(err.message || 'تعذر التحقق بالبصمة — يمكنك الدخول بكلمة المرور', 'warning');
                }
              }}
              className="w-full py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-300 text-xs font-black inline-flex items-center justify-center gap-2 transition"
            >
              <Fingerprint className="w-4 h-4" /><span>الدخول السريع بالبصمة ({quickBioUser.fullName.split(' ')[0]})</span>
            </button>
          )}
          {tab === 'login' && (
            <button type="button" onClick={() => setForgotOpen(true)} className="w-full text-center text-xs font-extrabold text-kh-gold hover:underline inline-flex items-center justify-center gap-1 pt-1">
              <KeyRound className="w-3.5 h-3.5" /><span>نسيت كلمة المرور؟ استعادتها بالرمز السداسي</span>
            </button>
          )}
        </form>
        )}
        {state.config?.texts?.privacyNotice && (
          <div className="text-[10px] font-bold text-slate-400 text-center pt-1 border-t border-[#213840]">
            🛡️ {state.config.texts.privacyNotice}
          </div>
        )}
      </div>

      <Modal open={Boolean(subBioUser)} onClose={() => setSubBioUser(null)} title="🛡️ الخطوة 2 للأدمن الفرعي: التحقق بالبصمة">
        {subBioUser && (
          <div className="space-y-4 text-center text-xs">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/20 text-sky-300 flex items-center justify-center mx-auto">
              <Fingerprint className="w-8 h-8" />
            </div>
            <p className="font-bold text-slate-300">
              تم التحقق من كلمة المرور لـ <strong>{subBioUser.rec.fullName}</strong>. أكمل الخطوة الثانية بالبصمة / Face ID للدخول:
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  await verifyWebAuthnBiometric();
                  const t = subBioUser;
                  setSubBioUser(null);
                  showToast(`تم التحقق بخطوتين — أهلاً يا ${t.rec.fullName} ✓`, 'success');
                  login(t.key);
                } catch (err) {
                  showToast(err.message || 'فشل التحقق بالبصمة', 'error');
                }
              }}
              className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black inline-flex items-center justify-center gap-2"
            >
              <Fingerprint className="w-4 h-4" /><span>تأكيد البصمة والدخول ←</span>
            </button>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(pinPromptUser)} onClose={() => setPinPromptUser(null)} title="🔑 التحقق بالرمز السداسي السري (PIN)">
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            const h = await sha256(pinInput.trim());
            if (h !== state.config?.adminSecurity?.pinHash) return showToast('الرمز السداسي غير صحيح', 'error');
            const target = pinPromptUser;
            setPinPromptUser(null);
            showToast(`أهلاً بك يا ${target.rec.fullName}`, 'success');
            login(target.key);
          }}
          className="space-y-3 text-xs"
        >
          <p className="font-bold text-slate-400">أدخل الرمز السداسي السري (6 أرقام) لإتمام الدخول إلى لوحة تحكم الأدمن KH:</p>
          <input value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))} required dir="ltr" maxLength={6} placeholder="••••••" className="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-center text-xl font-black font-latin tracking-widest" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">تأكيد الدخول ✓</button>
        </form>
      </Modal>

      <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="🔑 استعادة كلمة المرور بالرمز السداسي">
        <form onSubmit={handleRecoverPassword} className="space-y-3">
          <input value={fUser} onChange={(e) => setFUser(e.target.value)} required dir="ltr" placeholder="اسم المستخدم" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin font-bold" />
          <input value={fCode} onChange={(e) => setFCode(e.target.value)} required dir="ltr" placeholder="رمز الاستعادة السداسي (6 أرقام)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin font-bold" />
          <div>
            <div className="relative">
              <input type={showFPw ? 'text' : 'password'} value={fNewPw} onChange={(e) => setFNewPw(e.target.value)} required dir="ltr" placeholder="كلمة المرور الجديدة (6+ أحرف وأرقام)" className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              <button type="button" onClick={() => setShowFPw(!showFPw)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-kh-accent p-1">
                {showFPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fNewPw.length > 0 && (
              <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${checkPasswordStrength(fNewPw) ? 'text-emerald-400' : 'text-amber-400'}`}>
                {checkPasswordStrength(fNewPw) ? <><CheckCircle2 className="w-3 h-3" /><span>كلمة مرور قوية ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>6 أحرف على الأقل (حروف إنجليزية وأرقام)</span></>}
              </div>
            )}
          </div>
          <div>
            <div className="relative">
              <input type={showFPw ? 'text' : 'password'} value={fNewPw2} onChange={(e) => setFNewPw2(e.target.value)} required dir="ltr" placeholder="تأكيد كلمة المرور الجديدة" className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              <button type="button" onClick={() => setShowFPw(!showFPw)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-kh-accent p-1">
                {showFPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fNewPw2.length > 0 && (
              <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${fNewPw === fNewPw2 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {fNewPw === fNewPw2 ? <><CheckCircle2 className="w-3 h-3" /><span>كلمتا المرور متطابقتان ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>كلمتا المرور غير متطابقتين</span></>}
              </div>
            )}
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">تعيين كلمة المرور الجديدة ✓</button>
        </form>
      </Modal>

      {recoveryModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-card rounded-3xl p-6 max-w-sm w-full text-center space-y-4">
            <h2 className="text-lg font-black text-kh-accent">🎉 تم إنشاء حسابك بنجاح!</h2>
            <p className="text-xs font-bold text-slate-300">{recoveryModal.fullName} • كودك الجامعي: <strong className="text-kh-gold font-latin">{recoveryModal.studentId}</strong></p>
            <div className="p-4 rounded-2xl bg-kh-accent/15 border border-kh-accent/40">
              <div className="text-[11px] font-bold text-slate-300 mb-1">رمز الاستعادة السداسي (احفظه بأمان):</div>
              <div className="text-3xl font-black font-latin tracking-widest text-kh-accent">{recoveryModal.recCode}</div>
            </div>
            <button type="button" onClick={() => { const k = recoveryModal.key; setRecoveryModal(null); login(k); }} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black">حفظت الرمز — دخول للمنصة ←</button>
          </div>
        </div>
      )}
    </div>
  );
}
