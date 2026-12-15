import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from '../firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type {
  AudioRecordingRecord,
  GeneratedLesson,
  LearningProgressRecord,
  QuizQuestion,
  QuizRecord,
  QuizResultRecord,
  UploadedDocumentRecord,
  UserProfileRecord,
} from '../types/domain';

function tsToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return (value as Timestamp).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function getWorkspaceHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function getOptionalIdToken(): Promise<string | null> {
  try {
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {
    return null;
  }
  return null;
}

export async function uploadFileToBackendOrStorage(
  file: Blob,
  fileName: string,
  mimeType: string,
  sourceType: 'image' | 'pdf' | 'camera' | 'audio'
): Promise<{ storagePath: string; downloadUrl: string; fileSize: number }> {
  const uid = auth.currentUser?.uid;
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  const objectName = `${Date.now()}_${safeName}`;

  if (uid) {
    try {
      const storagePath = `users/${uid}/${sourceType}/${objectName}`;
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, file, { contentType: mimeType });
      const downloadUrl = await getDownloadURL(storageRef);
      return { storagePath, downloadUrl, fileSize: file.size };
    } catch {
      // Fallback to server-side upload endpoint if Firebase Storage bucket rules/CORS are unconfigured
    }
  }

  const formData = new FormData();
  formData.append('file', file, safeName);
  formData.append('sourceType', sourceType);

  const token = await getOptionalIdToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Upload failed' }));
    throw new Error(err.error || 'File upload failed');
  }
  const data = await res.json();
  return {
    storagePath: data.storagePath,
    downloadUrl: data.downloadUrl,
    fileSize: data.fileSize ?? file.size,
  };
}

