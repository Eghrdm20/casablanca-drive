/**
 * Authentic Moroccan Soundscape & Vehicle Audio Engine (Web Audio API)
 * Synthesizes Casablanca Petit Taxi klaxon, Tramway bell, dynamic engine rev,
 * Atlantic waves near Corniche/Hassan II, tire drift, Moroccan radio groove,
 * and Darija/Arabic GPS voice navigation announcements.
 */

export class MoroccanAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.radioGain = null;
    this.waveGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.driftGain = null;
    this.radioTimer = null;
    this.radioPlaying = false;
    this.sfxMuted = false;
    this.voiceNavEnabled = true;
    this.initialized = false;
    this.lastTramBell = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.75;
    this.sfxGain.connect(this.masterGain);

    this.radioGain = this.ctx.createGain();
    this.radioGain.gain.value = 0.34;
    this.radioGain.connect(this.masterGain);

    this._setupEngine();
    this._setupDrift();
    this._setupOceanWaves();

    this.initialized = true;
  }

  _setupEngine() {
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'triangle';
    this.engineOsc1.frequency.value = 54;
    this.engineOsc2.frequency.value = 108;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 210;
    this.engineFilter.Q.value = 2.2;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.04;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  _setupDrift() {
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 4.5;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;

    noise.connect(filter);
    filter.connect(this.driftGain);
    this.driftGain.connect(this.sfxGain);
    noise.start();
  }

  _setupOceanWaves() {
    const bufferSize = this.ctx.sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = last * 3.0;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    // Gentle wave swell LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain);

    this.waveGain = this.ctx.createGain();
    this.waveGain.gain.value = 0;
    lfoGain.connect(this.waveGain.gain);

    noise.connect(filter);
    filter.connect(this.waveGain);
    this.waveGain.connect(this.sfxGain);
    noise.start();
    lfo.start();
  }

  updateDriving(speedAbs, throttleActive, drifting, distToOcean) {
    if (!this.initialized || !this.ctx) return;
    const t = this.ctx.currentTime;
    const speedRatio = Math.min(1, speedAbs / 120);
    const gearMod = (speedAbs % 28) / 28;
    const baseFreq = 46 + speedRatio * 70 + gearMod * 42 + (throttleActive ? 14 : 0);

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(175 + speedRatio * 680 + (throttleActive ? 180 : 0), t, 0.08);
    const targetVol = this.sfxMuted ? 0 : 0.032 + speedRatio * 0.068 + (throttleActive ? 0.02 : 0);
    this.engineGain.gain.setTargetAtTime(targetVol, t, 0.08);

    const targetDrift = (!this.sfxMuted && drifting && speedAbs > 18) ? 0.09 : 0;
    this.driftGain.gain.setTargetAtTime(targetDrift, t, 0.05);

    const oceanVol = this.sfxMuted ? 0 : Math.max(0, 1 - distToOcean / 240) * 0.14;
    this.waveGain.gain.setTargetAtTime(oceanVol, t, 0.25);
  }

  // Authentic Casablanca double-tap / rhythmic klaxon horn
  playHorn(pattern = 'double', volume = 0.75) {
    this.init();
    if (!this.ctx || this.sfxMuted) return;
    const now = this.ctx.currentTime;
    const taps = pattern === 'double'
      ? [[0, 0.13], [0.19, 0.26]]
      : [[0, 0.22]];

    for (const [offset, dur] of taps) {
      const start = now + offset;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.18 * volume, start + 0.018);
      g.gain.setValueAtTime(0.16 * volume, start + dur - 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 920;
      filter.Q.value = 1.6;

      // Dual-tone Moroccan car horn chord (F4 + A4-ish)
      for (const freq of [348, 442]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        osc.connect(filter);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      }

      filter.connect(g);
      g.connect(this.sfxGain);
    }
  }

  // Casa Tramway metallic bell "din-din!"
  playTramBell(distance = 0) {
    if (!this.initialized || !this.ctx || this.sfxMuted) return;
    const nowMs = Date.now();
    if (nowMs - this.lastTramBell < 4200) return;
    this.lastTramBell = nowMs;

    const vol = Math.max(0.08, 1 - distance / 130) * 0.22;
    const now = this.ctx.currentTime;
    for (const delay of [0, 0.26]) {
      const start = now + delay;
      for (const [freq, amp] of [[1180, 0.7], [2360, 0.4], [3120, 0.25]]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(vol * amp, start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(start);
        osc.stop(start + 0.7);
      }
    }
  }

  // Subtle radio click when toggling voice chat mic
  playMicClick(opening = true) {
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 580 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 880 : 290, now + 0.075);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  // Toggle authentic Moroccan Gnawa / Chaabi-inspired synth radio loop ("إذاعة كازا")
  toggleRadio() {
    this.init();
    if (this.radioPlaying) {
      this.stopRadio();
      return false;
    }
    this.startRadio();
    return true;
  }

  startRadio() {
    if (!this.ctx || this.radioPlaying) return;
    this.radioPlaying = true;
    // Moroccan Hijaz / pentatonic inspired riff frequencies (D3, Eb3, F#3, G3, A3, Bb3, C4, D4)
    const scale = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66];
    const riff = [0, 3, 2, 0, 4, 3, 2, 1, 0, 3, 4, 5, 4, 3, 2, 0];
    // Classic Moroccan 6/8 Chaabi bendir pattern (D = Dum, T = Tek)
    const bendir = [1, 0, 2, 1, 2, 0, 1, 2, 0, 2, 1, 2];
    let step = 0;

    this.radioTimer = setInterval(() => {
      if (!this.ctx || !this.radioPlaying) return;
      const now = this.ctx.currentTime;

      // Bendir / Darbuka percussion
      const hit = bendir[step % bendir.length];
      if (hit === 1) {
        // Low Dum
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(g);
        g.connect(this.radioGain);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (hit === 2) {
        // Crisp Tek
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(210, now + 0.055);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(g);
        g.connect(this.radioGain);
        osc.start(now);
        osc.stop(now + 0.07);
      }

      // Guembri / Oud plucked melody
      if (step % 2 === 0 || step % 6 === 3) {
        const note = scale[riff[step % riff.length]];
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(note * (step % 8 === 0 ? 1 : 2), now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1300, now);
        filter.frequency.exponentialRampToValueAtTime(280, now + 0.24);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.connect(filter);
        filter.connect(g);
        g.connect(this.radioGain);
        osc.start(now);
        osc.stop(now + 0.28);
      }

      step = (step + 1) % 48;
    }, 175);
  }

  stopRadio() {
    this.radioPlaying = false;
    if (this.radioTimer) {
      clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
  }

  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    return !this.sfxMuted;
  }

  // Spoken Darija/Arabic GPS Navigation Prompt
  speakArabic(text) {
    if (!this.voiceNavEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ar-MA';
      utter.rate = 1.02;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const arVoice = voices.find((v) => /ar[-_]MA/i.test(v.lang))
        || voices.find((v) => /^ar/i.test(v.lang));
      if (arVoice) utter.voice = arVoice;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted browsers
    }
  }
}
