-- ============================================================================
-- KH EXAM PRO (V3.0) — Production PostgreSQL Schema for Supabase (Free Tier)
-- ============================================================================
-- Copy & paste this entire file into Supabase Dashboard > SQL Editor > Run.
-- Supports 500–1,000+ daily students with ~5 KB per query (zero full-DB pulls).
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Academic Terms (Active Term Isolation + Full Archive)
create table if not exists public.terms (
  id text primary key,
  title text not null,
  status text not null default 'upcoming' check (status in ('active', 'completed', 'upcoming')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 2. Subjects & Chapters (Archived terms remain preserved safely here)
create table if not exists public.subjects (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  name text not null,
  icon text not null default 'book-open',
  chapters jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_subjects_term on public.subjects(term_id);

-- 3. User Profiles (Super Admin KH, Scoped Sub-Admins, Students)
create table if not exists public.profiles (
  user_key text primary key,
  username text unique not null,
  full_name text not null,
  student_id text not null default '',
  password_hash text not null,
  recovery_hash text not null default '',
  role text not null default 'student' check (role in ('super_admin', 'sub_admin', 'student')),
  permissions jsonb not null default '{}'::jsonb,
  allowed_subjects jsonb not null default '[]'::jsonb,
  suspended boolean not null default false,
  suspend_reason text not null default '',
  streak_count int not null default 0,
  last_study_date date,
  created_at timestamptz not null default now()
);

-- 4. Lessons / PDF Study Guides (Supports Multi-Exam Unlock linked_exam_ids[])
create table if not exists public.lessons (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  chapter_id text not null default '',
  title text not null,
  pdf_url text not null default '',
  content_text text not null default '',
  linked_exam_ids jsonb not null default '[]'::jsonb,
  require_gate boolean not null default false,
  published boolean not null default false,
  created_by text not null default 'kh',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_lessons_term_sub on public.lessons(term_id, subject_id);

-- 5. Per-Student Lesson Progress (Completion + Resume Last Page)
create table if not exists public.lesson_progress (
  user_key text not null references public.profiles(user_key) on delete cascade,
  lesson_id text not null references public.lessons(id) on delete cascade,
  completed boolean not null default false,
  last_page int not null default 1,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_key, lesson_id)
);

-- 6. Exams (Supports Permanent Auto-Publish via publish_at)
create table if not exists public.exams (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  code text not null default 'EX-1',
  title text not null,
  category text not null default 'chapter' check (category in ('chapter', 'exam')),
  exam_type text not null default 'chapter' check (exam_type in ('chapter', 'quiz', 'midterm', 'final', 'comprehensive')),
  chapters jsonb not null default '[]'::jsonb,
  duration_min int not null default 20,
  max_attempts int not null default 0,
  published boolean not null default false,
  publish_at timestamptz, -- Auto-publishes permanently once NOW() >= publish_at
  pending_approval boolean not null default false,
  requested_by text not null default '',
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_exams_term_sub on public.exams(term_id, subject_id);

-- 7. Exam Attempts (Full Practice History + First-Attempt-Only SQL View)
create table if not exists public.exam_attempts (
  id text primary key,
  user_key text not null references public.profiles(user_key) on delete cascade,
  exam_id text not null references public.exams(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  term_id text not null references public.terms(id) on delete cascade,
  correct int not null default 0,
  total int not null default 0,
  pct int not null default 0,
  duration_sec int not null default 0,
  wrong_q_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_attempts_user_exam on public.exam_attempts(user_key, exam_id, created_at asc);
create index if not exists idx_attempts_term_sub on public.exam_attempts(term_id, subject_id);

-- 8. SQL View: First-Attempt-Only Fairness Leaderboard (Zero Client Overhead!)
create or replace view public.v_first_attempts as
select distinct on (a.user_key, a.exam_id)
  a.id, a.user_key, a.exam_id, a.subject_id, a.term_id,
  a.correct, a.total, a.pct, a.duration_sec, a.created_at,
  p.username, p.full_name, p.student_id, p.role
from public.exam_attempts a
join public.profiles p on p.user_key = a.user_key
where p.role = 'student'
order by a.user_key, a.exam_id, a.created_at asc;

-- 9. Cloud-Synced Exam Drafts (Resume across Mobile & Laptop)
create table if not exists public.exam_drafts (
  user_key text not null references public.profiles(user_key) on delete cascade,
  exam_id text not null references public.exams(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  current_idx int not null default 0,
  remaining_sec int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_key, exam_id)
);

-- 10. Weekly University Lecture Timetable ("يومك النهارده")
create table if not exists public.lectures_schedule (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  day_of_week int not null check (day_of_week between 0 and 6), -- 0=Sunday .. 6=Saturday
  subject_id text not null references public.subjects(id) on delete cascade,
  lecture_hall text not null default '',
  doctor_name text not null default '',
  start_time text not null, -- HH:MM (24h)
  end_time text not null,   -- HH:MM (24h)
  status text not null default 'normal' check (status in ('normal', 'canceled', 'moved')),
  urgent_note text not null default '',
  created_at timestamptz not null default now()
);

-- 11. Official University Exam Schedules (5 Categories: Quiz1/2, Midterm, Practical, Final, Makeup)
create table if not exists public.exam_schedules (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  schedule_type text not null check (schedule_type in ('quiz1', 'quiz2', 'midterm', 'practical', 'final', 'makeup')),
  subject_id text not null references public.subjects(id) on delete cascade,
  exam_date date not null,
  exam_time text not null default '09:00',
  hall text not null default '',
  syllabus_notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_exam_schedules_term_type on public.exam_schedules(term_id, schedule_type, exam_date);

-- 12. Daily Study Plan ("جدول مذاكرة اليوم")
create table if not exists public.daily_study_plans (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  plan_date date not null,
  title text not null,
  items jsonb not null default '[]'::jsonb,
  exam_drop_note text not null default '',
  created_at timestamptz not null default now()
);

-- 13. Notifications (Direct Jump to Lesson / Exam / Chat)
create table if not exists public.notifications (
  id text primary key,
  title text not null,
  message text not null,
  exam_id text not null default '',
  lesson_id text not null default '',
  target_user_key text not null default '',
  created_at timestamptz not null default now()
);

-- 14. Real-Time Subject Groups & Direct Chat
create table if not exists public.chat_groups (
  id text primary key,
  term_id text not null references public.terms(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  name text not null,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id text primary key,
  room_type text not null check (room_type in ('group', 'dm')),
  room_id text not null,
  sender_key text not null,
  sender_name text not null,
  sender_role text not null default 'student',
  body text not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_chat_msgs_room on public.chat_messages(room_type, room_id, created_at desc);

-- 15. Question Error Reports & Audit Logs
create table if not exists public.question_reports (
  id text primary key,
  exam_id text not null,
  exam_title text not null,
  q_idx int not null,
  q_preview text not null default '',
  note text not null,
  by_key text not null,
  by_name text not null,
  resolved boolean not null default false,
  admin_reply text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  actor_key text not null,
  action text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

-- Enable Realtime on Chat & Notifications for instant WebSocket updates
alter publication supabase_realtime add table public.chat_groups;
alter publication supabase_realtime add table public.chat_messages;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.exams;
alter publication supabase_realtime add table public.lessons;

-- Universal Real-Time Sync State Table (syncs all exams, lessons, schedules, agenda, chat, users, settings across all devices)
create table if not exists public.app_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  rev bigint not null default 1,
  updated_at timestamptz not null default now()
);
-- V6.0.1 Ultra-Eco: app_state is NOT added to supabase_realtime WAL (client uses lightweight Broadcast only!)
