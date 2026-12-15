import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { databaseService } from './services/databaseService';
import {
  RuleBasedLessonGeneratorService,
  RuleBasedQuizGeneratorService,
} from './services/lessonGenerator';
import {
  getAvailableVoices,
  hasAzerbaijaniVoice,
  SpeechBriefingController,
  type VoiceOption,
} from './services/audioService';
import {
  LIQUID_GLASS_BACKDROP,
  STARTER_ARTICLE_TEXT,
  STARTER_LESSONS,
  STARTER_PLAYLIST,
  STARTER_QUIZ_QUESTIONS,
} from './data/starterBriefings';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HeaderBar, type AppTab } from './components/HeaderBar';
import { CaptureWorkspace } from './components/CaptureWorkspace';
import { LessonAudioWorkspace } from './components/LessonAudioWorkspace';
import { QuizWorkspace } from './components/QuizWorkspace';
import { LibraryWorkspace } from './components/LibraryWorkspace';
import { MiniAudioPlayer } from './components/MiniAudioPlayer';
import type {
  AudioPlaybackSpeed,
  AudioRecordingRecord,
  DifficultyLevel,
  GeneratedLesson,
  LearningProgressRecord,
  LessonFormat,
  LessonLength,
  PlaylistItem,
  QuizQuestion,
  QuizResultRecord,
  UploadedDocumentRecord,
  UserProfileRecord,
} from './types/domain';

