import { encodeWav } from './wav.js';

/** Synthetic notes used by the offline demo. No real people or numbers. */
export const SAMPLE_NOTES = [
  'Kal subah 10 baje Ramesh ji ke ghar AC repair ka kaam hai, advance 500 mila.',
  'Meera Apartments mein aaj dopahar 2:30 baje fan installation, 1200 rupaye baaki hai.',
  'Sanjay Electronics se shaam saade 5 baje spare parts pickup karna hai, koi payment nahi.',
  'Friday 11 am geyser service for Dr. Mehta, payment 800 pending.',
];

/**
 * Offline stand-in for Gnani. Speech-to-text returns a canned Hinglish note (picked from the
 * audio size so it is deterministic); text-to-speech returns a short soft tone as a valid WAV.
 * The browser then speaks the text itself with the Web Speech API.
 */
export function createMockVoice({ notes = SAMPLE_NOTES } = {}) {
  return {
    name: 'mock',
    live: false,
    async transcribe(audio) {
      // WAV bytes are 44 + 2 per sample, so index by sample count to reach every note.
      const transcript = notes[Math.floor(audio.length / 2) % notes.length];
      return { transcript, language: 'hi-en' };
    },
    async synthesize(text) {
      const rate = 16000;
      const samples = Array.from({ length: rate * 0.25 }, (_, i) =>
        0.2 * Math.sin((2 * Math.PI * 660 * i) / rate) * Math.min(1, (rate * 0.25 - i) / 800));
      return { audio: encodeWav(samples, rate), contentType: 'audio/wav', text };
    },
  };
}
