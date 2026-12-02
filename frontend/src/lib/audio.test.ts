import { describe, expect, it } from 'vitest';
import { chooseSource, pickLocalPersianVoice } from './audio';
import type { Recording } from './api';

const rec = (id: string, created_at: string): Recording => ({
  id, created_at, language_code: 'fa-IR', item_id: 'word:maman', custom_text: null, translit: null,
  speaker_label: 'Khale', mime_type: 'audio/webm',
});

describe('ljudkälla', () => {
  it('föredrar senaste släktinspelningen', () => {
    const s = chooseSource({
      recordings: [rec('a', '2026-01-01T00:00:00Z'), rec('b', '2026-02-01T00:00:00Z')],
      contentAudioUrl: '/x.mp3', text: 'مامان', voices: [],
    });
    expect(s).toEqual({ kind: 'recording', recordingId: 'b', speaker: 'Khale' });
  });

  it('använder innehållsljud om inspelning saknas', () => {
    expect(chooseSource({ recordings: [], contentAudioUrl: '/x.mp3', text: 'x', voices: [] }))
      .toEqual({ kind: 'content', url: '/x.mp3' });
  });

  it('använder aldrig molnröster', () => {
    const voices = [{ lang: 'fa-IR', name: 'Moln', localService: false }];
    expect(chooseSource({ recordings: [], contentAudioUrl: null, text: 'x', voices }).kind).toBe('none');
  });

  it('använder lokal persisk röst som sista utväg', () => {
    const voices = [
      { lang: 'sv-SE', name: 'Alva', localService: true },
      { lang: 'fa-IR', name: 'Dilara', localService: true },
    ];
    expect(chooseSource({ recordings: [], contentAudioUrl: null, text: 'نان', voices }))
      .toEqual({ kind: 'tts', text: 'نان', voiceName: 'Dilara' });
    expect(pickLocalPersianVoice([{ lang: 'fa', name: 'F', localService: true }])?.name).toBe('F');
  });
});

describe('långsam uppspelning', () => {
  it('sätter uppspelningshastigheten och behåller tonhöjden', async () => {
    const { playUrl, SLOW_RATE } = await import('./audio');
    const created: { playbackRate: number; preservesPitch?: boolean }[] = [];
    const { vi } = await import('vitest');
    vi.stubGlobal('Audio', vi.fn(function (this: { playbackRate: number; play: () => Promise<void>; pause: () => void }) {
      this.playbackRate = 1;
      this.play = () => Promise.resolve();
      this.pause = () => undefined;
      created.push(this);
    }));
    await playUrl('blob:x', SLOW_RATE);
    expect(created[0].playbackRate).toBe(SLOW_RATE);
    expect(created[0].preservesPitch).toBe(true);
    await playUrl('blob:y');
    expect(created[1].playbackRate).toBe(1);
    vi.unstubAllGlobals();
  });
});
