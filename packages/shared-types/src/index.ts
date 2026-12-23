/**
 * @rafiq/shared-types — domain types shared by mobile, web and admin.
 * Pure type definitions: no runtime code, no dependencies.
 */

/** Roles are granted ONLY through Firebase Auth custom claims set by a trusted backend. */
export type Role = 'student' | 'teacher' | 'admin';

export type FirebaseMode = 'demo' | 'emulator' | 'dev';

/** Firestore: users/{uid}. Must stay in sync with firestore.rules. */
export interface UserProfile {
  displayName: string;
  /** Server timestamp at creation; clients cannot forge it. */
  createdAt: unknown;
}

export interface AuthIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
  roles: Role[];
}

/** Marks any record that is placeholder/test data and must never be mistaken for real data. */
export interface DemoMarked {
  isDemo: true;
}

export interface Circle extends Partial<DemoMarked> {
  id: string;
  name: string;
  teacherName: string;
  studentCount: number;
  schedule: string;
}

export type AssignmentKind = 'hifz' | 'muraja';

export interface Assignment extends Partial<DemoMarked> {
  id: string;
  circleId: string;
  kind: AssignmentKind;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  dueDate: string; // ISO date (YYYY-MM-DD)
}

export interface StudentProgress extends Partial<DemoMarked> {
  studentName: string;
  memorizedPages: number;
  dueReviews: number;
  streakDays: number;
}

export type FeatureStatus = 'available' | 'placeholder' | 'planned';

export interface FeatureEntry {
  id: string;
  title: string;
  status: FeatureStatus;
  note?: string;
}
