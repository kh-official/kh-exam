import React from 'react';
import { Users, FileText, BookOpen, CalendarDays } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import AdminExamsTab from './AdminExamsTab';
import AdminLessonsTab from './AdminLessonsTab';
import AdminSchedulesTab from './AdminSchedulesTab';
import AdminUploadTab from './AdminUploadTab';
import AdminAcademicTab from './AdminAcademicTab';
import AdminNotificationsTab from './AdminNotificationsTab';
import AdminUsersTab from './AdminUsersTab';
import AdminSettingsTab from './AdminSettingsTab';
import AdminSecurityTab from './AdminSecurityTab';
import AdminAnalyticsTab from './AdminAnalyticsTab';

export default function AdminLayout() {
  const { state, currentUser, isSuperAdmin, activeTerm, activeTermSubjects, adminTab } = useApp();
  const perms = currentUser?.permissions || {};
  const canTab = (t) => {
    if (isSuperAdmin) return true;
    if (t === 'exams' || t === 'lessons' || t === 'upload') return Boolean(perms.manage_exams || perms.publish_exams);
    if (t === 'schedules') return Boolean(perms.manage_schedules);
    if (t === 'academic') return Boolean(perms.manage_academic);
    if (t === 'notifications') return Boolean(perms.manage_notifications);
    return false;
  };
  const totalStudents = Object.values(state.users || {}).filter((u) => u.role === 'student').length;
  const termExamsCount = (state.exams || []).filter((e) => e.termId === activeTerm?.id).length;
  const termLessonsCount = (state.lessons || []).filter((l) => l.termId === activeTerm?.id).length;

  return (
    <div className="space-y-6 animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black">مركز تحكم الأدمن KH</h1>
          <p className="text-xs font-bold text-kh-accent mt-0.5">📅 الترم النشط: {activeTerm?.title}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div><div className="text-2xl font-black font-latin">{totalStudents}</div><div className="text-[11px] font-bold text-slate-400">طالب</div></div>
          <Users className="w-6 h-6 text-kh-accent" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div><div className="text-2xl font-black font-latin">{activeTermSubjects.length}</div><div className="text-[11px] font-bold text-slate-400">مواد الترم</div></div>
          <CalendarDays className="w-6 h-6 text-kh-gold" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div><div className="text-2xl font-black font-latin">{termLessonsCount}</div><div className="text-[11px] font-bold text-slate-400">شروحات PDF</div></div>
          <BookOpen className="w-6 h-6 text-emerald-400" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div><div className="text-2xl font-black font-latin">{termExamsCount}</div><div className="text-[11px] font-bold text-slate-400">امتحانات الترم</div></div>
          <FileText className="w-6 h-6 text-sky-400" />
        </div>
      </div>

      {!canTab(adminTab) ? (
        <div className="glass-card rounded-3xl p-8 text-center text-sm font-black text-rose-400">
          🔒 ليس لديك صلاحية للوصول إلى هذا القسم — هذا القسم حصري للإدارة الرئيسية (KH).
        </div>
      ) : (
        <>
          {adminTab === 'exams' && <AdminExamsTab />}
          {adminTab === 'lessons' && <AdminLessonsTab />}
          {adminTab === 'schedules' && <AdminSchedulesTab />}
          {adminTab === 'upload' && <AdminUploadTab />}
          {adminTab === 'academic' && <AdminAcademicTab />}
          {adminTab === 'notifications' && <AdminNotificationsTab />}
          {adminTab === 'users' && <AdminUsersTab />}
          {adminTab === 'settings' && <AdminSettingsTab />}
          {adminTab === 'security' && <AdminSecurityTab />}
          {adminTab === 'analytics' && <AdminAnalyticsTab />}
        </>
      )}
    </div>
  );
}
