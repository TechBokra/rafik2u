import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ensureHadithLibraryLoaded,
  forceResyncHadithLibrary,
  getHadithById,
  searchHadithLibrary,
} from './server/hadithLibraryStore.ts';
import {
  getCurriculumItemById,
  getCurriculumItemByIndex,
  getHadithCurriculumMeta,
  invalidateHadithCurriculumCache,
  listCurriculumItems,
} from './server/hadithCurriculumStore.ts';
import {
  analyzeRecitationAudio,
  isSupportedAudioMimeType,
} from './server/recitationAnalyzer.ts';
import { attachLiveRecitationWebSocket } from './server/liveRecitationSocket.ts';
import { getSpeechCapabilities } from './server/speechToTextV2.ts';
import {
  authenticateIncomingRequest,
  clearSessionCookie,
  confirmPasswordReset,
  getAuthProvidersInfo,
  loadUserAccountSnapshot,
  loginWithGoogleIdToken,
  loginWithPassword,
  registerAccount,
  requestPasswordReset,
  revokeSessionToken,
  saveUserAccountSnapshot,
  setSessionCookie,
  verifyMutationOriginOrHeader,
} from './server/authStore.ts';
import { createFreshAccountSnapshot } from './src/utils/accountSnapshotFactory.ts';
import type {
  AcceptableNarrationOption,
  AccountProgressSnapshot,
  HadithBookId,
  HadithRecordClassification,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface AnalyzeRecitationRequest {
  audioBase64?: string;
  mimeType?: string;
  subjectMode?: 'quran' | 'hadith';
  surahNumber?: number;
  surahName?: string;
  fromAyah?: number;
  toAyah?: number;
  referenceText?: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  acceptableNarrations?: AcceptableNarrationOption[];
  maxAllowedConfirmedErrors?: number;
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  // Auth & Per-User Account Endpoints
  app.get('/api/auth/providers', (_req, res) => {
    res.json(getAuthProvidersInfo());
  });

  app.get('/api/auth/me', (req, res) => {
    const auth = authenticateIncomingRequest(req);
    if (!auth) {
      res.status(200).json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: auth.user, token: auth.token });
  });

  app.post('/api/auth/register', (req, res) => {
    try {
      const { name, email, password } = (req.body ?? {}) as {
        name?: string;
        email?: string;
        password?: string;
      };
      const result = registerAccount({
        name: String(name ?? ''),
        email: String(email ?? ''),
        password: String(password ?? ''),
      });
      const initialSnapshot = createFreshAccountSnapshot({
        userId: result.user.id,
        userName: result.user.name,
      });
      saveUserAccountSnapshot(result.user.id, initialSnapshot);
      setSessionCookie(req, res, result.token);
      res.status(201).json({
        user: result.user,
        token: result.token,
        snapshot: initialSnapshot,
      });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : 'تعذر إنشاء الحساب الجديد.',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const { email, password } = (req.body ?? {}) as {
        email?: string;
        password?: string;
      };
      const result = loginWithPassword({
        email: String(email ?? ''),
        password: String(password ?? ''),
      });
      setSessionCookie(req, res, result.token);
      const snapshot =
        loadUserAccountSnapshot(result.user.id) ??
        saveUserAccountSnapshot(
          result.user.id,
          createFreshAccountSnapshot({
            userId: result.user.id,
            userName: result.user.name,
          })
        );
      res.json({
        user: result.user,
        token: result.token,
        snapshot,
      });
    } catch (error) {
      res.status(401).json({
        error:
          error instanceof Error
            ? error.message
            : 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      });
    }
  });

  app.post('/api/auth/google', async (req, res) => {
    try {
      const { idToken } = (req.body ?? {}) as { idToken?: string };
      const result = await loginWithGoogleIdToken(String(idToken ?? ''));
      setSessionCookie(req, res, result.token);
      const snapshot =
        loadUserAccountSnapshot(result.user.id) ??
        saveUserAccountSnapshot(
          result.user.id,
          createFreshAccountSnapshot({
            userId: result.user.id,
            userName: result.user.name,
          })
        );
      res.json({
        user: result.user,
        token: result.token,
        snapshot,
      });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر تسجيل الدخول بحساب Google.',
      });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!verifyMutationOriginOrHeader(req)) {
      res.status(403).json({ error: 'طلب غير مصرح به.' });
      return;
    }
    const auth = authenticateIncomingRequest(req);
    if (auth?.token) {
      revokeSessionToken(auth.token);
    }
    clearSessionCookie(req, res);
    res.json({ success: true });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    try {
      const { email } = (req.body ?? {}) as { email?: string };
      const result = requestPasswordReset(String(email ?? ''));
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر بدء استعادة كلمة المرور.',
      });
    }
  });

  app.post('/api/auth/reset-password', (req, res) => {
    try {
      const { email, resetCode, newPassword } = (req.body ?? {}) as {
        email?: string;
        resetCode?: string;
        newPassword?: string;
      };
      const result = confirmPasswordReset({
        email: String(email ?? ''),
        resetCode: String(resetCode ?? ''),
        newPassword: String(newPassword ?? ''),
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر تحديث كلمة المرور.',
      });
    }
  });

  app.get('/api/account/data', (req, res) => {
    const auth = authenticateIncomingRequest(req);
    if (!auth) {
      res.status(401).json({
        error: 'يجب تسجيل الدخول للوصول إلى بيانات الحساب المحفوظة.',
      });
      return;
    }
    const snapshot =
      loadUserAccountSnapshot(auth.user.id) ??
      saveUserAccountSnapshot(
        auth.user.id,
        createFreshAccountSnapshot({
          userId: auth.user.id,
          userName: auth.user.name,
        })
      );
    res.json({ user: auth.user, snapshot });
  });

  app.put('/api/account/data', (req, res) => {
    if (!verifyMutationOriginOrHeader(req)) {
      res.status(403).json({ error: 'طلب حفظ غير مصرح به.' });
      return;
    }
    const auth = authenticateIncomingRequest(req);
    if (!auth) {
      res.status(401).json({
        error: 'يجب تسجيل الدخول لحفظ التقدم والنقاط.',
      });
      return;
    }
    try {
      const body = req.body as { snapshot?: AccountProgressSnapshot } | null;
      if (!body || !body.snapshot || typeof body.snapshot !== 'object') {
        res.status(400).json({ error: 'بيانات الحساب المرسلة غير صالحة.' });
        return;
      }
      // Enforce ownership strictly by deriving userId only from authenticated session
      const incoming = body.snapshot;
      const sanitized: AccountProgressSnapshot = {
        ...incoming,
        hadithUserState: {
          ...incoming.hadithUserState,
          userId: auth.user.id,
        },
      };
      const saved = saveUserAccountSnapshot(auth.user.id, sanitized);
      res.json({ snapshot: saved });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error ? error.message : 'تعذر حفظ بيانات الحساب.',
      });
    }
  });

  app.get('/api/speech/capabilities', (_req, res) => {
    res.json(getSpeechCapabilities());
  });

  app.get('/api/hadith-library/summary', async (_req, res) => {
    try {
      const store = await ensureHadithLibraryLoaded();
      res.json(store.manifest);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر تحميل بيانات المكتبة الحديثية.',
      });
    }
  });

  app.get('/api/hadith-library/search', async (req, res) => {
    try {
      const bookParam = String(req.query.book ?? 'all');
      const book: 'all' | HadithBookId =
        bookParam === 'bukhari' ||
        bookParam === 'muslim' ||
        bookParam === 'ibnmajah'
          ? bookParam
          : 'all';

      const classParam = String(req.query.classification ?? 'all');
      const classification: 'all' | HadithRecordClassification =
        classParam === 'prophetic_hadith' || classParam === 'athar_or_intro'
          ? classParam
          : 'all';

      const chapterRaw = req.query.chapterId;
      const chapterId =
        chapterRaw !== undefined &&
        chapterRaw !== '' &&
        !Number.isNaN(Number(chapterRaw))
          ? Number(chapterRaw)
          : null;

      const result = await searchHadithLibrary({
        book,
        chapterId,
        narrator: req.query.narrator ? String(req.query.narrator) : '',
        topic: req.query.topic ? String(req.query.topic) : '',
        grade: req.query.grade ? String(req.query.grade) : '',
        classification,
        q: req.query.q ? String(req.query.q) : '',
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 15,
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر البحث في المكتبة الحديثية.',
      });
    }
  });

  app.get('/api/hadith-library/item/:id', async (req, res) => {
    try {
      const item = await getHadithById(String(req.params.id));
      if (!item) {
        res.status(404).json({ error: 'السجل غير موجود في المكتبة.' });
        return;
      }
      res.json(item);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر جلب تفاصيل الحديث.',
      });
    }
  });

  app.post('/api/hadith-library/sync', async (_req, res) => {
    try {
      const manifest = await forceResyncHadithLibrary();
      invalidateHadithCurriculumCache();
      res.json(manifest);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر تحديث ومزامنة المكتبة الحديثية.',
      });
    }
  });

  app.get('/api/hadith-curriculum/meta', async (_req, res) => {
    try {
      const manifest = await getHadithCurriculumMeta();
      res.json(manifest);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر تحميل فهرس خطة حفظ الحديث.',
      });
    }
  });

  app.get('/api/hadith-curriculum/item/:index', async (req, res) => {
    try {
      const idx = Number(req.params.index);
      if (Number.isNaN(idx) || idx < 1) {
        res.status(400).json({ error: 'رقم الحديث في الخطة غير صالح.' });
        return;
      }
      const result = await getCurriculumItemByIndex(idx);
      if (!result.item) {
        res.status(404).json({ error: 'الحديث غير موجود في هذا الترتيب.' });
        return;
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر جلب حديث الخطة.',
      });
    }
  });

  app.get('/api/hadith-curriculum/by-id/:id', async (req, res) => {
    try {
      const result = await getCurriculumItemById(String(req.params.id));
      if (!result.item) {
        res.status(404).json({ error: 'الحديث غير موجود في المكتبة الموحدة.' });
        return;
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر جلب الحديث الموحد.',
      });
    }
  });

  app.get('/api/hadith-curriculum/list', async (req, res) => {
    try {
      const bookParam = String(req.query.book ?? 'all');
      const book: 'all' | HadithBookId =
        bookParam === 'bukhari' ||
        bookParam === 'muslim' ||
        bookParam === 'ibnmajah'
          ? bookParam
          : 'all';
      const result = await listCurriculumItems({
        book,
        q: req.query.q ? String(req.query.q) : '',
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'تعذر عرض قائمة خطة الأحاديث.',
      });
    }
  });

  app.post('/api/analyze-recitation', async (req, res) => {
    const auth = authenticateIncomingRequest(req);
    if (!auth) {
      res.status(401).json({
        error:
          'التسميع الصوتي متاح بعد تسجيل الدخول. سجل حسابك حتى تتمكن من استخدام الميكروفون وحفظ نتائج تسميعك.',
      });
      return;
    }
    try {
      const body = req.body as AnalyzeRecitationRequest;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'audio/webm';
      const subjectMode: 'quran' | 'hadith' =
        body.subjectMode === 'hadith' ? 'hadith' : 'quran';
      const referenceText =
        typeof body.referenceText === 'string' ? body.referenceText.trim() : '';
      const surahNumber =
        typeof body.surahNumber === 'number' &&
        Number.isFinite(body.surahNumber) &&
        body.surahNumber >= 1 &&
        body.surahNumber <= 114
          ? Math.floor(body.surahNumber)
          : undefined;
      const surahName =
        typeof body.surahName === 'string' && body.surahName.trim()
          ? body.surahName.trim()
          : 'السورة المختارة';
      const fromAyah =
        typeof body.fromAyah === 'number' && Number.isFinite(body.fromAyah)
          ? body.fromAyah
          : 1;
      const toAyah =
        typeof body.toAyah === 'number' && Number.isFinite(body.toAyah)
          ? body.toAyah
          : fromAyah;

      if (!audioBase64 || !referenceText) {
        res.status(400).json({
          error: 'الرجاء توفير التسجيل الصوتي ونص الآيات المرجعي للمقارنة.',
        });
        return;
      }

      if (!isSupportedAudioMimeType(mimeType)) {
        res.status(400).json({
          error: 'صيغة التسجيل الصوتي غير مدعومة للتحليل.',
        });
        return;
      }

      const ayahBoundaries = Array.isArray(body.ayahBoundaries)
        ? body.ayahBoundaries
            .filter(
              (b): b is { ayahNumber: number; text: string } =>
                Boolean(b) &&
                typeof b.ayahNumber === 'number' &&
                Number.isFinite(b.ayahNumber) &&
                typeof b.text === 'string' &&
                b.text.trim().length > 0
            )
            .slice(0, 50)
        : undefined;

      const acceptableNarrations = Array.isArray(body.acceptableNarrations)
        ? body.acceptableNarrations
            .filter(
              (n) =>
                Boolean(n) &&
                typeof n.id === 'string' &&
                typeof n.bookTitle === 'string' &&
                typeof n.text === 'string' &&
                n.text.trim().length > 0
            )
            .slice(0, 8)
        : undefined;

      const maxAllowedConfirmedErrors =
        typeof body.maxAllowedConfirmedErrors === 'number' &&
        Number.isFinite(body.maxAllowedConfirmedErrors)
          ? Math.max(0, Math.floor(body.maxAllowedConfirmedErrors))
          : 0;

      const report = await analyzeRecitationAudio({
        audioBase64,
        mimeType,
        subjectMode,
        surahNumber,
        surahName,
        fromAyah,
        toAyah,
        referenceText,
        ayahBoundaries,
        acceptableNarrations,
        maxAllowedConfirmedErrors,
      });

      res.json(report);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'حدث خطأ غير متوقع أثناء تحليل التسجيل الصوتي.';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  attachLiveRecitationWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Rifq server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
