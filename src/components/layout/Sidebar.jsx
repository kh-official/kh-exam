import React from 'react';
import {
  LayoutGrid, CalendarDays, Trophy, MessageSquare, UserCircle,
  LogOut, X, Eye, BookOpen, FileText, Layers, UploadCloud, Users, BarChart3,
  BellRing, SlidersHorizontal, ShieldCheck, ExternalLink
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function Sidebar() {
  const {
    state, currentUser, isAdmin, isSuperAdmin, activeTerm,
    view, setView, adminTab, setAdminTab, sidebarOpen, setSidebarOpen, unreadChatCount, logout
  } = useApp();

  if (!currentUser) return null;

  const studentNav = [
    { id: 'home', label: 'المواد والرئيسية', icon: LayoutGrid },
    { id: 'schedules', label: 'الجداول والامتحانات الرسمية', icon: CalendarDays },
    { id: 'leaderboard', label: 'المراكز والنقاط (Top 10)', icon: Trophy },
    { id: 'chat', label: 'الشات وجروبات المواد', icon: MessageSquare },
    { id: 'profile', label: 'ملفي وأخطائي وسجلي', icon: UserCircle }
  ];

  const perms = currentUser?.permissions || {};
  const canExams = isSuperAdmin || Boolean(perms.manage_exams || perms.publish_exams);
  const canSchedules = isSuperAdmin || Boolean(perms.manage_schedules);
  const canAcademic = isSuperAdmin || Boolean(perms.manage_academic);
  const canNotifs = isSuperAdmin || Boolean(perms.manage_notifications);

  const adminNav = [
    ...(canExams ? [
      { id: 'exams', label: 'الامتحانات والنشر', icon: FileText },
      { id: 'lessons', label: 'الشرح والـ PDF', icon: BookOpen },
      { id: 'upload', label: 'رفع وإضافة امتحانات', icon: UploadCloud }
    ] : []),
    ...(canSchedules ? [{ id: 'schedules', label: 'الجداول وخطة اليوم', icon: CalendarDays }] : []),
    ...(canAcademic ? [{ id: 'academic', label: isSuperAdmin ? 'السنوات والمواد والفصول' : 'إدارة فصول موادي', icon: Layers }] : []),
    ...(canNotifs ? [{ id: 'notifications', label: 'الإشعارات وبلاغات الأسئلة', icon: BellRing }] : []),
    ...(isSuperAdmin ? [
      { id: 'users', label: 'المستخدمون والصلاحيات', icon: Users },
      { id: 'settings', label: 'نصوص وهوية المنصة والإعدادات', icon: SlidersHorizontal },
      { id: 'security', label: 'أمان الأدمن والحماية', icon: ShieldCheck },
      { id: 'analytics', label: 'التحليلات والتقارير', icon: BarChart3 }
    ] : [])
  ];

  const waGroup = state.config?.whatsappGroupUrl;
  const waAdmin = state.config?.whatsappAdminUrl;

  const content = (
    <div className="h-full flex flex-col bg-white dark:bg-[#0e1b20] border-l border-slate-200 dark:border-[#213840] w-64">
      <div className="p-4 border-b border-slate-200 dark:border-[#213840] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="./icon-192.png" alt="KH EXAM" className="w-8 h-8 rounded-xl border border-kh-accent/40 shrink-0" />
          <div className="min-w-0">
            <div className="font-black text-sm text-kh-accent tracking-tight truncate">{state.config?.platformName || 'KH EXAM'}</div>
            <div className="text-[10px] font-bold text-slate-400 truncate">{activeTerm?.title}</div>
          </div>
        </div>
        <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#192d35]">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 border-b border-slate-200 dark:border-[#213840]">
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#14252c]">
          <div className="font-black text-xs truncate">{currentUser.fullName}</div>
          <div className="text-[10px] font-bold text-kh-accent mt-0.5">
            {isSuperAdmin ? 'أدمن مطلق 👑' : isAdmin ? 'أدمن فرعي 🛡️' : `طالب • ${currentUser.studentId || currentUser.username}`}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto custom-scroll p-3 space-y-1.5">
        {isAdmin ? (
          <>
            <div className="px-2 pb-1 text-[10px] font-black text-slate-400">مركز تحكم الأدمن</div>
            {adminNav.map((item) => {
              const Icon = item.icon;
              const active = view === 'admin' && adminTab === item.id;
              return (
                <button key={item.id} type="button" onClick={() => { setView('admin'); setAdminTab(item.id); setSidebarOpen(false); }} className={`w-full px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2.5 transition ${active ? 'bg-kh-accent/20 text-kh-accent border border-kh-accent/40' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#172a32]'}`}>
                  <Icon className="w-4 h-4 shrink-0" /><span className="truncate">{item.label}</span>{item.id === 'chat' && unreadChatCount > 0 && <span className="mr-auto px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black font-latin">{unreadChatCount}</span>}
                </button>
              );
            })}
            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-[#213840] space-y-1.5">
              <button type="button" onClick={() => { setView('chat'); setSidebarOpen(false); }} className={`w-full px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2.5 ${view === 'chat' ? 'bg-kh-accent/20 text-kh-accent' : 'hover:bg-slate-100 dark:hover:bg-[#172a32]'}`}><MessageSquare className="w-4 h-4 text-kh-accent" /><span>الشات والجروبات</span>{unreadChatCount > 0 && <span className="mr-auto px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black font-latin">{unreadChatCount}</span>}</button>
              <button type="button" onClick={() => { setView('leaderboard'); setSidebarOpen(false); }} className={`w-full px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2.5 ${view === 'leaderboard' ? 'bg-amber-500/20 text-kh-gold' : 'hover:bg-slate-100 dark:hover:bg-[#172a32]'}`}><Trophy className="w-4 h-4 text-kh-gold" /><span>لوحة الشرف (Top 10)</span></button>
              {!isSuperAdmin && (
                <button type="button" onClick={() => { setView('profile'); setSidebarOpen(false); }} className={`w-full px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2.5 ${view === 'profile' ? 'bg-sky-500/20 text-sky-300' : 'hover:bg-slate-100 dark:hover:bg-[#172a32]'}`}><ShieldCheck className="w-4 h-4 text-sky-400" /><span>أماني والبصمة وكلمة المرور</span></button>
              )}
              <button type="button" onClick={() => { setView('home'); setSidebarOpen(false); }} className="w-full px-3 py-2 rounded-xl text-xs font-black flex items-center gap-2.5 bg-kh-accent text-[#0c171b]"><Eye className="w-4 h-4" /><span>معاينة شاشة الطالب</span></button>
            </div>
          </>
        ) : (
          <>
            {studentNav.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button key={item.id} type="button" onClick={() => { setView(item.id); setSidebarOpen(false); }} className={`w-full px-3 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2.5 transition ${active ? 'bg-kh-accent/20 text-kh-accent border border-kh-accent/40' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#172a32]'}`}>
                  <Icon className="w-4 h-4 shrink-0" /><span className="truncate">{item.label}</span>{item.id === 'chat' && unreadChatCount > 0 && <span className="mr-auto px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black font-latin">{unreadChatCount}</span>}
                </button>
              );
            })}
            {(waGroup || waAdmin) && (
              <div className="pt-3 mt-3 border-t border-slate-200 dark:border-[#213840] space-y-1.5">
                <div className="px-2 pb-1 text-[10px] font-black text-slate-400">التواصل والمجتمع</div>
                {waGroup && <a href={waGroup} target="_blank" rel="noopener noreferrer" className="w-full px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-black flex items-center gap-2"><ExternalLink className="w-3.5 h-3.5" /><span>جروب المنصة (واتساب)</span></a>}
                {waAdmin && <a href={waAdmin} target="_blank" rel="noopener noreferrer" className="w-full px-3 py-2 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black flex items-center gap-2"><ExternalLink className="w-3.5 h-3.5" /><span>تواصل مع الأدمن (واتساب)</span></a>}
              </div>
            )}
          </>
        )}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-[#213840]">
        <button type="button" onClick={() => { window.dispatchEvent(new Event('kh-open-install-pwa')); setSidebarOpen(false); }} className="w-full mb-2 py-2 px-3 rounded-xl bg-kh-accent/15 hover:bg-kh-accent/25 text-kh-accent border border-kh-accent/35 text-xs font-black flex items-center justify-center gap-2 transition"><span>📲 تثبيت تطبيق KH EXAM</span></button>
        <button type="button" onClick={logout} className="w-full py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-black flex items-center justify-center gap-2 transition"><LogOut className="w-4 h-4" /><span>تسجيل الخروج</span></button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="relative z-10 h-full">{content}</div>
          <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
        </div>
      )}
    </>
  );
}
