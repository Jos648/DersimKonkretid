import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Headphones,
  ListMusic,
  Mic,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  uploadFileToBackendOrStorage,
} from '../services/databaseService';
import type { VoiceOption } from '../services/audioService';
import type {
  AudioPlaybackSpeed,
  AudioRecordingRecord,
  DifficultyLevel,
  GeneratedLesson,
  LessonFormat,
  LessonLength,
  PlaylistItem,
} from '../types/domain';

interface LessonAudioWorkspaceProps {
  lesson: GeneratedLesson | null;
  playlist: PlaylistItem[];
  activeTrackIndex: number;
  isPlaying: boolean;
  playbackSpeed: AudioPlaybackSpeed;
  voices: VoiceOption[];
  azerbaijaniSupported: boolean;
  selectedLang: string;
  selectedVoiceURI: string;
  ttsChunkIndex: number;
  ttsTotalChunks: number;
  ttsEngine: 'web_speech' | 'android_tts' | 'unavailable';
  audioRecordings: AudioRecordingRecord[];
  onPlayTrack: (index: number) => void;
  onTogglePlayPause: () => void;
  onStopAudio: () => void;
  onChangeSpeed: (speed: AudioPlaybackSpeed) => void;
  onChangeVoiceLang: (lang: string, voiceURI: string) => void;
  onAddLessonToPlaylist: (lesson: GeneratedLesson) => void;
  onRemovePlaylistItem: (id: string) => void;
  onSaveLesson: (lesson: GeneratedLesson) => Promise<void>;
  onUpdateLessonSettings: (
    length: LessonLength,
    difficulty: DifficultyLevel,
    formats: LessonFormat[]
  ) => Promise<void>;
  onGenerateQuizFromLesson: (lesson: GeneratedLesson) => Promise<void>;
  onSaveAudioRecording: (
    rec: Omit<AudioRecordingRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<AudioRecordingRecord>;
  onAddAudioTrackToPlaylist: (rec: AudioRecordingRecord) => void;
  onDeleteAudioRecording: (id: string) => Promise<void>;
}

const SPEEDS: AudioPlaybackSpeed[] = [0.75, 1, 1.25, 1.5];

export function LessonAudioWorkspace({
  lesson,
  playlist,
  activeTrackIndex,
  isPlaying,
  playbackSpeed,
  voices,
  azerbaijaniSupported,
  selectedLang,
  selectedVoiceURI,
  ttsChunkIndex,
  ttsTotalChunks,
  ttsEngine,
  audioRecordings,
  onPlayTrack,
  onTogglePlayPause,
  onStopAudio,
  onChangeSpeed,
  onChangeVoiceLang,
  onAddLessonToPlaylist,
  onRemovePlaylistItem,
  onSaveLesson,
  onUpdateLessonSettings,
  onGenerateQuizFromLesson,
  onSaveAudioRecording,
  onAddAudioTrackToPlaylist,
  onDeleteAudioRecording,
}: LessonAudioWorkspaceProps) {
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordTitle, setRecordTitle] = useState('');
  const [audioStatus, setAudioStatus] = useState('');
  const [audioError, setAudioError] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  async function startMicRecording() {
    setAudioError('');
    setAudioStatus('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAudioError('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const ext = mimeType.includes('webm') ? 'webm' : 'm4a';
        const finalTitle =
          recordTitle.trim() ||
          `${lesson?.title ? `${lesson.title} Note` : 'Voice Study Note'}`;

        try {
          const uploaded = await uploadFileToBackendOrStorage(
            blob,
            `${finalTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}.${ext}`,
            mimeType,
            'audio'
          );
          const savedRec = await onSaveAudioRecording({
            lessonId: lesson?.id || '',
            title: finalTitle,
            sourceType: 'mic',
            mimeType,
            durationSec: Math.max(1, recordSeconds),
            fileSize: blob.size,
            storagePath: uploaded.storagePath,
            downloadUrl: uploaded.downloadUrl,
            languageCode: selectedLang,
            playbackSpeed,
          });
          onAddAudioTrackToPlaylist(savedRec);
          setRecordTitle('');
          setAudioStatus(`Saved recording "${savedRec.title}" and added to playlist.`);
        } catch (err) {
          setAudioError(
            err instanceof Error ? err.message : 'Failed to save voice recording.'
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setAudioError('Microphone permission denied or no microphone detected.');
    }
  }

  function stopMicRecording() {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }

  async function handleAudioUpload(file: File | undefined) {
    if (!file) return;
    setAudioError('');
    setAudioStatus('');
    if (file.size > 25 * 1024 * 1024) {
      setAudioError('Audio file exceeds the 25 MB upload limit.');
      return;
    }

    try {
      const objectUrl = URL.createObjectURL(file);
      const durationSec = await new Promise<number>((resolve) => {
        const probe = new Audio(objectUrl);
        probe.onloadedmetadata = () => {
          const d = Number.isFinite(probe.duration) ? Math.round(probe.duration) : 60;
          URL.revokeObjectURL(objectUrl);
          resolve(d);
        };
        probe.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve(60);
        };
      });

      const uploaded = await uploadFileToBackendOrStorage(
        file,
        file.name,
        file.type || 'audio/mpeg',
        'audio'
      );

      const savedRec = await onSaveAudioRecording({
        lessonId: lesson?.id || '',
        title: file.name.replace(/\.[^.]+$/, ''),
        sourceType: 'upload',
        mimeType: file.type || 'audio/mpeg',
        durationSec,
        fileSize: file.size,
        storagePath: uploaded.storagePath,
        downloadUrl: uploaded.downloadUrl,
        languageCode: selectedLang,
        playbackSpeed,
      });
      onAddAudioTrackToPlaylist(savedRec);
      setAudioStatus(`Uploaded "${file.name}" and added to commute playlist.`);
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : 'Audio upload failed.'
      );
    }
  }

