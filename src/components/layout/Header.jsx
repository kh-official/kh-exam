import React from 'react';
import { Menu, Bell, Sun, Moon, Cloud, HardDrive } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function Header() {
  const {
    activeTerm, darkMode, setDarkMode, setSidebarOpen,
    setNotifOpen, unreadNotifCount, cloudMode, cloudSyncStatus, v5ShieldActive, isAdmin, view, setView
  } = useApp();

  return (
    <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0e1b20]/90 backdrop-blur border-b border-slate-200 dark:border-[#213840] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden p-2.5 rounded-xl bg-slate-100 dark:bg-[#172a32] hover:bg-slate-200 dark:hover:bg-[#1f3741] transition shrink-0"
          aria-label="القائمة"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="font-black text-sm sm:text-base truncate">KH EXAM</div>
          <div className="text-[11px] font-bold text-slate-400 truncate">{activeTerm?.title}</div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isAdmin && view !== 'admin' && (
          <button
            type="button"
            onClick={() => setView('admin')}
            className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold border border-amber-500/35 text-xs font-black"
          >
            العودة للوحة الأدمن
          </button>
        )}

        <span
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border ${
            cloudMode === 'supabase'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-slate-100 dark:bg-[#172a32] border-slate-200 dark:border-[#243d46] text-slate-400'
          }`}
        >
          {cloudMode === 'supabase' ? <Cloud className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
          <span>
            {cloudMode !== 'supabase'
              ? 'وضع محلي تجريبي'
              : cloudSyncStatus === 'saving'
              ? '⏳ جاري الحفظ سحابياً...'
              : cloudSyncStatus === 'error'
              ? '⚠️ تعذر الحفظ'
              : v5ShieldActive ? '🛡️ محمي V5 • محفوظ' : '✓ محفوظ سحابياً'}
          </span>
        </span>

        <button
          type="button"
          onClick={() => setNotifOpen(true)}
          className="relative p-2.5 rounded-xl bg-slate-100 dark:bg-[#172a32] hover:bg-slate-200 dark:hover:bg-[#1f3741] transition"
          aria-label="الإشعارات"
        >
          <Bell className="w-5 h-5" />
          {unreadNotifCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center">
              {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setDarkMode(!darkMode)}
          className="p-2.5 rounded-xl bg-slate-100 dark:bg-[#172a32] hover:bg-slate-200 dark:hover:bg-[#1f3741] transition"
          aria-label="تبديل المظهر"
        >
          {darkMode ? <Sun className="w-5 h-5 text-kh-gold" /> : <Moon className="w-5 h-5 text-slate-600" />}
        </button>
      </div>
    </header>
  );
}