const lessonGenerator = new RuleBasedLessonGeneratorService();
const quizGenerator = new RuleBasedQuizGeneratorService();
const SPEED_CYCLE: AudioPlaybackSpeed[] = [0.75, 1, 1.25, 1.5];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('capture');
  const [isDarkMode, setIsDarkMode] = useState(false);

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [globalNotice, setGlobalNotice] = useState('');

  // Capture & Lesson settings state
  const [draftTitle, setDraftTitle] = useState('Active Recall & Spaced Commutes');
  const [sourceText, setSourceText] = useState(STARTER_ARTICLE_TEXT);
  const [sourceFileId, setSourceFileId] = useState('');
  const [lengthLevel, setLengthLevel] = useState<LessonLength>(2);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [formats, setFormats] = useState<LessonFormat[]>([
    'simple_explanation',
    'bullet_points',
    'examples',
    'qa',
    'important_notes',
  ]);
  const [isGenerating, setIsGenerating] = useState(false);

  // Active lesson & persisted library data
  const [activeLesson, setActiveLesson] = useState<GeneratedLesson | null>(
    STARTER_LESSONS[0]
  );
  const [savedLessons, setSavedLessons] = useState<GeneratedLesson[]>(STARTER_LESSONS);
  const [documents, setDocuments] = useState<UploadedDocumentRecord[]>([]);
  const [audioRecordings, setAudioRecordings] = useState<AudioRecordingRecord[]>([]);
  const [quizTitle, setQuizTitle] = useState('Active Recall & Spaced Commutes Quiz');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(
    STARTER_QUIZ_QUESTIONS
  );
  const [quizResults, setQuizResults] = useState<QuizResultRecord[]>([]);
  const [progress, setProgress] = useState<LearningProgressRecord>({
    ownerId: 'guest',
    lessonsGenerated: 2,
    lessonsCompleted: 1,
    audioMinutesListened: 2.4,
    quizzesCompleted: 0,
    averageQuizScore: 0,
    updatedAt: new Date().toISOString(),
  });
  const [profile, setProfile] = useState<UserProfileRecord>({
    uid: 'guest',
    displayName: 'Commuter Guest',
    email: 'guest@local.studio',
    preferredVoice: '',
    preferredLang: 'en-US',
    preferredSpeed: 1,
    defaultLength: 2,
    defaultDifficulty: 'medium',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // Audio & Commute Playlist state
  const [playlist, setPlaylist] = useState<PlaylistItem[]>(STARTER_PLAYLIST);
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<AudioPlaybackSpeed>(1);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [selectedLang, setSelectedLang] = useState('en-US');
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [ttsChunkIndex, setTtsChunkIndex] = useState(0);
  const [ttsTotalChunks, setTtsTotalChunks] = useState(0);
  const [ttsEngine, setTtsEngine] = useState<
    'web_speech' | 'android_tts' | 'unavailable'
  >('web_speech');

  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechCtrlRef = useRef<SpeechBriefingController | null>(null);
  const playlistRef = useRef(playlist);
  const trackIndexRef = useRef(activeTrackIndex);
  playlistRef.current = playlist;
  trackIndexRef.current = activeTrackIndex;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  // Support ?autostart=1 query param to jump directly to Briefings view
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setActiveTab('briefings');
    }
  }, []);

  // Load device voices
  useEffect(() => {
    function refreshVoices() {
      setVoices(getAvailableVoices());
    }
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      return () => {
        window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
      };
    }
  }, []);

  const playTrackAt = useCallback(
    (index: number) => {
      const list = playlistRef.current;
      if (index < 0 || index >= list.length) {
        setIsPlaying(false);
        return;
      }
      const item = list[index];
      setActiveTrackIndex(index);

      // Stop other playback engines cleanly
      speechCtrlRef.current?.stop();
      if (htmlAudioRef.current) {
        htmlAudioRef.current.pause();
      }

      if (item.kind === 'audio_file' && item.audioUrl) {
        if (!htmlAudioRef.current) {
          htmlAudioRef.current = new Audio();
        }
        const el = htmlAudioRef.current;
        el.src = item.audioUrl;
        el.playbackRate = playbackSpeed;
        el.onended = () => {
          const next = index + 1;
          if (next < playlistRef.current.length) {
            playTrackAt(next);
          } else {
            setIsPlaying(false);
          }
        };
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else if (item.narrationScript) {
        speechCtrlRef.current?.setRate(playbackSpeed);
        speechCtrlRef.current?.setVoiceAndLang(selectedLang, selectedVoiceURI);
        speechCtrlRef.current?.loadAndPlay(item.narrationScript, 0);
        setIsPlaying(true);
      }
    },
    [playbackSpeed, selectedLang, selectedVoiceURI]
  );

  useEffect(() => {
    const ctrl = new SpeechBriefingController({
      onStateChange: (st) => {
        setIsPlaying(st.isPlaying);
        setTtsChunkIndex(st.chunkIndex);
        setTtsTotalChunks(st.totalChunks);
        setTtsEngine(st.engine);
      },
      onComplete: () => {
        const nextIdx = trackIndexRef.current + 1;
        if (nextIdx < playlistRef.current.length) {
          playTrackAt(nextIdx);
        }
      },
    });
    speechCtrlRef.current = ctrl;
    setTtsEngine(ctrl.getEngine());

    return () => {
      ctrl.stop();
      htmlAudioRef.current?.pause();
    };
  }, [playTrackAt]);

  // Firebase Auth listener & workspace hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      try {
        if (firebaseUser) {
          const prof = await databaseService.getOrCreateProfile(
            firebaseUser.uid,
            firebaseUser.displayName || 'Learner',
            firebaseUser.email || ''
          );
          setProfile(prof);
          setLengthLevel(prof.defaultLength);
          setDifficulty(prof.defaultDifficulty);
          setPlaybackSpeed(prof.preferredSpeed);
          if (prof.preferredLang !== 'auto') setSelectedLang(prof.preferredLang);
        } else {
          const prof = await databaseService.getOrCreateProfile(
            'guest',
            'Commuter Guest',
            'guest@local.studio'
          );
          setProfile(prof);
        }

        const [loadedLessons, loadedDocs, loadedAudio, loadedResults, loadedProg] =
          await Promise.all([
            databaseService.listLessons(),
            databaseService.listUploadedFiles(),
            databaseService.listAudioRecordings(),
            databaseService.listQuizResults(),
            databaseService.getLearningProgress(),
          ]);

        if (loadedLessons.length > 0) {
          setSavedLessons(loadedLessons);
        }
        setDocuments(loadedDocs);
        setAudioRecordings(loadedAudio);
        setQuizResults(loadedResults);
        setProgress(loadedProg);
      } catch (err) {
        setGlobalNotice(
          err instanceof Error ? err.message : 'Loaded offline workspace defaults.'
        );
      }
    });

    return () => unsub();
  }, []);

  async function handleSignIn() {
    setAuthBusy(true);
    setGlobalNotice('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setGlobalNotice(
        err instanceof Error ? err.message : 'Google Sign-In was canceled or failed.'
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setSavedLessons(STARTER_LESSONS);
      setDocuments([]);
      setAudioRecordings([]);
      setQuizResults([]);
    } finally {
      setAuthBusy(false);
    }
  }

  function handleToggleFormat(fmt: LessonFormat) {
    setFormats((prev) => {
      if (prev.includes(fmt)) {
        return prev.length > 1 ? prev.filter((item) => item !== fmt) : prev;
      }
      return [...prev, fmt];
    });
  }

  async function handleGenerateLesson() {
    setIsGenerating(true);
    setGlobalNotice('');
    try {
      const lesson = await lessonGenerator.generateLesson(
        sourceText,
        {
          title: draftTitle,
          lengthLevel,
          difficulty,
          formats,
          sourceFileId,
        },
        user?.uid || 'guest'
      );

      setActiveLesson(lesson);
      setActiveTab('briefings');

      // Add to commute playlist immediately and select it
      const newTrack: PlaylistItem = {
        id: `pl_${lesson.id}`,
        kind: 'lesson_tts',
        title: lesson.title,
        subtitle: `${lesson.difficulty.replace('_', ' ')} · ${lesson.wordCount} words`,
        durationLabel: `${lesson.estimatedMinutes} min`,
        estimatedMinutes: lesson.estimatedMinutes,
        lessonId: lesson.id,
        narrationScript: lesson.narrationScript,
        coverImage: '/src/assets/images/briefing_cover_study_1797359803875.jpg',
        languageCode: selectedLang,
      };
      setPlaylist((prev) => [
        newTrack,
        ...prev.filter(
          (t) =>
            t.id !== newTrack.id &&
            t.title.toLowerCase() !== newTrack.title.toLowerCase()
        ),
      ]);
      setActiveTrackIndex(0);

      const nextProgress: LearningProgressRecord = {
        ...progress,
        lessonsGenerated: progress.lessonsGenerated + 1,
        updatedAt: new Date().toISOString(),
      };
      setProgress(nextProgress);
      void databaseService.saveLearningProgress(nextProgress).catch(() => undefined);
    } catch (err) {
      setGlobalNotice(
        err instanceof Error ? err.message : 'Could not prepare lesson.'
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleUpdateLessonSettings(
    newLen: LessonLength,
    newDiff: DifficultyLevel,
    newFormats: LessonFormat[]
  ) {
    if (!activeLesson) return;
    setLengthLevel(newLen);
    setDifficulty(newDiff);
    const updated = await lessonGenerator.generateLesson(
      activeLesson.sourceText,
      {
        title: activeLesson.title,
        lengthLevel: newLen,
        difficulty: newDiff,
        formats: newFormats,
        sourceFileId: activeLesson.sourceFileId,
      },
      user?.uid || 'guest'
    );
    const merged: GeneratedLesson = {
      ...updated,
      id: activeLesson.id,
      isSaved: activeLesson.isSaved,
      coverImage: activeLesson.coverImage,
    };
    setActiveLesson(merged);
    setPlaylist((prev) =>
      prev.map((item) =>
        item.lessonId === merged.id
          ? {
              ...item,
              subtitle: `${merged.difficulty.replace('_', ' ')} · ${merged.wordCount} words`,
              durationLabel: `${merged.estimatedMinutes} min`,
              estimatedMinutes: merged.estimatedMinutes,
              narrationScript: merged.narrationScript,
            }
          : item
      )
    );
  }

  async function handleSaveLesson(lessonToSave: GeneratedLesson) {
    const saved = await databaseService.saveLesson(lessonToSave);
    setActiveLesson(saved);
    setSavedLessons((prev) => [
      saved,
      ...prev.filter((item) => item.id !== saved.id),
    ]);
  }

  function handleTogglePlayPause() {
    const current = playlist[activeTrackIndex];
    if (!current) return;

    if (current.kind === 'audio_file' && current.audioUrl) {
      if (!htmlAudioRef.current) {
        playTrackAt(activeTrackIndex);
        return;
      }
      if (isPlaying) {
        htmlAudioRef.current.pause();
        setIsPlaying(false);
      } else {
        htmlAudioRef.current.playbackRate = playbackSpeed;
        htmlAudioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
      return;
    }

    if (current.narrationScript) {
      speechCtrlRef.current?.setRate(playbackSpeed);
      speechCtrlRef.current?.setVoiceAndLang(selectedLang, selectedVoiceURI);
      speechCtrlRef.current?.togglePlayPause(current.narrationScript);
    }
  }

  function handleStopAudio() {
    speechCtrlRef.current?.stop();
    if (htmlAudioRef.current) {
      htmlAudioRef.current.pause();
      htmlAudioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  }

  function handleChangeSpeed(spd: AudioPlaybackSpeed) {
    setPlaybackSpeed(spd);
    speechCtrlRef.current?.setRate(spd);
    if (htmlAudioRef.current) {
      htmlAudioRef.current.playbackRate = spd;
    }
  }

  function handleCycleSpeed() {
    const idx = SPEED_CYCLE.indexOf(playbackSpeed);
    const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    handleChangeSpeed(next);
  }

  function handleChangeVoiceLang(lang: string, voiceURI: string) {
    setSelectedLang(lang);
    setSelectedVoiceURI(voiceURI);
    speechCtrlRef.current?.setVoiceAndLang(lang, voiceURI);
  }

  async function handleGenerateQuizFromLesson(targetLesson: GeneratedLesson) {
    const qs = await quizGenerator.generateQuizFromText(
      targetLesson.sourceText,
      targetLesson.title,
      5
    );
    setQuizTitle(`${targetLesson.title} Quiz`);
    setQuizQuestions(qs);
    setActiveTab('quiz');
    await databaseService.saveQuiz(`${targetLesson.title} Quiz`, qs, targetLesson.id);
  }

  const azerbaijaniSupported = hasAzerbaijaniVoice(voices);
  const activeTrack = playlist[activeTrackIndex] ?? null;

  return (
    <ErrorBoundary>
      <div className="min-h-screen relative bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
        {/* Ambient Liquid Glass Architectural Backdrop */}
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none overflow-hidden opacity-45 dark:opacity-20"
        >
          <img
            src={LIQUID_GLASS_BACKDROP}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/55 via-slate-50/75 to-slate-100/90 dark:from-slate-950/75 dark:via-slate-950/85 dark:to-slate-950" />
        </div>

        <div className="relative z-10 flex flex-col min-h-screen">
          <HeaderBar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            user={user}
            authBusy={authBusy || !authReady}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
          />

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4 sm:pt-8 pb-24">
            {/* Mobile-only clean segmented tabs (non-sticky so fixed mobile chrome stays <= 15%) */}
            <nav
              aria-label="Mobile workspace sections"
              className="md:hidden grid grid-cols-4 gap-1.5 p-1.5 rounded-2xl liquid-glass mb-5"
            >
              {(
                [
                  { id: 'capture', label: 'Capture' },
                  { id: 'briefings', label: 'Briefings' },
                  { id: 'quiz', label: 'Quiz' },
                  { id: 'library', label: 'Library' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer min-h-[40px] ${
                    activeTab === tab.id
                      ? 'bg-sky-700 text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {globalNotice && (
              <div
                role="status"
                className="mb-5 rounded-2xl liquid-glass px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3"
              >
                <span>{globalNotice}</span>
                <button
                  type="button"
                  onClick={() => setGlobalNotice('')}
                  className="text-xs underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeTab === 'capture' && (
              <CaptureWorkspace
                title={draftTitle}
                sourceText={sourceText}
                sourceFileId={sourceFileId}
                lengthLevel={lengthLevel}
                difficulty={difficulty}
                formats={formats}
                onChangeTitle={setDraftTitle}
                onChangeSourceText={setSourceText}
                onChangeSourceFileId={setSourceFileId}
                onChangeLength={setLengthLevel}
                onChangeDifficulty={setDifficulty}
                onToggleFormat={handleToggleFormat}
                onGenerateLesson={handleGenerateLesson}
                onSaveDocument={async (docPayload) => {
                  const saved = await databaseService.saveUploadedFile(docPayload);
                  setDocuments((prev) => [
                    saved,
                    ...prev.filter((d) => d.id !== saved.id),
                  ]);
                  return saved;
                }}
                isGenerating={isGenerating}
              />
            )}

            {activeTab === 'briefings' && (
              <LessonAudioWorkspace
                lesson={activeLesson}
                playlist={playlist}
                activeTrackIndex={activeTrackIndex}
                isPlaying={isPlaying}
                playbackSpeed={playbackSpeed}
                voices={voices}
                azerbaijaniSupported={azerbaijaniSupported}
                selectedLang={selectedLang}
                selectedVoiceURI={selectedVoiceURI}
                ttsChunkIndex={ttsChunkIndex}
                ttsTotalChunks={ttsTotalChunks}
                ttsEngine={ttsEngine}
                audioRecordings={audioRecordings}
                onPlayTrack={playTrackAt}
                onTogglePlayPause={handleTogglePlayPause}
                onStopAudio={handleStopAudio}
                onChangeSpeed={handleChangeSpeed}
                onChangeVoiceLang={handleChangeVoiceLang}
                onAddLessonToPlaylist={(target) => {
                  const track: PlaylistItem = {
                    id: `pl_${target.id}`,
                    kind: 'lesson_tts',
                    title: target.title,
                    subtitle: `${target.difficulty.replace('_', ' ')} · ${target.wordCount} words`,
                    durationLabel: `${target.estimatedMinutes} min`,
                    estimatedMinutes: target.estimatedMinutes,
                    lessonId: target.id,
                    narrationScript: target.narrationScript,
                    coverImage:
                      target.coverImage ||
                      '/src/assets/images/briefing_cover_study_1797359803875.jpg',
                    languageCode: selectedLang,
                  };
                  setPlaylist((prev) => [
                    track,
                    ...prev.filter((p) => p.id !== track.id),
                  ]);
                }}
                onRemovePlaylistItem={(id) => {
                  setPlaylist((prev) => prev.filter((item) => item.id !== id));
                }}
                onSaveLesson={handleSaveLesson}
                onUpdateLessonSettings={handleUpdateLessonSettings}
                onGenerateQuizFromLesson={handleGenerateQuizFromLesson}
                onSaveAudioRecording={async (rec) => {
                  const saved = await databaseService.saveAudioRecording(rec);
                  setAudioRecordings((prev) => [
                    saved,
                    ...prev.filter((a) => a.id !== saved.id),
                  ]);
                  return saved;
                }}
                onAddAudioTrackToPlaylist={(rec) => {
                  const item: PlaylistItem = {
                    id: `pl_aud_${rec.id}`,
                    kind: 'audio_file',
                    title: rec.title,
                    subtitle: `${rec.sourceType === 'mic' ? 'Voice Note' : 'Audio File'} · ${rec.durationSec}s`,
                    durationLabel: `${Math.max(0.2, Number((rec.durationSec / 60).toFixed(1)))} min`,
                    estimatedMinutes: Math.max(0.2, Number((rec.durationSec / 60).toFixed(1))),
                    audioUrl: rec.downloadUrl,
                    languageCode: rec.languageCode,
                  };
                  setPlaylist((prev) => {
                    const next = [item, ...prev.filter((p) => p.id !== item.id)];
                    playlistRef.current = next;
                    return next;
                  });
                  playTrackAt(0);
                }}
                onDeleteAudioRecording={async (id) => {
                  await databaseService.deleteAudioRecording(id);
                  setAudioRecordings((prev) => prev.filter((a) => a.id !== id));
                }}
              />
            )}

            {activeTab === 'quiz' && (
              <QuizWorkspace
                activeLesson={activeLesson}
                quizTitle={quizTitle}
                questions={quizQuestions}
                quizResults={quizResults}
                progress={progress}
                onGenerateFromLesson={async () => {
                  if (!activeLesson) return;
                  await handleGenerateQuizFromLesson(activeLesson);
                }}
                onAddManualQuestion={(q) => {
                  setQuizQuestions((prev) => [...prev, q]);
                }}
                onSubmitQuizResult={async (res) => {
                  const saved = await databaseService.saveQuizResult(res);
                  const nextResults = [saved, ...quizResults];
                  setQuizResults(nextResults);

                  const totalCompleted = progress.quizzesCompleted + 1;
                  const newAvg =
                    nextResults.reduce((acc, r) => acc + r.percentage, 0) /
                    nextResults.length;
                  const nextProg: LearningProgressRecord = {
                    ...progress,
                    quizzesCompleted: totalCompleted,
                    averageQuizScore: Number(newAvg.toFixed(1)),
                    lessonsCompleted: progress.lessonsCompleted + 1,
                    updatedAt: new Date().toISOString(),
                  };
                  setProgress(nextProg);
                  await databaseService.saveLearningProgress(nextProg);
                }}
              />
            )}

            {activeTab === 'library' && (
              <LibraryWorkspace
                lessons={savedLessons}
                documents={documents}
                audioRecordings={audioRecordings}
                profile={profile}
                isDarkMode={isDarkMode}
                onToggleDarkMode={() => setIsDarkMode((d) => !d)}
                onLoadLesson={(lessonItem) => {
                  setActiveLesson(lessonItem);
                  setActiveTab('briefings');
                }}
                onRenameLesson={async (id, newTitle) => {
                  await databaseService.updateLesson(id, { title: newTitle });
                  setSavedLessons((prev) =>
                    prev.map((l) => (l.id === id ? { ...l, title: newTitle } : l))
                  );
                  if (activeLesson?.id === id) {
                    setActiveLesson({ ...activeLesson, title: newTitle });
                  }
                }}
                onDeleteLesson={async (id) => {
                  await databaseService.deleteLesson(id);
                  setSavedLessons((prev) => prev.filter((l) => l.id !== id));
                }}
                onLoadDocumentToEditor={(docItem) => {
                  setDraftTitle(docItem.fileName.replace(/\.[^.]+$/, ''));
                  setSourceText(docItem.extractedText);
                  setSourceFileId(docItem.id);
                  setActiveTab('capture');
                }}
                onDeleteDocument={async (id) => {
                  await databaseService.deleteUploadedFile(id);
                  setDocuments((prev) => prev.filter((d) => d.id !== id));
                }}
                onPlayAudioRecord={(rec) => {
                  const item: PlaylistItem = {
                    id: `pl_aud_${rec.id}`,
                    kind: 'audio_file',
                    title: rec.title,
                    subtitle: `${rec.sourceType} · ${rec.durationSec}s`,
                    durationLabel: `${Math.max(0.2, Number((rec.durationSec / 60).toFixed(1)))} min`,
                    estimatedMinutes: Math.max(0.2, Number((rec.durationSec / 60).toFixed(1))),
                    audioUrl: rec.downloadUrl,
                    languageCode: rec.languageCode,
                  };
                  setPlaylist((prev) => {
                    const next = [item, ...prev.filter((p) => p.id !== item.id)];
                    playlistRef.current = next;
                    return next;
                  });
                  setActiveTab('briefings');
                  playTrackAt(0);
                }}
                onDeleteAudioRecord={async (id) => {
                  await databaseService.deleteAudioRecording(id);
                  setAudioRecordings((prev) => prev.filter((a) => a.id !== id));
                }}
                onUpdateProfile={async (patch) => {
                  const updated = await databaseService.updateProfile(patch);
                  setProfile(updated);
                  if (patch.preferredSpeed) handleChangeSpeed(patch.preferredSpeed);
                  if (patch.defaultLength) setLengthLevel(patch.defaultLength);
                  if (patch.defaultDifficulty) setDifficulty(patch.defaultDifficulty);
                  if (patch.preferredLang && patch.preferredLang !== 'auto') {
                    setSelectedLang(patch.preferredLang);
                  }
                }}
              />
            )}
          </main>

          <MiniAudioPlayer
            track={activeTrack}
            isPlaying={isPlaying}
            speed={playbackSpeed}
            onTogglePlayPause={handleTogglePlayPause}
            onPrev={() => {
              const prevIdx =
                (activeTrackIndex - 1 + playlist.length) % Math.max(1, playlist.length);
              playTrackAt(prevIdx);
            }}
            onNext={() => {
              const nextIdx = (activeTrackIndex + 1) % Math.max(1, playlist.length);
              playTrackAt(nextIdx);
            }}
            onCycleSpeed={handleCycleSpeed}
            onOpenBriefings={() => setActiveTab('briefings')}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}
