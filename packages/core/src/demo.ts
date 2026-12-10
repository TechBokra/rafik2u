import type { Assignment, Circle, FeatureEntry, StudentProgress } from '@rafiq/shared-types';

/**
 * PLACEHOLDER TEST DATA. Every record is flagged isDemo and every name is fictional.
 * No real student, teacher or circle data may be added here.
 */
export const DEMO_CIRCLES: Circle[] = [
  { id: 'demo-c1', name: 'حلقة تجريبية (أ)', teacherName: 'معلم تجريبي', studentCount: 12, schedule: 'الأحد والثلاثاء — بعد العصر', isDemo: true },
  { id: 'demo-c2', name: 'حلقة تجريبية (ب)', teacherName: 'معلمة تجريبية', studentCount: 8, schedule: 'السبت — بعد المغرب', isDemo: true },
];

export const DEMO_ASSIGNMENTS: Assignment[] = [
  { id: 'demo-a1', circleId: 'demo-c1', kind: 'hifz', surahNumber: 67, fromAyah: 1, toAyah: 5, dueDate: '2026-12-12', isDemo: true },
  { id: 'demo-a2', circleId: 'demo-c1', kind: 'muraja', surahNumber: 78, fromAyah: 1, toAyah: 40, dueDate: '2026-12-11', isDemo: true },
  { id: 'demo-a3', circleId: 'demo-c2', kind: 'hifz', surahNumber: 18, fromAyah: 1, toAyah: 10, dueDate: '2026-12-14', isDemo: true },
];

export const DEMO_STUDENTS: StudentProgress[] = [
  { studentName: 'طالب تجريبي ١', memorizedPages: 22, dueReviews: 3, streakDays: 6, isDemo: true },
  { studentName: 'طالب تجريبي ٢', memorizedPages: 9, dueReviews: 1, streakDays: 2, isDemo: true },
  { studentName: 'طالبة تجريبية ٣', memorizedPages: 41, dueReviews: 5, streakDays: 14, isDemo: true },
];

/** Minimal surah-name lookup for the demo fixtures only. */
export const DEMO_SURAH_NAMES: Record<number, string> = { 18: 'الكهف', 67: 'الملك', 78: 'النبأ' };

/** Single source of truth for what is real vs placeholder in the foundation previews. */
export const FOUNDATION_FEATURES: FeatureEntry[] = [
  { id: 'auth', title: 'تسجيل الدخول والملف الشخصي', status: 'available', note: 'مشروع التطوير فقط — حسابات اختبار' },
  { id: 'roles', title: 'صلاحيات المعلم والمشرف', status: 'available', note: 'عبر custom claims فقط، لا يمكن للمستخدم منحها لنفسه' },
  { id: 'mushaf', title: 'المصحف والتنقل بالصفحات والسور', status: 'available', note: 'رواية حفص، ٦٠٤ صفحات، نص مُتحقق منه آليًا — يحتاج مراجعة معلم مؤهل' },
  { id: 'plan', title: 'خطة الحفظ والمراجعة القابلة للتعديل', status: 'available', note: 'القيم الافتراضية مؤقتة حتى جلسة الاكتشاف مع عمر' },
  { id: 'daily', title: 'ورد اليوم: حفظ جديد ومراجعة قريبة وبعيدة', status: 'available', note: 'التقييم ذاتي من الطالب' },
  { id: 'progress', title: 'تسجيل الجلسات والتقدم والمزامنة بين الويب والجوال', status: 'available' },
  { id: 'admin', title: 'رؤية المشرف لبيانات الطلاب (قراءة فقط)', status: 'available', note: 'لدعم الاختبار' },
  { id: 'circles', title: 'الحلقات والمعلمون والتكليفات', status: 'planned', note: 'التصميم قيد المراجعة (RAFIQ-06)' },
  { id: 'practice', title: 'تدريب كتابي بمقارنة النص', status: 'placeholder', note: 'مقارنة نصية فقط — تحتاج مراجعة معلم' },
  { id: 'recitation', title: 'تقييم التسميع الصوتي', status: 'planned', note: 'لا تقييم آلي للتلاوة في هذه المرحلة' },
];
