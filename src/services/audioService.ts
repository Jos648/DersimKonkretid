import type { AudioPlaybackSpeed } from '../types/domain';

export interface VoiceOption {
  name: string;
  lang: string;
  voiceURI: string;
  isAzerbaijani: boolean;
  isDefault: boolean;
}

interface AndroidTTSBridge {
  speak?: (text: string, lang: string, rate: number) => void;
  stop?: () => void;
  isAzerbaijaniAvailable?: () => boolean;
}

declare global {
  interface Window {
    AndroidTTS?: AndroidTTSBridge;
  }
}

export function getAvailableVoices(): VoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  return voices.map((v) => ({
    name: v.name,
    lang: v.lang,
    voiceURI: v.voiceURI,
    isAzerbaijani: /^az\b/i.test(v.lang) || /azerbaijani|azərbaycan/i.test(v.name),
    isDefault: v.default,
  }));
}

export function hasAzerbaijaniVoice(voices: VoiceOption[]): boolean {
  if (typeof window !== 'undefined' && window.AndroidTTS?.isAzerbaijaniAvailable?.()) {
    return true;
  }
  return voices.some((v) => v.isAzerbaijani);
}

export function splitScriptForSpeech(script: string): string[] {
  const cleaned = script.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];

  for (const para of paragraphs) {
    const sentences = para.split(/(?<=[.!?])\s+/);
    let buffer = '';
    for (const sentence of sentences) {
      if ((buffer + ' ' + sentence).trim().length > 220) {
        if (buffer.trim()) chunks.push(buffer.trim());
        buffer = sentence;
      } else {
        buffer = (buffer + ' ' + sentence).trim();
      }
    }
    if (buffer.trim()) chunks.push(buffer.trim());
  }

  return chunks;
}

export class SpeechBriefingController {
  private chunks: string[] = [];
  private currentIndex = 0;
  private isPlaying = false;
  private isPaused = false;
  private rate: AudioPlaybackSpeed = 1;
  private lang = 'en-US';
  private voiceURI = '';
  private onStateChange?: (state: {
    isPlaying: boolean;
    isPaused: boolean;
    chunkIndex: number;
    totalChunks: number;
    engine: 'web_speech' | 'android_tts' | 'unavailable';
  }) => void;
  private onComplete?: () => void;

  constructor(callbacks?: {
    onStateChange?: (state: {
      isPlaying: boolean;
      isPaused: boolean;
      chunkIndex: number;
      totalChunks: number;
      engine: 'web_speech' | 'android_tts' | 'unavailable';
    }) => void;
    onComplete?: () => void;
  }) {
    this.onStateChange = callbacks?.onStateChange;
    this.onComplete = callbacks?.onComplete;
  }

  getEngine(): 'web_speech' | 'android_tts' | 'unavailable' {
    if (typeof window !== 'undefined' && window.AndroidTTS?.speak) {
      return 'android_tts';
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      return 'web_speech';
    }
    return 'unavailable';
  }

  setRate(rate: AudioPlaybackSpeed) {
    this.rate = rate;
    if (this.isPlaying && !this.isPaused) {
      this.speakCurrentChunk();
    }
  }

  setVoiceAndLang(lang: string, voiceURI = '') {
    this.lang = lang;
    this.voiceURI = voiceURI;
  }

  loadAndPlay(script: string, startChunk = 0) {
    this.stop();
    this.chunks = splitScriptForSpeech(script);
    this.currentIndex = Math.max(0, Math.min(startChunk, Math.max(0, this.chunks.length - 1)));
    if (this.chunks.length === 0) return;

    this.isPlaying = true;
    this.isPaused = false;
    this.speakCurrentChunk();
  }

  togglePlayPause(script?: string) {
    if (this.isPlaying && !this.isPaused) {
      this.pause();
    } else if (this.isPaused) {
      this.resume();
    } else if (script) {
      this.loadAndPlay(script, 0);
    } else if (this.chunks.length > 0) {
      this.isPlaying = true;
      this.isPaused = false;
      this.speakCurrentChunk();
    }
  }

  pause() {
    const engine = this.getEngine();
    if (engine === 'web_speech') {
      window.speechSynthesis.cancel();
    } else if (engine === 'android_tts') {
      window.AndroidTTS?.stop?.();
    }
    this.isPaused = true;
    this.isPlaying = false;
    this.emitState();
  }

  resume() {
    if (this.chunks.length === 0) return;
    this.isPlaying = true;
    this.isPaused = false;
    this.speakCurrentChunk();
  }

  stop() {
    if (typeof window !== 'undefined') {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      window.AndroidTTS?.stop?.();
    }
    this.isPlaying = false;
    this.isPaused = false;
    this.currentIndex = 0;
    this.emitState();
  }

  seekChunk(index: number) {
    if (this.chunks.length === 0) return;
    this.currentIndex = Math.max(0, Math.min(index, this.chunks.length - 1));
    if (this.isPlaying) {
      this.speakCurrentChunk();
    } else {
      this.emitState();
    }
  }

  private speakCurrentChunk() {
    const engine = this.getEngine();
    if (engine === 'unavailable' || this.currentIndex >= this.chunks.length) {
      this.isPlaying = false;
      this.isPaused = false;
      this.emitState();
      return;
    }

    const text = this.chunks[this.currentIndex];
    this.emitState();

    if (engine === 'android_tts' && window.AndroidTTS?.speak) {
      window.AndroidTTS.speak(text, this.lang, this.rate);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = this.rate;
    utterance.lang = this.lang;

    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.voiceURI === this.voiceURI) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(this.lang.toLowerCase().slice(0, 2)));
    if (matched) {
      utterance.voice = matched;
    }

    const activeIdx = this.currentIndex;
    utterance.onend = () => {
      if (!this.isPlaying || this.isPaused || activeIdx !== this.currentIndex) return;
      if (this.currentIndex + 1 < this.chunks.length) {
        this.currentIndex += 1;
        this.speakCurrentChunk();
      } else {
        this.isPlaying = false;
        this.isPaused = false;
        this.currentIndex = 0;
        this.emitState();
        this.onComplete?.();
      }
    };

    utterance.onerror = () => {
      this.isPlaying = false;
      this.emitState();
    };

    window.speechSynthesis.speak(utterance);
  }

  private emitState() {
    this.onStateChange?.({
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      chunkIndex: this.currentIndex,
      totalChunks: this.chunks.length,
      engine: this.getEngine(),
    });
  }
}
