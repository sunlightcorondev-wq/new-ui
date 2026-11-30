// Web Audio API custom synthesizers for luxury, elegant notification chimes.
// This ensures that chime sounds work perfectly offline, do not require downloading large sound assets,
// and have zero 404 errors.

export type ChimeType = 'bell' | 'executive' | 'marimba' | 'ping';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

/**
 * Play a high-quality synthesized notification chime
 * @param type Style of chime to play
 * @param volume Volume level from 0.0 to 1.0
 */
export function playNotificationChime(type: ChimeType, volume: number = 0.5) {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    
    // Master Gain control for volume
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(volume, now);
    masterGain.connect(ctx.destination);

    switch (type) {
      case 'bell':
        playDeskBell(ctx, masterGain);
        break;
      case 'executive':
        playExecutiveChime(ctx, masterGain);
        break;
      case 'marimba':
        playMarimbaTrio(ctx, masterGain);
        break;
      case 'ping':
        playMinimalistPing(ctx, masterGain);
        break;
      default:
        playDeskBell(ctx, masterGain);
    }
  } catch (error) {
    console.warn('Failed to play synthesized chime:', error);
  }
}

/**
 * Synthesizes a luxury brass concierge desk bell ("Ding!")
 * Characterized by a sharp hammer attack, a high fundamental frequency,
 * and a rich set of non-integer high-pitched metallic harmonics that ring beautifully.
 */
function playDeskBell(ctx: AudioContext, destination: AudioNode) {
  const now = ctx.currentTime;
  const fundamental = 1396.91; // F6 note - bright, luxury desk bell register

  // Classic bell metallic inharmonic ratios with individual volume weights and decay coefficients
  const harmonics = [
    { ratio: 1.0, gain: 0.5, decay: 2.2, type: 'sine' },      // Fundamental ring
    { ratio: 1.5, gain: 0.25, decay: 1.4, type: 'sine' },     // Warm fifth
    { ratio: 1.98, gain: 0.18, decay: 1.1, type: 'sine' },    // Minor octave interval (creates bell ring)
    { ratio: 2.44, gain: 0.12, decay: 0.7, type: 'sine' },    // High metallic shimmer
    { ratio: 3.0, gain: 0.08, decay: 0.4, type: 'sine' },     // Perfect fifth harmonic
    { ratio: 4.15, gain: 0.05, decay: 0.25, type: 'sine' },   // Ultra-high strike transient
  ] as const;

  harmonics.forEach((h) => {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = h.type;
    osc.frequency.value = fundamental * h.ratio;

    // Instant strike transient envelope
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(h.gain, now + 0.003);
    // Smooth exponential ring resonance
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + h.decay);

    osc.connect(gainNode);
    gainNode.connect(destination);

    osc.start(now);
    osc.stop(now + h.decay + 0.1);
  });

  // Physical hammer strike "clonk" transient (for wood/metal hammer contact)
  const strikeOsc = ctx.createOscillator();
  const strikeGain = ctx.createGain();

  strikeOsc.type = 'triangle';
  strikeOsc.frequency.setValueAtTime(500, now);
  strikeOsc.frequency.exponentialRampToValueAtTime(150, now + 0.06);

  strikeGain.gain.setValueAtTime(0, now);
  strikeGain.gain.linearRampToValueAtTime(0.18, now + 0.002);
  strikeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

  strikeOsc.connect(strikeGain);
  strikeGain.connect(destination);

  strikeOsc.start(now);
  strikeOsc.stop(now + 0.1);
}

/**
 * Synthesizes a warm, soothing, professional corporate lounge chime
 * Employs a dual-tone staggering chord (perfect fifths/sixths) with a gentle attack envelope.
 */
function playExecutiveChime(ctx: AudioContext, destination: AudioNode) {
  const now = ctx.currentTime;
  const notes = [659.25, 987.77, 1318.51]; // E5, B5, E6 - pure, luxury stacked fifths/octaves

  notes.forEach((freq, idx) => {
    const noteTime = now + idx * 0.06; // Elegant harp-like staggered delay
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    // Fundamental note
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, noteTime);

    // Warm, lush octave-down undertone for luxury body
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(freq / 2, noteTime);

    // Soft, plush attack envelope (concierge digital lounge)
    gainNode.gain.setValueAtTime(0, noteTime);
    gainNode.gain.linearRampToValueAtTime(idx === 0 ? 0.35 : 0.25, noteTime + 0.12);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, noteTime + 1.8);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.15, noteTime);

    osc.connect(gainNode);
    subOsc.connect(subGain);
    subGain.connect(gainNode);
    
    gainNode.connect(destination);

    osc.start(noteTime);
    subOsc.start(noteTime);
    
    osc.stop(noteTime + 2.0);
    subOsc.stop(noteTime + 2.0);
  });
}

/**
 * Synthesizes a natural, rich wooden marimba arpeggio
 * Fast attack, dry wooden decay, and highly resonant high harmonics.
 */
function playMarimbaTrio(ctx: AudioContext, destination: AudioNode) {
  const now = ctx.currentTime;
  const notes = [587.33, 880.00, 1174.66]; // D5, A5, D6 - high-end marimba ascending arpeggio

  notes.forEach((freq, idx) => {
    const noteTime = now + idx * 0.09; // Play in rapid succession

    const osc = ctx.createOscillator();
    const strikeHarmonic = ctx.createOscillator();
    const gainNode = ctx.createGain();

    // Wood bar simulator (triangle wave gives that hollow wood resonance)
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, noteTime);

    // Marimba physical bar strike overtone (rings at 3.0x frequency)
    strikeHarmonic.type = 'sine';
    strikeHarmonic.frequency.setValueAtTime(freq * 3.0, noteTime);

    gainNode.gain.setValueAtTime(0, noteTime);
    gainNode.gain.linearRampToValueAtTime(0.4, noteTime + 0.002);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.45);

    // High overtone decays exceptionally fast to simulate mallet strike
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.15, noteTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.06);

    osc.connect(gainNode);
    strikeHarmonic.connect(overtoneGain);
    overtoneGain.connect(gainNode);

    gainNode.connect(destination);

    osc.start(noteTime);
    strikeHarmonic.start(noteTime);

    osc.stop(noteTime + 0.6);
    strikeHarmonic.stop(noteTime + 0.6);
  });
}

/**
 * Synthesizes a subtle, minimal, high-frequency digital ping
 * Elegant, discreet, and fast decay. Perfect for low-key office spaces.
 */
function playMinimalistPing(ctx: AudioContext, destination: AudioNode) {
  const now = ctx.currentTime;
  const freq = 1174.66; // D6 note

  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);

  gainNode.gain.setValueAtTime(0, now);
  gainNode.gain.linearRampToValueAtTime(0.35, now + 0.008);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

  osc.connect(gainNode);
  gainNode.connect(destination);

  osc.start(now);
  osc.stop(now + 0.4);
}
