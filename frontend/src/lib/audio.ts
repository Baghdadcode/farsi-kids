/**
 * Uppspelning av ord och bokstäver. Prioritet:
 *  1. Släktens egna inspelningar (släktläget)
 *  2. Inspelat ljud i innehållet (content/<språk>/audio/)
 *  3. Enhetens inbyggda persiska talsyntes, men BARA om rösten körs lokalt
 *     (localService) – text skickas aldrig till en molntjänst.
 */

import type { Recording } from './api';

export type AudioSource =
  | { kind: 'recording'; recordingId: string; speaker: string }
  | { kind: 'content'; url: string }
  | { kind: 'tts'; text: string; voiceName: string }
  | { kind: 'none' };

export interface VoiceLike {
  lang: string;
  name: string;
  localService: boolean;
}

export function pickLocalPersianVoice(voices: VoiceLike[]): VoiceLike | undefined {
  const local = voices.filter((v) => v.localService);
  return local.find((v) => v.lang.toLowerCase() === 'fa-ir') ?? local.find((v) => v.lang.toLowerCase().startsWith('fa'));
}

export function chooseSource(opts: {
  recordings: Recording[];
  contentAudioUrl: string | null;
  text: string;
  voices: VoiceLike[];
}): AudioSource {
  const rec = [...opts.recordings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (rec) return { kind: 'recording', recordingId: rec.id, speaker: rec.speaker_label };
  if (opts.contentAudioUrl) return { kind: 'content', url: opts.contentAudioUrl };
  const voice = pickLocalPersianVoice(opts.voices);
  if (voice) return { kind: 'tts', text: opts.text, voiceName: voice.name };
  return { kind: 'none' };
}

export function availableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices();
}

let current: HTMLAudioElement | null = null;

/** Spelar upp en ljudfil. `rate` < 1 = långsammare (tonhöjden behålls i moderna webbläsare). */
export async function playUrl(url: string, rate = 1): Promise<void> {
  current?.pause();
  current = new Audio(url);
  if (rate !== 1) {
    current.playbackRate = rate;
    (current as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
  }
  await current.play();
}

/** Uppspelningshastighet för "långsamt" (sköldpaddan). */
export const SLOW_RATE = 0.65;

export function speak(text: string, voiceName: string, rate = 0.8): void {
  const synth = window.speechSynthesis;
  const voice = synth.getVoices().find((v) => v.name === voiceName);
  if (!voice || !voice.localService) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  synth.speak(u);
}
