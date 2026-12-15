export type LessonLength = 1 | 2 | 3; // 1: Short, 2: Normal, 3: Detailed
export type DifficultyLevel = 'very_easy' | 'easy' | 'medium' | 'advanced';
export type LessonFormat =
  | 'simple_explanation'
  | 'bullet_points'
  | 'examples'
  | 'qa'
  | 'important_notes';

export type AudioPlaybackSpeed = 0.75 | 1 | 1.25 | 1.5;
export type SourceFileType = 'image' | 'pdf' | 'camera' | 'text' | 'audio';
export type AudioSourceType = 'mic' | 'upload' | 'tts';

export interface LessonConfig {
  title?: string;
  lengthLevel: LessonLength;
  difficulty: DifficultyLevel;
  formats: LessonFormat[];
  sourceFileId?: string;
}

export interface QaPair {
  question: string;
  answer: string;
}

export interface GeneratedLesson {
  id: string;
  ownerId: string;
  sourceFileId?: string;
  title: string;
  sourceText: string;
  lengthLevel: LessonLength;
  difficulty: DifficultyLevel;
  formats: LessonFormat[];
  narrationScript: string;
  simpleExplanation: string;
  bulletPoints: string[];
  examples: string[];
  qaPairs: QaPair[];
  importantNotes: string[];
  estimatedMinutes: number;
  wordCount: number;
  isSaved: boolean;
  coverImage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OcrPageResult {
  pageNumber: number;
  fileName: string;
  text: string;
  confidence: number;
  qualityScore: number;
  qualityNotes: string;
}

export interface OcrResult {
  text: string;
  pages: OcrPageResult[];
  confidence: number;
  qualityScore: number;
  qualityNotes: string;
  warnings: string[];
}

export interface PdfPageText {
  pageNumber: number;
  text: string;
  charCount: number;
  hasText: boolean;
}

export interface PdfExtractionResult {
  fileName: string;
  pageCount: number;
  text: string;
  pages: PdfPageText[];
  warnings: string[];
}

export interface UploadedDocumentRecord {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  sourceType: SourceFileType;
  pageCount: number;
  extractedText: string;
  qualityScore?: number;
  qualityNotes?: string;
  storagePath?: string;
  downloadUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AudioRecordingRecord {
  id: string;
  ownerId: string;
  lessonId?: string;
  title: string;
  sourceType: AudioSourceType;
  mimeType: string;
  durationSec: number;
  fileSize: number;
  storagePath?: string;
  downloadUrl?: string;
  languageCode: string;
  playbackSpeed: AudioPlaybackSpeed;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceExcerpt?: string;
}

export interface QuizRecord {
  id: string;
  ownerId: string;
  lessonId?: string;
  title: string;
  questions: QuizQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizAnswerEntry {
  questionId: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
}

export interface QuizResultRecord {
  id: string;
  ownerId: string;
  quizId: string;
  lessonId?: string;
  lessonTitle: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  answers: QuizAnswerEntry[];
  completedAt: string;
}

export interface LearningProgressRecord {
  ownerId: string;
  lessonsGenerated: number;
  lessonsCompleted: number;
  audioMinutesListened: number;
  quizzesCompleted: number;
  averageQuizScore: number;
  updatedAt: string;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  preferredVoice?: string;
  preferredLang: 'en-US' | 'az-AZ' | 'tr-TR' | 'auto';
  preferredSpeed: AudioPlaybackSpeed;
  defaultLength: LessonLength;
  defaultDifficulty: DifficultyLevel;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistItem {
  id: string;
  kind: 'lesson_tts' | 'audio_file';
  title: string;
  subtitle: string;
  durationLabel: string;
  estimatedMinutes: number;
  lessonId?: string;
  narrationScript?: string;
  audioUrl?: string;
  coverImage?: string;
  languageCode?: string;
}

// Service Interfaces for future AI-powered drop-in replacement
export interface IOcrService {
  extractTextFromImages(
    inputs: File[],
    options?: {
      language?: string;
      onProgress?: (percent: number, stage: string) => void;
    }
  ): Promise<OcrResult>;
}

export interface IPdfService {
  extractTextFromPdf(
    file: File,
    options?: {
      onProgress?: (percent: number) => void;
    }
  ): Promise<PdfExtractionResult>;
}

export interface ILessonGeneratorService {
  generateLesson(
    sourceText: string,
    config: LessonConfig,
    ownerId?: string
  ): Promise<GeneratedLesson>;
}

export interface IQuizGeneratorService {
  generateQuizFromText(
    sourceText: string,
    title: string,
    count?: number
  ): Promise<QuizQuestion[]>;
}
