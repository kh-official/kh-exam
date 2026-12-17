import React from 'react';
import { LayoutGrid, CalendarDays, Trophy, MessageSquare, UserCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function BottomNav() {
  const { view, setView, isAdmin } = useApp();
  if (isAdmin && view === 'admin') return null;

  const items = [
    { id: 'home', label: 'الرئيسية', icon: LayoutGrid },
    { id: 'schedules', label: 'الجداول', icon: CalendarDays },
    { id: 'leaderboard', label: 'المراكز', icon: Trophy },
    { id: 'chat', label: 'الشات', icon: MessageSquare },
    { id: 'profile', label: 'ملفي', icon: UserCircle }
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0e1b20]/95 backdrop-blur border-t border-slate-200 dark:border-[#213840] px-2 py-1.5 grid grid-cols-5 gap-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-black transition ${
              active ? 'text-kh-accent bg-kh-accent/10' : 'text-slate-400'
            }`}
          >
            <Icon className="w-4 h-4 mb-0.5" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
