import fs from 'node:fs';
import path from 'node:path';
import type {
  AudioRecordingRecord,
  GeneratedLesson,
  LearningProgressRecord,
  QuizRecord,
  QuizResultRecord,
  UploadedDocumentRecord,
  UserProfileRecord,
} from '../src/types/domain.ts';

export interface WorkspaceSnapshot {
  profile: UserProfileRecord;
  uploadedFiles: UploadedDocumentRecord[];
  lessons: GeneratedLesson[];
  audioRecordings: AudioRecordingRecord[];
  quizzes: QuizRecord[];
  quizResults: QuizResultRecord[];
  progress: LearningProgressRecord;
}

function getDataDir(): string {
  return process.env.WORKSPACE_DATA_DIR
    ? path.resolve(process.env.WORKSPACE_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
}

function getStoreFile(): string {
  const dir = getDataDir();
  return path.resolve(dir, 'workspace-store.json');
}

function ensureDataDir(): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function createDefaultSnapshot(ownerId: string): WorkspaceSnapshot {
  const now = new Date().toISOString();
  return {
    profile: {
      uid: ownerId,
      displayName: ownerId === 'guest' ? 'Commuter Guest' : 'Learner',
      email: ownerId === 'guest' ? 'guest@local.studio' : '',
      preferredVoice: '',
      preferredLang: 'en-US',
      preferredSpeed: 1,
      defaultLength: 2,
      defaultDifficulty: 'medium',
      createdAt: now,
      updatedAt: now,
    },
    uploadedFiles: [],
    lessons: [],
    audioRecordings: [],
    quizzes: [],
    quizResults: [],
    progress: {
      ownerId,
      lessonsGenerated: 0,
      lessonsCompleted: 0,
      audioMinutesListened: 0,
      quizzesCompleted: 0,
      averageQuizScore: 0,
      updatedAt: now,
    },
  };
}

function readAllStores(): Record<string, WorkspaceSnapshot> {
  ensureDataDir();
  const storeFile = getStoreFile();
  if (!fs.existsSync(storeFile)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(storeFile, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllStores(stores: Record<string, WorkspaceSnapshot>): void {
  ensureDataDir();
  const dataDir = getDataDir();
  const safePath = path.resolve(dataDir, 'workspace-store.json');
  if (!safePath.startsWith(dataDir + path.sep)) {
    throw new Error('Invalid store path.');
  }
  fs.writeFileSync(safePath, JSON.stringify(stores, null, 2), 'utf-8');
}

export function getWorkspace(ownerId: string): WorkspaceSnapshot {
  const safeId = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'guest';
  const stores = readAllStores();
  if (!stores[safeId]) {
    stores[safeId] = createDefaultSnapshot(safeId);
    writeAllStores(stores);
  }
  return stores[safeId];
}

export function mutateWorkspace<T>(
  ownerId: string,
  mutator: (snapshot: WorkspaceSnapshot) => T
): T {
  const safeId = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'guest';
  const stores = readAllStores();
  if (!stores[safeId]) {
    stores[safeId] = createDefaultSnapshot(safeId);
  }
  const result = mutator(stores[safeId]);
  writeAllStores(stores);
  return result;
}
