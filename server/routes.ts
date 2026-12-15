import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  attachWorkspaceIdentity,
  verifyFirebaseBearerToken,
  type AuthenticatedRequest,
} from './auth.ts';
import { getWorkspace, mutateWorkspace } from './store.ts';
import {
  RuleBasedLessonGeneratorService,
  RuleBasedQuizGeneratorService,
  gradeQuizSubmission,
} from '../src/services/lessonGenerator.ts';
import type {
  AudioPlaybackSpeed,
  DifficultyLevel,
  GeneratedLesson,
  LessonFormat,
  LessonLength,
  QuizQuestion,
} from '../src/types/domain.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/tiff',
  'application/pdf',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const cleanBase = path
      .basename(file.originalname || 'upload.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${cleanBase}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

const lessonService = new RuleBasedLessonGeneratorService();
const quizService = new RuleBasedQuizGeneratorService();

function isValidDifficulty(val: unknown): val is DifficultyLevel {
  return val === 'very_easy' || val === 'easy' || val === 'medium' || val === 'advanced';
}

function isValidLength(val: unknown): val is LessonLength {
  return val === 1 || val === 2 || val === 3;
}

function isValidSpeed(val: unknown): val is AudioPlaybackSpeed {
  return val === 0.75 || val === 1 || val === 1.25 || val === 1.5;
}

const VALID_FORMATS = new Set<LessonFormat>([
  'simple_explanation',
  'bullet_points',
  'examples',
  'qa',
  'important_notes',
]);

export function createApiRouter(): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '2mb' }));

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: 'ai-free-rule-based-v1',
      timestamp: new Date().toISOString(),
    });
  });

  router.post('/auth/verify', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : typeof req.body?.idToken === 'string'
        ? req.body.idToken.trim()
        : '';

    if (!token) {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    try {
      const verified = await verifyFirebaseBearerToken(token);
      res.json(verified);
    } catch {
      res.status(401).json({ error: 'Token verification failed.' });
    }
  });

  // Apply workspace identity to all domain API routes
  router.use(attachWorkspaceIdentity);

  // File upload endpoint (Image, PDF, Audio MP3/WAV/WebM)
  router.post(
    '/uploads',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              error: `File exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`,
            });
            return;
          }
          res.status(400).json({ error: err.message });
          return;
        }
        if (err instanceof Error) {
          res.status(400).json({ error: err.message });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file attached.' });
        return;
      }
      const safeFileName = path.basename(file.filename);
      res.status(201).json({
        fileId: safeFileName,
        fileName: file.originalname.slice(0, 200),
        mimeType: file.mimetype,
        fileSize: file.size,
        storagePath: `uploads/${safeFileName}`,
        downloadUrl: `/api/uploads/file/${encodeURIComponent(safeFileName)}`,
      });
    }
  );

  router.get('/uploads/file/:fileName', (req: Request, res: Response) => {
    const rawParam = Array.isArray(req.params.fileName)
      ? req.params.fileName[0]
      : req.params.fileName;
    const requested = path.basename(String(rawParam || ''));
    if (!requested || !/^[a-zA-Z0-9._-]+$/.test(requested)) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, requested);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // Uploaded document metadata CRUD
  router.get('/uploads/records', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const ws = getWorkspace(ownerId);
    res.json(ws.uploadedFiles);
  });

  router.post('/uploads/records', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 200) : '';
    const extractedText =
      typeof body.extractedText === 'string' ? body.extractedText.slice(0, 100000) : '';

    if (!fileName) {
      res.status(400).json({ error: 'fileName is required.' });
      return;
    }

    const now = new Date().toISOString();
    const record = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.id)
          ? body.id
          : `doc_${Date.now()}`,
      ownerId,
      fileName,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : 'text/plain',
      fileSize: typeof body.fileSize === 'number' ? Math.max(0, body.fileSize) : 0,
      sourceType: (['image', 'pdf', 'camera', 'text', 'audio'].includes(body.sourceType)
        ? body.sourceType
        : 'text') as 'image' | 'pdf' | 'camera' | 'text' | 'audio',
      pageCount:
        typeof body.pageCount === 'number' && body.pageCount >= 1
          ? Math.min(500, Math.round(body.pageCount))
          : 1,
      extractedText,
      qualityScore:
        typeof body.qualityScore === 'number'
          ? Math.max(0, Math.min(100, body.qualityScore))
          : undefined,
      qualityNotes:
        typeof body.qualityNotes === 'string' ? body.qualityNotes.slice(0, 500) : undefined,
      storagePath:
        typeof body.storagePath === 'string' ? body.storagePath.slice(0, 500) : undefined,
      downloadUrl:
        typeof body.downloadUrl === 'string' ? body.downloadUrl.slice(0, 1000) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    mutateWorkspace(ownerId, (ws) => {
      ws.uploadedFiles = [record, ...ws.uploadedFiles.filter((f) => f.id !== record.id)].slice(
        0,
        50
      );
    });
    res.status(201).json(record);
  });

  router.delete('/uploads/records/:id', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    mutateWorkspace(ownerId, (ws) => {
      ws.uploadedFiles = ws.uploadedFiles.filter((f) => f.id !== id);
    });
    res.json({ deleted: true, id });
  });

  // OCR validation & PDF metadata endpoints
  router.post('/ocr/validate', (req: Request, res: Response) => {
    const body = req.body ?? {};
    const width = Number(body.width ?? 0);
    const height = Number(body.height ?? 0);
    const confidence = Number(body.confidence ?? 0);
    const warnings: string[] = [];

    if (width > 0 && (width < 500 || height < 350)) {
      warnings.push('Image resolution is low; retaking closer to the page is recommended.');
    }
    if (confidence > 0 && confidence < 55) {
      warnings.push('OCR confidence is low; manually review extracted text.');
    }

    res.json({
      valid: true,
      recommendedEdit: confidence < 70,
      warnings,
    });
  });

  router.post('/pdf/metadata', (req: Request, res: Response) => {
    const body = req.body ?? {};
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 200) : '';
    const pageCount = Number(body.pageCount ?? 0);
    const charCount = Number(body.charCount ?? 0);

    if (!fileName || pageCount < 1) {
      res.status(400).json({ error: 'Valid fileName and pageCount >= 1 are required.' });
      return;
    }

    res.json({
      fileName,
      pageCount,
      charCount,
      hasSelectableText: charCount >= 20,
    });
  });

  // Rule-based lesson generation endpoint
  router.post('/lessons/generate', async (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};
    const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
    const title = typeof body.title === 'string' ? body.title.slice(0, 200) : '';
    const lengthLevel = isValidLength(body.lengthLevel) ? body.lengthLevel : 2;
    const difficulty = isValidDifficulty(body.difficulty) ? body.difficulty : 'medium';
    const rawFormats: unknown[] = Array.isArray(body.formats) ? body.formats : [];
    const formats = rawFormats.filter(
      (f): f is LessonFormat => typeof f === 'string' && VALID_FORMATS.has(f as LessonFormat)
    );

    if (sourceText.trim().length < 15) {
      res.status(400).json({
        error: 'Provide at least 15 characters of source text to generate a lesson.',
      });
      return;
    }

    try {
      const lesson = await lessonService.generateLesson(
        sourceText.slice(0, 100000),
        {
          title,
          lengthLevel,
          difficulty,
          formats: formats.length > 0 ? formats : ['simple_explanation', 'bullet_points'],
          sourceFileId: typeof body.sourceFileId === 'string' ? body.sourceFileId.slice(0, 128) : '',
        },
        ownerId
      );
      res.json(lesson);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Lesson generation failed.',
      });
    }
  });

  // Saved lessons CRUD
  router.get('/lessons', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).lessons);
  });

  router.post('/lessons', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body as Partial<GeneratedLesson>;
    if (!body?.title || !body?.sourceText) {
      res.status(400).json({ error: 'Lesson title and sourceText are required.' });
      return;
    }

    const now = new Date().toISOString();
    const lesson: GeneratedLesson = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.id)
          ? body.id
          : `lesson_${Date.now()}`,
      ownerId,
      sourceFileId: typeof body.sourceFileId === 'string' ? body.sourceFileId.slice(0, 128) : '',
      title: String(body.title).slice(0, 200),
      sourceText: String(body.sourceText).slice(0, 100000),
      lengthLevel: isValidLength(body.lengthLevel) ? body.lengthLevel : 2,
      difficulty: isValidDifficulty(body.difficulty) ? body.difficulty : 'medium',
      formats: Array.isArray(body.formats) ? body.formats.slice(0, 5) : ['simple_explanation'],
      narrationScript: String(body.narrationScript || body.sourceText).slice(0, 120000),
      simpleExplanation: String(body.simpleExplanation || '').slice(0, 40000),
      bulletPoints: Array.isArray(body.bulletPoints) ? body.bulletPoints.slice(0, 50) : [],
      examples: Array.isArray(body.examples) ? body.examples.slice(0, 20) : [],
      qaPairs: Array.isArray(body.qaPairs) ? body.qaPairs.slice(0, 20) : [],
      importantNotes: Array.isArray(body.importantNotes) ? body.importantNotes.slice(0, 30) : [],
      estimatedMinutes: typeof body.estimatedMinutes === 'number' ? body.estimatedMinutes : 1,
      wordCount: typeof body.wordCount === 'number' ? body.wordCount : 0,
      isSaved: true,
      coverImage: typeof body.coverImage === 'string' ? body.coverImage.slice(0, 500) : undefined,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
      updatedAt: now,
    };

    mutateWorkspace(ownerId, (ws) => {
      ws.lessons = [lesson, ...ws.lessons.filter((l) => l.id !== lesson.id)].slice(0, 50);
    });
    res.status(201).json(lesson);
  });

  router.patch('/lessons/:id', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    const body = req.body ?? {};
    let updated: GeneratedLesson | null = null;

    mutateWorkspace(ownerId, (ws) => {
      ws.lessons = ws.lessons.map((l) => {
        if (l.id !== id) return l;
        updated = {
          ...l,
          ...(typeof body.title === 'string' && body.title.trim()
            ? { title: body.title.trim().slice(0, 200) }
            : {}),
          ...(typeof body.sourceText === 'string' && body.sourceText.trim()
            ? { sourceText: body.sourceText.slice(0, 100000) }
            : {}),
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    res.json(updated);
  });

  router.delete('/lessons/:id', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    mutateWorkspace(ownerId, (ws) => {
      ws.lessons = ws.lessons.filter((l) => l.id !== id);
    });
    res.json({ deleted: true, id });
  });

  // Audio management CRUD
  router.get('/audio', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).audioRecordings);
  });

  router.post('/audio', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
    if (!title) {
      res.status(400).json({ error: 'Audio title is required.' });
      return;
    }

    const now = new Date().toISOString();
    const rec = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.id)
          ? body.id
          : `aud_${Date.now()}`,
      ownerId,
      lessonId: typeof body.lessonId === 'string' ? body.lessonId.slice(0, 128) : '',
      title,
      sourceType: (['mic', 'upload', 'tts'].includes(body.sourceType)
        ? body.sourceType
        : 'upload') as 'mic' | 'upload' | 'tts',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : 'audio/mpeg',
      durationSec: typeof body.durationSec === 'number' ? Math.max(0, body.durationSec) : 0,
      fileSize: typeof body.fileSize === 'number' ? Math.max(0, body.fileSize) : 0,
      storagePath:
        typeof body.storagePath === 'string' ? body.storagePath.slice(0, 500) : undefined,
      downloadUrl:
        typeof body.downloadUrl === 'string' ? body.downloadUrl.slice(0, 1000) : undefined,
      languageCode:
        typeof body.languageCode === 'string' ? body.languageCode.slice(0, 32) : 'en-US',
      playbackSpeed: isValidSpeed(body.playbackSpeed) ? body.playbackSpeed : (1 as const),
      createdAt: now,
      updatedAt: now,
    };

    mutateWorkspace(ownerId, (ws) => {
      ws.audioRecordings = [rec, ...ws.audioRecordings.filter((a) => a.id !== rec.id)].slice(
        0,
        50
      );
    });
    res.status(201).json(rec);
  });

  router.patch('/audio/:id', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    const body = req.body ?? {};
    let found = false;

    mutateWorkspace(ownerId, (ws) => {
      ws.audioRecordings = ws.audioRecordings.map((a) => {
        if (a.id !== id) return a;
        found = true;
        return {
          ...a,
          ...(typeof body.title === 'string' && body.title.trim()
            ? { title: body.title.trim().slice(0, 200) }
            : {}),
          ...(isValidSpeed(body.playbackSpeed) ? { playbackSpeed: body.playbackSpeed } : {}),
          updatedAt: new Date().toISOString(),
        };
      });
    });

    if (!found) {
      res.status(404).json({ error: 'Audio recording not found.' });
      return;
    }
    res.json({ updated: true, id });
  });

  router.delete('/audio/:id', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    mutateWorkspace(ownerId, (ws) => {
      ws.audioRecordings = ws.audioRecordings.filter((a) => a.id !== id);
    });
    res.json({ deleted: true, id });
  });

  // Quiz endpoints
  router.post('/quizzes/generate', async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const sourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
    const title = typeof body.title === 'string' ? body.title.slice(0, 200) : 'Study Quiz';
    const count = typeof body.count === 'number' ? Math.min(12, Math.max(1, body.count)) : 5;

    if (sourceText.trim().length < 25) {
      res.status(400).json({
        error: 'Provide at least 25 characters of lesson text to generate quiz questions.',
      });
      return;
    }

    try {
      const questions = await quizService.generateQuizFromText(sourceText, title, count);
      res.json({ title, questions });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Quiz generation failed.',
      });
    }
  });

  router.get('/quizzes', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).quizzes);
  });

  router.post('/quizzes', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
    const questions = Array.isArray(body.questions) ? (body.questions as QuizQuestion[]) : [];

    if (!title || questions.length === 0) {
      res.status(400).json({ error: 'Quiz title and at least one question are required.' });
      return;
    }

    const now = new Date().toISOString();
    const quiz = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.id)
          ? body.id
          : `quiz_${Date.now()}`,
      ownerId,
      lessonId: typeof body.lessonId === 'string' ? body.lessonId.slice(0, 128) : '',
      title,
      questions: questions.slice(0, 20),
      createdAt: now,
      updatedAt: now,
    };

    mutateWorkspace(ownerId, (ws) => {
      ws.quizzes = [quiz, ...ws.quizzes.filter((q) => q.id !== quiz.id)].slice(0, 50);
    });
    res.status(201).json(quiz);
  });

  router.post('/quizzes/:id/grade', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const id = String(req.params.id || '');
    const body = req.body ?? {};
    const ws = getWorkspace(ownerId);
    const storedQuiz = ws.quizzes.find((q) => q.id === id);
    const questions = Array.isArray(body.questions)
      ? (body.questions as QuizQuestion[])
      : storedQuiz?.questions;

    if (!questions || questions.length === 0) {
      res.status(404).json({ error: 'Quiz questions not found.' });
      return;
    }

    const selectedIndices = Array.isArray(body.selectedIndices)
      ? body.selectedIndices.map((v: unknown) => (typeof v === 'number' ? v : -1))
      : [];

    const graded = gradeQuizSubmission(questions, selectedIndices);
    const result = {
      id: `qres_${Date.now()}`,
      ownerId,
      quizId: id,
      lessonId: storedQuiz?.lessonId ?? (typeof body.lessonId === 'string' ? body.lessonId : ''),
      lessonTitle:
        storedQuiz?.title ??
        (typeof body.lessonTitle === 'string' ? body.lessonTitle.slice(0, 200) : 'Quiz'),
      ...graded,
      completedAt: new Date().toISOString(),
    };

    mutateWorkspace(ownerId, (current) => {
      current.quizResults = [result, ...current.quizResults].slice(0, 50);
    });

    res.status(201).json(result);
  });

  router.get('/quiz-results', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).quizResults);
  });

  router.post('/quiz-results', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};
    if (!body.quizId || !body.lessonTitle) {
      res.status(400).json({ error: 'quizId and lessonTitle are required.' });
      return;
    }

    const result = {
      id:
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(body.id)
          ? body.id
          : `qres_${Date.now()}`,
      ownerId,
      quizId: String(body.quizId).slice(0, 128),
      lessonId: typeof body.lessonId === 'string' ? body.lessonId.slice(0, 128) : '',
      lessonTitle: String(body.lessonTitle).slice(0, 200),
      score: typeof body.score === 'number' ? Math.max(0, body.score) : 0,
      totalQuestions: typeof body.totalQuestions === 'number' ? Math.max(1, body.totalQuestions) : 1,
      percentage: typeof body.percentage === 'number' ? Math.max(0, Math.min(100, body.percentage)) : 0,
      answers: Array.isArray(body.answers) ? body.answers.slice(0, 20) : [],
      completedAt: new Date().toISOString(),
    };

    mutateWorkspace(ownerId, (ws) => {
      ws.quizResults = [result, ...ws.quizResults].slice(0, 50);
    });
    res.status(201).json(result);
  });

  // Profile & settings endpoints
  router.get('/profile', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).profile);
  });

  router.put('/profile', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};

    const updated = mutateWorkspace(ownerId, (ws) => {
      ws.profile = {
        ...ws.profile,
        ...(typeof body.displayName === 'string' && body.displayName.trim()
          ? { displayName: body.displayName.trim().slice(0, 120) }
          : {}),
        ...(typeof body.preferredVoice === 'string'
          ? { preferredVoice: body.preferredVoice.slice(0, 120) }
          : {}),
        ...(body.preferredLang === 'en-US' ||
        body.preferredLang === 'az-AZ' ||
        body.preferredLang === 'tr-TR' ||
        body.preferredLang === 'auto'
          ? { preferredLang: body.preferredLang }
          : {}),
        ...(isValidSpeed(body.preferredSpeed) ? { preferredSpeed: body.preferredSpeed } : {}),
        ...(isValidLength(body.defaultLength) ? { defaultLength: body.defaultLength } : {}),
        ...(isValidDifficulty(body.defaultDifficulty)
          ? { defaultDifficulty: body.defaultDifficulty }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      return ws.profile;
    });

    res.json(updated);
  });

  // Learning progress endpoints
  router.get('/progress', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    res.json(getWorkspace(ownerId).progress);
  });

  router.put('/progress', (req: Request, res: Response) => {
    const { ownerId } = req as AuthenticatedRequest;
    const body = req.body ?? {};

    const updated = mutateWorkspace(ownerId, (ws) => {
      ws.progress = {
        ownerId,
        lessonsGenerated:
          typeof body.lessonsGenerated === 'number'
            ? Math.max(0, Math.round(body.lessonsGenerated))
            : ws.progress.lessonsGenerated,
        lessonsCompleted:
          typeof body.lessonsCompleted === 'number'
            ? Math.max(0, Math.round(body.lessonsCompleted))
            : ws.progress.lessonsCompleted,
        audioMinutesListened:
          typeof body.audioMinutesListened === 'number'
            ? Math.max(0, Number(body.audioMinutesListened.toFixed(1)))
            : ws.progress.audioMinutesListened,
        quizzesCompleted:
          typeof body.quizzesCompleted === 'number'
            ? Math.max(0, Math.round(body.quizzesCompleted))
            : ws.progress.quizzesCompleted,
        averageQuizScore:
          typeof body.averageQuizScore === 'number'
            ? Math.max(0, Math.min(100, Number(body.averageQuizScore.toFixed(1))))
            : ws.progress.averageQuizScore,
        updatedAt: new Date().toISOString(),
      };
      return ws.progress;
    });

    res.json(updated);
  });

  return router;
}
