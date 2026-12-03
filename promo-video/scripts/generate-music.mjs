// Synthesizes a light, warm, editorial ambient background track (stereo 44.1kHz WAV)
// Progression: Cmaj9 -> Am9 -> Fmaj9 -> G6 at 88 BPM (~43.6 seconds)
import fs from "node:fs";
import path from "node:path";

const SAMPLE_RATE = 44100;
const BPM = 88;
const BEAT_SEC = 60 / BPM;
const BAR_SEC = BEAT_SEC * 4;
const NUM_BARS = 26; // 26 bars = ~70.9s
const DURATION = NUM_BARS * BAR_SEC + 1.5;
const NUM_SAMPLES = Math.ceil(DURATION * SAMPLE_RATE);

const left = new Float32Array(NUM_SAMPLES);
const right = new Float32Array(NUM_SAMPLES);

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Warm Rhodes / felt electric piano note
function addRhodesNote(startSec, durSec, midi, vel, pan = 0) {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor((durSec + 1.2) * SAMPLE_RATE);
  const gainL = vel * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = vel * Math.sin(((pan + 1) * Math.PI) / 4);

  const detune = 1.0014;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= NUM_SAMPLES) continue;
    const t = i / SAMPLE_RATE;

    // Gentle attack (18ms) + warm natural decay
    const attack = t < 0.018 ? t / 0.018 : 1;
    const decay = Math.exp(-t * 1.15);
    const release = t > durSec ? Math.exp(-(t - durSec) * 4.5) : 1;
    const env = attack * decay * release;

    // Rhodes-like harmonic spectrum: warm fundamental + soft tine shimmer at attack
    const tineEnv = Math.exp(-t * 9.0);
    const fundamental = Math.sin(2 * Math.PI * freq * t);
    const second = 0.22 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 1.8);
    const third = 0.07 * Math.sin(2 * Math.PI * freq * 3 * t) * tineEnv;
    const bell = 0.04 * Math.sin(2 * Math.PI * freq * 5 * t) * tineEnv;

    const sampleL = (fundamental + second + third + bell) * env;
    const sampleR =
      (Math.sin(2 * Math.PI * freq * detune * t) + second + third + bell) * env;

    left[idx] += sampleL * gainL;
    right[idx] += sampleR * gainR;
  }
}

// Soft plucked mallet / acoustic kalimba accent
function addPluck(startSec, midi, vel, pan = 0) {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(1.4 * SAMPLE_RATE);
  const gainL = vel * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = vel * Math.sin(((pan + 1) * Math.PI) / 4);

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= NUM_SAMPLES) continue;
    const t = i / SAMPLE_RATE;
    const attack = t < 0.006 ? t / 0.006 : 1;
    const env = attack * Math.exp(-t * 4.2);
    const sig =
      (Math.sin(2 * Math.PI * freq * t) +
        0.18 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 7.5)) *
      env;
    left[idx] += sig * gainL;
    right[idx] += sig * gainR;
  }
}

// Airy warm bass pad
function addPadNote(startSec, durSec, midi, vel) {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor((durSec + 0.8) * SAMPLE_RATE);

  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= NUM_SAMPLES) continue;
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.45);
    const release = t > durSec ? Math.exp(-(t - durSec) * 2.5) : 1;
    const env = attack * release;
    const s1 = Math.sin(2 * Math.PI * freq * t);
    const s2 = 0.25 * Math.sin(2 * Math.PI * freq * 2 * t);
    const val = (s1 + s2) * env * vel;
    left[idx] += val;
    right[idx] += val;
  }
}

// Very gentle brushed shaker tick (filtered white noise, super subtle)
let seed = 1337;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
}

function addSoftPulse(startSec, vel, pan = 0) {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(0.055 * SAMPLE_RATE);
  const gainL = vel * Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = vel * Math.sin(((pan + 1) * Math.PI) / 4);

  let prev = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= NUM_SAMPLES) continue;
    const t = i / SAMPLE_RATE;
    const env = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 65);
    const n = rand();
    // Simple high-pass-ish brush texture
    const brushed = (n - prev * 0.7) * 0.5;
    prev = n;
    left[idx] += brushed * env * gainL;
    right[idx] += brushed * env * gainR;
  }
}

// 4-bar chord cycle: Cmaj9, Am9, Fmaj9, G6
const progression = [
  { bass: 48, chord: [60, 64, 67, 71, 74], arp: [72, 76, 79, 83, 79, 76] }, // Cmaj9
  { bass: 45, chord: [57, 60, 64, 67, 71], arp: [72, 76, 79, 76, 71, 72] }, // Am9
  { bass: 41, chord: [53, 57, 60, 64, 67], arp: [69, 72, 76, 79, 76, 72] }, // Fmaj9
  { bass: 43, chord: [55, 59, 62, 64, 67], arp: [71, 74, 79, 76, 74, 71] }, // G6
];