  const activeTrack = playlist[activeTrackIndex] ?? null;

  return (
    <section className="space-y-6" aria-labelledby="briefings-heading">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1
            id="briefings-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Lesson Reader & Commute Audio Playlist
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Listen with device-native SpeechSynthesis or uploaded MP3s at 0.75x–1.5x speed, adjust lesson depth, and record voice notes.
          </p>
        </div>

        {lesson && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onAddLessonToPlaylist(lesson)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white/90 dark:hover:bg-slate-800/80 cursor-pointer min-h-[40px]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Queue Briefing</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                setSavingLesson(true);
                try {
                  await onSaveLesson(lesson);
                } finally {
                  setSavingLesson(false);
                }
              }}
              disabled={savingLesson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              {lesson.isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {savingLesson
                  ? 'Saving...'
                  : lesson.isSaved
                  ? 'Saved in Library'
                  : 'Save Lesson'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void onGenerateQuizFromLesson(lesson)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-white/90 dark:hover:bg-slate-800/80 cursor-pointer min-h-[40px]"
            >
              <span>Create Quiz</span>
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 columns: Structured Rule-Based Lesson */}
        <div className="lg:col-span-7 space-y-5">
          {lesson ? (
            <article className="liquid-glass rounded-3xl p-5 sm:p-7 space-y-6">
              <div className="space-y-2 border-b border-slate-200/70 dark:border-slate-800 pb-4">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white text-balance">
                  {lesson.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Length {lesson.lengthLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{lesson.difficulty.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lesson.wordCount} words</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lesson.estimatedMinutes} min listen</span>
                </div>

                {/* Live Rule Controls */}
                <div className="pt-3 flex flex-wrap items-center gap-2">
                  <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span>Length:</span>
                    <select
                      aria-label="Lesson length"
                      value={lesson.lengthLevel}
                      onChange={(e) =>
                        void onUpdateLessonSettings(
                          Number(e.target.value) as LessonLength,
                          lesson.difficulty,
                          lesson.formats
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    >
                      <option value={1}>1: Short</option>
                      <option value={2}>2: Normal</option>
                      <option value={3}>3: Detailed</option>
                    </select>
                  </label>

                  <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span>Difficulty:</span>
                    <select
                      aria-label="Lesson difficulty"
                      value={lesson.difficulty}
                      onChange={(e) =>
                        void onUpdateLessonSettings(
                          lesson.lengthLevel,
                          e.target.value as DifficultyLevel,
                          lesson.formats
                        )
                      }
                      className="px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                    >
                      <option value="very_easy">Very Easy</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                </div>
              </div>

              {lesson.simpleExplanation && (
                <section className="space-y-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    01. Simple Explanation
                  </h3>
                  <p className="text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">
                    {lesson.simpleExplanation}
                  </p>
                </section>
              )}

              {lesson.bulletPoints.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    02. Key Bullet Points
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                    {lesson.bulletPoints.map((bp, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {bp}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {lesson.examples.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    03. Examples from Text
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
                    {lesson.examples.map((ex, idx) => (
                      <li
                        key={idx}
                        className="p-3.5 rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 leading-relaxed"
                      >
                        {ex}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {lesson.qaPairs.length > 0 && (
                <section className="space-y-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    04. Question & Answer Review
                  </h3>
                  <div className="space-y-2.5">
                    {lesson.qaPairs.map((qa, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-white/70 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 space-y-1"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Q: {qa.question}
                        </p>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          A: {qa.answer}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {lesson.importantNotes.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    05. Important Notes
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                    {lesson.importantNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </section>
              )}
            </article>
          ) : (
            <div className="liquid-glass rounded-3xl p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No active lesson selected yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste text or extract a document in Capture to generate a rule-based briefing.
              </p>
            </div>
          )}
        </div>

        {/* Right 5 columns: Commute Playlist + SpeechSynthesis + Mic Recorder + MP3 Upload */}
        <div className="lg:col-span-5 space-y-5">
          {/* Active Narration & Speed Deck */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Audio Engine & Speed
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {ttsEngine === 'android_tts'
                  ? 'Android TTS'
                  : ttsEngine === 'web_speech'
                  ? 'Web Speech'
                  : 'Audio File'}
              </span>
            </div>

            {activeTrack ? (
              <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                {activeTrack.coverImage ? (
                  <img
                    src={activeTrack.coverImage}
                    alt={`${activeTrack.title} cover`}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-sky-100 dark:bg-sky-900/50 flex items-center justify-center shrink-0">
                    <Volume2 className="w-5 h-5 text-sky-700 dark:text-sky-300" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {activeTrack.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {activeTrack.subtitle}
                    {activeTrack.kind === 'lesson_tts' && ttsTotalChunks > 0
                      ? ` · Segment ${ttsChunkIndex + 1}/${ttsTotalChunks}`
                      : ''}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Play/Pause/Stop + Speed */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer min-h-[44px]"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" aria-hidden="true" />
                      <span>Play</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onStopAudio}
                  aria-label="Stop playback"
                  className="inline-flex items-center justify-center p-2.5 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer min-h-[44px] min-w-[44px]"
                >
                  <Square className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div
                role="group"
                aria-label="Playback speed"
                className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80"
              >
                {SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onChangeSpeed(spd)}
                    aria-pressed={playbackSpeed === spd}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition-colors min-h-[36px] ${
                      playbackSpeed === spd
                        ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {/* Speech Voice & Azerbaijani Support */}
            <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="tts-language-select"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Speech Language
                  </label>
                  <select
                    id="tts-language-select"
                    value={selectedLang}
                    onChange={(e) => onChangeVoiceLang(e.target.value, '')}
                    className="w-full px-2.5 py-2 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                  >
                    <option value="en-US">English (en-US)</option>
                    <option value="az-AZ">Azerbaijani (az-AZ)</option>
                    <option value="tr-TR">Turkish (tr-TR)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tts-voice-select"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Device Voice ({voices.length})
                  </label>
                  <select
                    id="tts-voice-select"
                    value={selectedVoiceURI}
                    onChange={(e) => {
                      const v = voices.find((item) => item.voiceURI === e.target.value);
                      onChangeVoiceLang(v?.lang || selectedLang, e.target.value);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                  >
                    <option value="">System Default Voice</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {azerbaijaniSupported
                  ? 'Azerbaijani (az-AZ) speech voice detected on this device.'
                  : 'Azerbaijani (az-AZ) voice will activate automatically when installed in your OS or Android Text-to-Speech settings.'}
              </p>
            </div>
          </div>

          {/* Commute Playlist Queue */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Commute Playlist ({playlist.length})
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {playlist
                  .reduce((sum, item) => sum + item.estimatedMinutes, 0)
                  .toFixed(1)}{' '}
                min total
              </span>
            </div>

            <ul className="space-y-2">
              {playlist.map((track, idx) => {
                const isCurrent = idx === activeTrackIndex;
                return (
                  <li
                    key={track.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition-colors ${
                      isCurrent
                        ? 'bg-sky-50/90 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700'
                        : 'bg-white/70 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(idx)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-xl bg-sky-700/10 dark:bg-sky-400/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                        {isCurrent && isPlaying ? (
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {track.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {track.subtitle} · {track.durationLabel}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePlaylistItem(track.id)}
                      aria-label={`Remove '${track.title}' from playlist`}
                      className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Microphone Recorder & Audio / MP3 Upload */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Voice Recorder & Audio Upload
            </h2>

            <div className="space-y-2.5">
              <label
                htmlFor="voice-note-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Recording Title
              </label>
              <input
                id="voice-note-title"
                type="text"
                value={recordTitle}
                onChange={(e) => setRecordTitle(e.target.value)}
                placeholder="e.g., Morning Commute Recap"
                maxLength={120}
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
              />

              <div className="grid grid-cols-2 gap-2.5">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={() => void startMicRecording()}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer min-h-[44px]"
                  >
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Record Mic</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopMicRecording}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer min-h-[44px]"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="font-mono">Stop ({recordSeconds}s)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => audioUploadRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer min-h-[44px]"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload MP3</span>
                </button>
                <input
                  ref={audioUploadRef}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/webm,audio/ogg,audio/mp4"
                  className="hidden"
                  aria-label="Upload MP3 or audio recording"
                  onChange={(e) => {
                    void handleAudioUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {audioError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                {audioError}
              </p>
            )}
            {audioStatus && (
              <p className="text-xs font-medium text-sky-700 dark:text-sky-300">
                {audioStatus}
              </p>
            )}

            {audioRecordings.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Saved Audio Files ({audioRecordings.length})
                </div>
                <ul className="space-y-1.5">
                  {audioRecordings.slice(0, 4).map((rec) => (
                    <li
                      key={rec.id}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-xl bg-white/65 dark:bg-slate-800/55"
                    >
                      <button
                        type="button"
                        onClick={() => onAddAudioTrackToPlaylist(rec)}
                        className="text-left truncate font-medium text-slate-800 dark:text-slate-100 hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
                      >
                        {rec.title} · <span className="font-mono">{rec.durationSec}s</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteAudioRecording(rec.id)}
                        aria-label={`Delete audio '${rec.title}'`}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