export const databaseService = {
  // User profile
  async getOrCreateProfile(
    uid: string,
    displayName: string,
    email: string
  ): Promise<UserProfileRecord> {
    if (auth.currentUser) {
      const path = 'users';
      const userRef = doc(db, path, uid);
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const d = snap.data();
          return {
            uid: d.uid,
            displayName: d.displayName,
            email: d.email,
            preferredVoice: d.preferredVoice ?? '',
            preferredLang: d.preferredLang ?? 'en-US',
            preferredSpeed: d.preferredSpeed ?? 1,
            defaultLength: d.defaultLength ?? 2,
            defaultDifficulty: d.defaultDifficulty ?? 'medium',
            createdAt: tsToIso(d.createdAt),
            updatedAt: tsToIso(d.updatedAt),
          };
        }

        const payload = {
          uid,
          displayName: displayName.slice(0, 120) || 'Learner',
          email: email.slice(0, 254),
          preferredVoice: '',
          preferredLang: 'en-US' as const,
          preferredSpeed: 1 as const,
          defaultLength: 2 as const,
          defaultDifficulty: 'medium' as const,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, payload);
        const now = new Date().toISOString();
        return {
          ...payload,
          createdAt: now,
          updatedAt: now,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `${path}/${uid}`);
      }
    }

    const res = await fetch('/api/profile');
    if (res.ok) return res.json();
    const now = new Date().toISOString();
    return {
      uid: 'guest',
      displayName: 'Commuter Guest',
      email: 'guest@local.studio',
      preferredLang: 'en-US',
      preferredSpeed: 1,
      defaultLength: 2,
      defaultDifficulty: 'medium',
      createdAt: now,
      updatedAt: now,
    };
  },

  async updateProfile(profile: Partial<UserProfileRecord>): Promise<UserProfileRecord> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'users';
      try {
        await updateDoc(doc(db, path, uid), {
          ...(profile.displayName ? { displayName: profile.displayName.slice(0, 120) } : {}),
          ...(profile.preferredVoice !== undefined
            ? { preferredVoice: profile.preferredVoice.slice(0, 120) }
            : {}),
          ...(profile.preferredLang ? { preferredLang: profile.preferredLang } : {}),
          ...(profile.preferredSpeed ? { preferredSpeed: profile.preferredSpeed } : {}),
          ...(profile.defaultLength ? { defaultLength: profile.defaultLength } : {}),
          ...(profile.defaultDifficulty
            ? { defaultDifficulty: profile.defaultDifficulty }
            : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `${path}/${uid}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify(profile),
    });
    if (!res.ok) throw new Error('Failed to save profile settings.');
    return res.json();
  },

  // Uploaded files
  async listUploadedFiles(): Promise<UploadedDocumentRecord[]> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'uploadedFiles';
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', uid),
          limit(50)
        );
        const snap = await getDocs(q);
        return snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: data.ownerId,
              fileName: data.fileName,
              mimeType: data.mimeType,
              fileSize: data.fileSize,
              sourceType: data.sourceType,
              pageCount: data.pageCount,
              extractedText: data.extractedText,
              qualityScore: data.qualityScore,
              qualityNotes: data.qualityNotes,
              storagePath: data.storagePath,
              downloadUrl: data.downloadUrl,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            } as UploadedDocumentRecord;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }

    const res = await fetch('/api/uploads/records');
    if (!res.ok) return [];
    return res.json();
  },

  async saveUploadedFile(
    record: Omit<UploadedDocumentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<UploadedDocumentRecord> {
    const uid = auth.currentUser?.uid;
    const id = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (uid) {
      const path = 'uploadedFiles';
      try {
        await setDoc(doc(db, path, id), {
          ownerId: uid,
          fileName: record.fileName.slice(0, 200),
          mimeType: record.mimeType.slice(0, 100),
          fileSize: Math.min(26214400, Math.max(0, Math.round(record.fileSize))),
          sourceType: record.sourceType,
          pageCount: Math.min(500, Math.max(1, Math.round(record.pageCount))),
          extractedText: record.extractedText.slice(0, 100000),
          ...(typeof record.qualityScore === 'number'
            ? { qualityScore: Math.max(0, Math.min(100, record.qualityScore)) }
            : {}),
          ...(record.qualityNotes
            ? { qualityNotes: record.qualityNotes.slice(0, 500) }
            : {}),
          ...(record.storagePath ? { storagePath: record.storagePath.slice(0, 500) } : {}),
          ...(record.downloadUrl ? { downloadUrl: record.downloadUrl.slice(0, 1000) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const now = new Date().toISOString();
        return { ...record, id, ownerId: uid, createdAt: now, updatedAt: now };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/uploads/records', {
      method: 'POST',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify({ ...record, id }),
    });
    if (!res.ok) throw new Error('Failed to save uploaded document record.');
    return res.json();
  },

  async deleteUploadedFile(id: string): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'uploadedFiles';
      try {
        await deleteDoc(doc(db, path, id));
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `${path}/${id}`);
      }
    }
    const token = await getOptionalIdToken();
    await fetch(`/api/uploads/records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getWorkspaceHeaders(token),
    });
  },

  // Lessons
  async listLessons(): Promise<GeneratedLesson[]> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'lessons';
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', uid),
          limit(50)
        );
        const snap = await getDocs(q);
        return snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: data.ownerId,
              sourceFileId: data.sourceFileId ?? '',
              title: data.title,
              sourceText: data.sourceText,
              lengthLevel: data.lengthLevel,
              difficulty: data.difficulty,
              formats: data.formats ?? [],
              narrationScript: data.narrationScript,
              simpleExplanation: data.simpleExplanation ?? '',
              bulletPoints: data.bulletPoints ?? [],
              examples: data.examples ?? [],
              qaPairs: data.qaPairs ?? [],
              importantNotes: data.importantNotes ?? [],
              estimatedMinutes: data.estimatedMinutes ?? 1,
              wordCount: data.wordCount ?? 0,
              isSaved: Boolean(data.isSaved),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            } as GeneratedLesson;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }

    const res = await fetch('/api/lessons');
    if (!res.ok) return [];
    return res.json();
  },

  async saveLesson(lesson: GeneratedLesson): Promise<GeneratedLesson> {
    const uid = auth.currentUser?.uid;
    const savedLesson: GeneratedLesson = {
      ...lesson,
      ownerId: uid || 'guest',
      isSaved: true,
      updatedAt: new Date().toISOString(),
    };

    if (uid) {
      const path = 'lessons';
      try {
        await setDoc(doc(db, path, lesson.id), {
          ownerId: uid,
          sourceFileId: lesson.sourceFileId ? lesson.sourceFileId.slice(0, 128) : '',
          title: lesson.title.slice(0, 200),
          sourceText: lesson.sourceText.slice(0, 100000),
          lengthLevel: lesson.lengthLevel,
          difficulty: lesson.difficulty,
          formats: lesson.formats.slice(0, 5),
          narrationScript: lesson.narrationScript.slice(0, 120000),
          simpleExplanation: (lesson.simpleExplanation || '').slice(0, 40000),
          bulletPoints: (lesson.bulletPoints || []).slice(0, 50),
          examples: (lesson.examples || []).slice(0, 20),
          qaPairs: (lesson.qaPairs || []).slice(0, 20),
          importantNotes: (lesson.importantNotes || []).slice(0, 30),
          estimatedMinutes: lesson.estimatedMinutes,
          wordCount: lesson.wordCount,
          isSaved: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return savedLesson;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `${path}/${lesson.id}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/lessons', {
      method: 'POST',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify(savedLesson),
    });
    if (!res.ok) throw new Error('Failed to save lesson.');
    return res.json();
  },

  async updateLesson(
    id: string,
    patch: Partial<Pick<GeneratedLesson, 'title' | 'sourceText'>>
  ): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'lessons';
      try {
        await updateDoc(doc(db, path, id), {
          ...(patch.title ? { title: patch.title.slice(0, 200) } : {}),
          ...(patch.sourceText ? { sourceText: patch.sourceText.slice(0, 100000) } : {}),
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
      }
    }
    const token = await getOptionalIdToken();
    await fetch(`/api/lessons/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify(patch),
    });
  },

  async deleteLesson(id: string): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'lessons';
      try {
        await deleteDoc(doc(db, path, id));
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `${path}/${id}`);
      }
    }
    const token = await getOptionalIdToken();
    await fetch(`/api/lessons/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getWorkspaceHeaders(token),
    });
  },

  // Audio recordings
  async listAudioRecordings(): Promise<AudioRecordingRecord[]> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'audioRecordings';
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', uid),
          limit(50)
        );
        const snap = await getDocs(q);
        return snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: data.ownerId,
              lessonId: data.lessonId ?? '',
              title: data.title,
              sourceType: data.sourceType,
              mimeType: data.mimeType,
              durationSec: data.durationSec,
              fileSize: data.fileSize,
              storagePath: data.storagePath,
              downloadUrl: data.downloadUrl,
              languageCode: data.languageCode,
              playbackSpeed: data.playbackSpeed,
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            } as AudioRecordingRecord;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }

    const res = await fetch('/api/audio');
    if (!res.ok) return [];
    return res.json();
  },

  async saveAudioRecording(
    recording: Omit<AudioRecordingRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<AudioRecordingRecord> {
    const uid = auth.currentUser?.uid;
    const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (uid) {
      const path = 'audioRecordings';
      try {
        await setDoc(doc(db, path, id), {
          ownerId: uid,
          lessonId: (recording.lessonId ?? '').slice(0, 128),
          title: recording.title.slice(0, 200),
          sourceType: recording.sourceType,
          mimeType: recording.mimeType.slice(0, 100),
          durationSec: Math.max(0, Math.min(7200, recording.durationSec)),
          fileSize: Math.max(0, Math.min(52428800, Math.round(recording.fileSize))),
          ...(recording.storagePath
            ? { storagePath: recording.storagePath.slice(0, 500) }
            : {}),
          ...(recording.downloadUrl
            ? { downloadUrl: recording.downloadUrl.slice(0, 1000) }
            : {}),
          languageCode: recording.languageCode.slice(0, 32),
          playbackSpeed: recording.playbackSpeed,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const now = new Date().toISOString();
        return { ...recording, id, ownerId: uid, createdAt: now, updatedAt: now };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/audio', {
      method: 'POST',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify({ ...recording, id }),
    });
    if (!res.ok) throw new Error('Failed to save audio recording.');
    return res.json();
  },

  async deleteAudioRecording(id: string): Promise<void> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'audioRecordings';
      try {
        await deleteDoc(doc(db, path, id));
        return;
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `${path}/${id}`);
      }
    }
    const token = await getOptionalIdToken();
    await fetch(`/api/audio/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getWorkspaceHeaders(token),
    });
  },

  // Quizzes & Results
  async saveQuiz(
    title: string,
    questions: QuizQuestion[],
    lessonId = ''
  ): Promise<QuizRecord> {
    const uid = auth.currentUser?.uid;
    const id = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (uid) {
      const path = 'quizzes';
      try {
        await setDoc(doc(db, path, id), {
          ownerId: uid,
          lessonId: lessonId.slice(0, 128),
          title: title.slice(0, 200),
          questions: questions.slice(0, 20),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const now = new Date().toISOString();
        return {
          id,
          ownerId: uid,
          lessonId,
          title,
          questions,
          createdAt: now,
          updatedAt: now,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/quizzes', {
      method: 'POST',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify({ id, title, questions, lessonId }),
    });
    if (!res.ok) throw new Error('Failed to save quiz.');
    return res.json();
  },

  async listQuizResults(): Promise<QuizResultRecord[]> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'quizResults';
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', uid),
          limit(50)
        );
        const snap = await getDocs(q);
        return snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: data.ownerId,
              quizId: data.quizId,
              lessonId: data.lessonId ?? '',
              lessonTitle: data.lessonTitle,
              score: data.score,
              totalQuestions: data.totalQuestions,
              percentage: data.percentage,
              answers: data.answers ?? [],
              completedAt: tsToIso(data.completedAt),
            } as QuizResultRecord;
          })
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }

    const res = await fetch('/api/quiz-results');
    if (!res.ok) return [];
    return res.json();
  },

  async saveQuizResult(
    result: Omit<QuizResultRecord, 'id' | 'ownerId' | 'completedAt'>
  ): Promise<QuizResultRecord> {
    const uid = auth.currentUser?.uid;
    const id = `qres_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (uid) {
      const path = 'quizResults';
      try {
        await setDoc(doc(db, path, id), {
          ownerId: uid,
          quizId: result.quizId.slice(0, 128),
          lessonId: (result.lessonId ?? '').slice(0, 128),
          lessonTitle: result.lessonTitle.slice(0, 200),
          score: result.score,
          totalQuestions: result.totalQuestions,
          percentage: result.percentage,
          answers: result.answers.slice(0, 20),
          completedAt: serverTimestamp(),
        });
        return {
          ...result,
          id,
          ownerId: uid,
          completedAt: new Date().toISOString(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `${path}/${id}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/quiz-results', {
      method: 'POST',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify({ ...result, id }),
    });
    if (!res.ok) throw new Error('Failed to save quiz result.');
    return res.json();
  },

  // Learning Progress
  async getLearningProgress(): Promise<LearningProgressRecord> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'learningProgress';
      try {
        const snap = await getDoc(doc(db, path, uid));
        if (snap.exists()) {
          const d = snap.data();
          return {
            ownerId: d.ownerId,
            lessonsGenerated: d.lessonsGenerated ?? 0,
            lessonsCompleted: d.lessonsCompleted ?? 0,
            audioMinutesListened: d.audioMinutesListened ?? 0,
            quizzesCompleted: d.quizzesCompleted ?? 0,
            averageQuizScore: d.averageQuizScore ?? 0,
            updatedAt: tsToIso(d.updatedAt),
          };
        }
        const initial = {
          ownerId: uid,
          lessonsGenerated: 0,
          lessonsCompleted: 0,
          audioMinutesListened: 0,
          quizzesCompleted: 0,
          averageQuizScore: 0,
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, path, uid), initial);
        return {
          ownerId: uid,
          lessonsGenerated: 0,
          lessonsCompleted: 0,
          audioMinutesListened: 0,
          quizzesCompleted: 0,
          averageQuizScore: 0,
          updatedAt: new Date().toISOString(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `${path}/${uid}`);
      }
    }

    const res = await fetch('/api/progress');
    if (res.ok) return res.json();
    return {
      ownerId: 'guest',
      lessonsGenerated: 0,
      lessonsCompleted: 0,
      audioMinutesListened: 0,
      quizzesCompleted: 0,
      averageQuizScore: 0,
      updatedAt: new Date().toISOString(),
    };
  },

  async saveLearningProgress(
    progress: LearningProgressRecord
  ): Promise<LearningProgressRecord> {
    const uid = auth.currentUser?.uid;
    if (uid) {
      const path = 'learningProgress';
      try {
        await setDoc(doc(db, path, uid), {
          ownerId: uid,
          lessonsGenerated: Math.max(0, Math.round(progress.lessonsGenerated)),
          lessonsCompleted: Math.max(0, Math.round(progress.lessonsCompleted)),
          audioMinutesListened: Math.max(
            0,
            Number(progress.audioMinutesListened.toFixed(1))
          ),
          quizzesCompleted: Math.max(0, Math.round(progress.quizzesCompleted)),
          averageQuizScore: Math.max(
            0,
            Math.min(100, Number(progress.averageQuizScore.toFixed(1)))
          ),
          updatedAt: serverTimestamp(),
        });
        return {
          ...progress,
          ownerId: uid,
          updatedAt: new Date().toISOString(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `${path}/${uid}`);
      }
    }

    const token = await getOptionalIdToken();
    const res = await fetch('/api/progress', {
      method: 'PUT',
      headers: getWorkspaceHeaders(token),
      body: JSON.stringify(progress),
    });
    if (!res.ok) throw new Error('Failed to save learning progress.');
    return res.json();
  },
};
