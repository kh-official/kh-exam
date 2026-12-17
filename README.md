# KH EXAM — النسخة الاحترافية لـ VS Code + Supabase

منصة جامعية متكاملة مبنية بمعمارية احترافية (**React 18 + Vite 5 + Tailwind CSS + Supabase PostgreSQL + PDF.js**)، مصممة لتحمّل **500 إلى 1,000+ طالب يومياً مجاناً** عبر استعلامات خفيفة (~5 KB) ومزامنة لحظية (Realtime WebSockets).

## هيكل المجلدات الاحترافي
```
kh-exam-pro/
├── .github/workflows/deploy.yml   # نشر تلقائي على GitHub Pages عند كل git push
├── supabase/schema.sql            # قاعدة بيانات PostgreSQL + View المحاولة الأولى + Realtime
├── public/pdfs/                   # ضع هنا مجلدات ملفات الـ PDF الخاصة بك
└── src/
    ├── components/                # المكونات المشتركة (Sidebar, Header, BottomNav, NotifDrawer, Watermark)
    ├── context/                   # AppContext (الجلسة، الإشعارات، عزل الترم النشط، فتح الامتحانات)
    ├── pages/                     # صفحات الطالب (Home, Schedules, Subject, LessonReader, ExamRunner, Leaderboard, Chat, Profile)
    │   └── admin/                 # 7 تبويبات منظمة للوحة تحكم الأدمن KH
    ├── services/                  # supabaseClient + dataService + seedData
    └── utils/                     # crypto (SHA-256) + grading + formatters
```

## التشغيل السريع على Linux Mint في VS Code
```bash
npm install
npm run dev
```
سيفتح المشروع فوراً على `http://localhost:5173` (يعمل في الوضع المحلي التجريبي تلقائياً حتى قبل ربط Supabase).

## ربط قاعدة البيانات المجانية (Supabase Free Tier)
1. أنشئ مشروعاً مجانياً على [supabase.com](https://supabase.com).
2. افتح **SQL Editor** والصق محتوى ملف `supabase/schema.sql` واضغط **Run**.
3. انسخ ملف `.env.example` إلى `.env` وضع فيه `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY` من **Project Settings → API**.
4. للنشر التلقائي على GitHub Pages: أضف نفس المفتاحين في **GitHub Repo → Settings → Secrets → Actions** وارفع الكود بـ `git push`.
