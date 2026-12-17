import { INITIAL_QUESTION_BANK_EXAMS } from './questionBank';
import { LIVE_MIGRATED_SUBJECTS, LIVE_MIGRATED_LESSONS, LIVE_MIGRATED_CONFIG } from './liveMigrationData';

/**
 * KH EXAM Seed Data — All 4 Academic Years (8 Terms) + Year 3 & 4 Specializations
 * Pre-populated with Khairy's complete migrated live data (22 exams / 1,161 Qs, 9 Law lessons, 5 subjects / 35 chapters)
 */
export const SUPER_ADMIN_KEY = 'kh';
export const SUPER_ADMIN_HASH = '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9'; // admin123 default

export const TRACK_OPTIONS = [
  { id: 'general', label: 'عام / مشترك' },
  { id: 'accounting', label: 'تخصص محاسبة' },
  { id: 'management', label: 'تخصص إدارة أعمال' }
];

export function createInitialSeed() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const addDays = (d) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + d);
    return dt.toISOString().slice(0, 10);
  };

  return {
    migrationVersion: 2,
    config: {
      platformName: LIVE_MIGRATED_CONFIG.platformName || 'KH EXAM',
      activeTermId: 'term_y2_t1',
      registrationOpen: LIVE_MIGRATED_CONFIG.registrationOpen ?? false,
      maintenanceMode: false,
      urgentBanner: LIVE_MIGRATED_CONFIG.urgentBanner || '',
      texts: {
        platformName: 'KH EXAM',
        platformSubtitle: 'KH By Khairy',
        studentWelcomeSub: 'أهلاً بك في ترمك النشط! استمر في التميز واختر مادتك للبدء.',
        footerBrand: 'KH EXAM',
        footerCopyright: '© KH',
        privacyNotice: 'تشفير SHA-256 | قفل تلقائي 60 ثانية بعد 5 محاولات خاطئة | رمز استعادة سداسي احتياطي',
        regClosedMsg: 'تسجيل الحسابات الجديدة مغلق حالياً من قِبل الإدارة.',
        noExamsMsg: 'لا توجد امتحانات منشورة في هذا التصنيف حالياً — سيظهر لك إشعار فور نشر أي امتحان جديد.'
      },
      adminSecurity: {
        requirePin: false,
        pinHash: '',
        biometricEnabled: false,
        requireRemoteApproval: false,
        trustedDeviceLabel: '',
        loginLogs: []
      },
      whatsappGroupUrl: LIVE_MIGRATED_CONFIG.whatsappGroupUrl || '',
      whatsappAdminUrl: LIVE_MIGRATED_CONFIG.whatsappAdminUrl || '',
      githubRepo: 'kh-official/kh-exam',
      ibnAlHaythamUrl: '',
      terms: [
        { id: 'term_y1_t1', year: 1, title: 'الفرقة الأولى — الترم الأول', status: 'completed', hasTracks: false },
        { id: 'term_y1_t2', year: 1, title: 'الفرقة الأولى — الترم الثاني', status: 'completed', hasTracks: false },
        { id: 'term_y2_t1', year: 2, title: 'الفرقة الثانية — الترم الأول', status: 'active', hasTracks: false },
        { id: 'term_y2_t2', year: 2, title: 'الفرقة الثانية — الترم الثاني', status: 'upcoming', hasTracks: false },
        { id: 'term_y3_t1', year: 3, title: 'الفرقة الثالثة — الترم الأول', status: 'upcoming', hasTracks: true },
        { id: 'term_y3_t2', year: 3, title: 'الفرقة الثالثة — الترم الثاني', status: 'upcoming', hasTracks: true },
        { id: 'term_y4_t1', year: 4, title: 'الفرقة الرابعة — الترم الأول', status: 'upcoming', hasTracks: true },
        { id: 'term_y4_t2', year: 4, title: 'الفرقة الرابعة — الترم الثاني', status: 'upcoming', hasTracks: true }
      ]
    },
    users: {
      kh: {
        userKey: 'kh',
        username: 'KH',
        fullName: 'الإدارة الرئيسية KH',
        studentId: 'ADMIN-01',
        passwordHash: SUPER_ADMIN_HASH,
        recoveryHash: '',
        role: 'super_admin',
        track: 'general',
        permissions: {
          manage_exams: true,
          publish_exams: true,
          manage_academic: true,
          manage_users: true,
          manage_notifications: true,
          manage_schedules: true,
          delete_content: true,
          view_analytics: true
        },
        allowedSubjects: [],
        suspended: false,
        streakCount: 0,
        createdAt: '2026-12-01T00:00:00Z'
      }
    },
    subjects: LIVE_MIGRATED_SUBJECTS,
    lessons: LIVE_MIGRATED_LESSONS,
    lessonProgress: {},
    exams: INITIAL_QUESTION_BANK_EXAMS,
    attempts: [],
    drafts: {},
    mistakes: {},
    bookmarks: {},
    lecturesSchedule: [
      {
        id: 'lec_1',
        termId: 'term_y2_t1',
        dayOfWeek: new Date().getDay(),
        subjectId: 'sub_law',
        lectureHall: 'مدرج 3 — مبنى التجارة',
        doctorName: 'د. خيري حاسم',
        sessionKind: 'lecture',
        entryType: 'regular',
        targetWeekStart: '',
        group: 'A',
        section: 'group_all',
        startTime: '10:00',
        endTime: '12:00',
        status: 'normal',
        urgentNote: ''
      }
    ],
    examSchedules: [
      {
        id: 'esch_q1',
        termId: 'term_y2_t1',
        scheduleType: 'quiz1',
        subjectId: 'sub_law',
        examDate: addDays(3),
        examTime: '10:00',
        hall: 'مدرج 3',
        syllabusNotes: 'الفصل الأول بالكامل (المبحث الأول والثاني)'
      },
      {
        id: 'esch_mid',
        termId: 'term_y2_t1',
        scheduleType: 'midterm',
        subjectId: 'sub_cost',
        examDate: addDays(10),
        examTime: '11:00',
        hall: 'لجنة 4 — الدور الثاني',
        syllabusNotes: 'الفصول 1 و 2 و 3'
      },
      {
        id: 'esch_fin',
        termId: 'term_y2_t1',
        scheduleType: 'final',
        subjectId: 'sub_law',
        examDate: addDays(25),
        examTime: '09:00',
        hall: 'قاعة الامتحانات الكبرى',
        syllabusNotes: 'المنهج بالكامل (الفصول 1 إلى 3)'
      }
    ],
    academicAgenda: {},
    dailyStudyPlans: [
      {
        id: 'plan_today',
        termId: 'term_y2_t1',
        planDate: todayIso,
        title: 'خطة مذاكرة اليوم — تأسيس القانون التجاري',
        items: [
          'مراجعة الفصل الأول — المبحث الأول (القانون التجاري)',
          'حل امتحان الفصل الأول وتثبيت الأخطاء'
        ],
        examDropNote: 'ينزل امتحان الفصل الثاني اليوم الساعة 8:00 مساءً تلقائياً'
      }
    ],
    dailyPlanChecks: {},
    notifications: [
      {
        id: 'notif_welcome',
        title: 'مرحباً بك في KH EXAM 🚀',
        message: 'تصفح جدول محاضرات اليوم، جدول الامتحانات الرسمي، وشروحات الفصول الآن!',
        examId: '',
        lessonId: '',
        targetUserKey: '',
        createdAt: new Date().toISOString()
      }
    ],
    readNotifs: {},
    chat: {
      groups: {},
      groupMsgs: {},
      dmThreads: {},
      dmMsgs: {}
    },
    questionReports: [],
    auditLogs: []
  };
}