for (let bar = 0; bar < NUM_BARS; bar++) {
  const barStart = bar * BAR_SEC;
  const p = progression[bar % progression.length];
  const isFinalBar = bar === NUM_BARS - 1;
  const sectionGain = bar < 2 ? 0.72 : isFinalBar ? 0.8 : 1.0;

  // Warm bass pad
  addPadNote(barStart, BAR_SEC * 0.96, p.bass, 0.14 * sectionGain);

  // Rolled Rhodes chord on beat 1
  p.chord.forEach((midi, idx) => {
    const pan = -0.35 + (idx / (p.chord.length - 1)) * 0.7;
    addRhodesNote(barStart + idx * 0.022, BAR_SEC * 0.85, midi, 0.085 * sectionGain, pan);
  });

  // Gentle chord re-voicing on beat 3 (after intro)
  if (bar >= 1 && !isFinalBar) {
    p.chord.slice(1, 4).forEach((midi, idx) => {
      addRhodesNote(
        barStart + BEAT_SEC * 2.5 + idx * 0.018,
        BEAT_SEC * 1.4,
        midi,
        0.045 * sectionGain,
        (idx - 1) * 0.3
      );
    });
  }

  // Light melodic plucks (bars 2..14)
  if (bar >= 2 && bar < NUM_BARS - 1) {
    const offsets = [0, 0.75, 1.5, 2.0, 2.75, 3.5];
    offsets.forEach((beatOff, i) => {
      const midi = p.arp[i % p.arp.length];
      const pan = i % 2 === 0 ? -0.28 : 0.28;
      addPluck(barStart + beatOff * BEAT_SEC, midi, 0.055 * sectionGain, pan);
    });
  }

  // Subtle brushed pulse (bars 2..13) — airy, never heavy
  if (bar >= 2 && bar < NUM_BARS - 2) {
    for (let eighth = 0; eighth < 8; eighth++) {
      const accent = eighth % 2 === 0 ? 0.022 : 0.011;
      addSoftPulse(barStart + eighth * (BEAT_SEC / 2), accent, eighth % 2 === 0 ? -0.15 : 0.15);
    }
  }
}

// Final resolving Cmaj9 chime on bar 16
addRhodesNote(NUM_BARS * BAR_SEC - 0.1, 2.2, 60, 0.08, -0.2);
addRhodesNote(NUM_BARS * BAR_SEC - 0.05, 2.2, 64, 0.075, 0.0);
addRhodesNote(NUM_BARS * BAR_SEC, 2.2, 67, 0.075, 0.2);
addRhodesNote(NUM_BARS * BAR_SEC + 0.05, 2.2, 71, 0.07, 0.35);

// Gentle one-pole low-pass filter for warm analog sheen (~6.5kHz)
const alpha = 0.58;
let lpL = 0;
let lpR = 0;
for (let i = 0; i < NUM_SAMPLES; i++) {
  lpL = lpL + alpha * (left[i] - lpL);
  lpR = lpR + alpha * (right[i] - lpR);
  left[i] = lpL;
  right[i] = lpR;
}

// Simple warm stereo delay / room reverb tap
const delaySamplesL = Math.floor(0.24 * SAMPLE_RATE);
const delaySamplesR = Math.floor(0.31 * SAMPLE_RATE);
for (let i = Math.max(delaySamplesL, delaySamplesR); i < NUM_SAMPLES; i++) {
  left[i] += right[i - delaySamplesL] * 0.22;
  right[i] += left[i - delaySamplesR] * 0.22;
}

// Fade in (1.2s) and fade out (2.5s) + gentle normalization
const fadeInSamples = Math.floor(1.2 * SAMPLE_RATE);
const fadeOutSamples = Math.floor(2.5 * SAMPLE_RATE);
let peak = 0;
for (let i = 0; i < NUM_SAMPLES; i++) {
  let env = 1;
  if (i < fadeInSamples) env *= i / fadeInSamples;
  if (i > NUM_SAMPLES - fadeOutSamples) {
    env *= (NUM_SAMPLES - i) / fadeOutSamples;
  }
  left[i] *= env;
  right[i] *= env;
  peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
}

const targetPeak = 0.42; // Gentle, non-heavy background level
const norm = peak > 0 ? targetPeak / peak : 1;

// Write 16-bit PCM WAV
const outPath = path.resolve("/home/zach/code/promo-video/public/assets/bg-track.wav");
const dataSize = NUM_SAMPLES * 2 * 2;
const buffer = Buffer.alloc(44 + dataSize);

buffer.write("RIFF", 0);
buffer.writeUInt32LE(36 + dataSize, 4);
buffer.write("WAVE", 8);
buffer.write("fmt ", 12);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20); // PCM
buffer.writeUInt16LE(2, 22); // stereo
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
buffer.writeUInt16LE(4, 32);
buffer.writeUInt16LE(16, 34);
buffer.write("data", 36);
buffer.writeUInt32LE(dataSize, 40);

let offset = 44;
for (let i = 0; i < NUM_SAMPLES; i++) {
  const sL = Math.max(-1, Math.min(1, left[i] * norm));
  const sR = Math.max(-1, Math.min(1, right[i] * norm));
  buffer.writeInt16LE(Math.round(sL * 32767), offset);
  buffer.writeInt16LE(Math.round(sR * 32767), offset + 2);
  offset += 4;
}

fs.writeFileSync(outPath, buffer);
console.log(`Generated ${outPath} (${DURATION.toFixed(1)}s, ${(buffer.length / 1024 / 1024).toFixed(2)} MB)`);
