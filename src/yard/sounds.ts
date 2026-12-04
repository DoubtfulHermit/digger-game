export type Cue =
  | 'scoop'
  | 'tip'
  | 'arrive'
  | 'away'
  | 'horn'
  | 'wash'
  | 'rinse'
  | 'mud'
  | 'clean'
  | 'blow'
  | 'splash';

export class YardAudio {
  private context?: AudioContext;
  private bus?: GainNode;
  private hornAt = -1;
  private noise?: AudioBuffer;
  private speaking = false;

  unlock() {
    try {
      if (!this.context) {
        const Audio =
          window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Audio) return;
        this.context = new Audio();
        this.bus = this.context.createGain();
        this.bus.connect(this.context.destination);
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch {
      /* Visual cues work on devices without Web Audio. */
    }
  }

  quiet() {
    if (this.speaking) {
      window.speechSynthesis?.cancel();
      this.speaking = false;
    }
    if (!this.context || !this.bus) return;
    this.bus.disconnect();
    this.bus = this.context.createGain();
    this.bus.connect(this.context.destination);
  }

  close() {
    this.quiet();
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined;
    this.noise = undefined;
  }

  count(load: number) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
    const voice = new SpeechSynthesisUtterance(['One', 'Two', 'Three'][load - 1]);
    voice.lang = 'en';
    voice.rate = 0.85;
    voice.volume = 0.6;
    if (this.speaking) window.speechSynthesis.cancel();
    this.speaking = true;
    voice.onend = () => {
      this.speaking = false;
    };
    window.speechSynthesis.speak(voice);
  }

  play(cue: Cue) {
    const ctx = this.context;
    if (!ctx || !this.bus || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const tone = (
      frequency: number,
      end: number,
      length: number,
      delay: number,
      volume: number,
      type: OscillatorType = 'sine',
    ) => {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      const start = now + delay;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(end, start + length);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(gain);
      gain.connect(this.bus!);
      oscillator.start(start);
      oscillator.stop(start + length + 0.02);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    };
    if (cue === 'horn') {
      if (now - this.hornAt < 0.38) return;
      this.hornAt = now;
      tone(277, 261, 0.22, 0, 0.1, 'triangle');
      tone(349, 330, 0.32, 0.14, 0.075, 'triangle');
    } else if (
      cue === 'scoop' ||
      cue === 'tip' ||
      cue === 'wash' ||
      cue === 'rinse' ||
      cue === 'mud' ||
      cue === 'blow' ||
      cue === 'splash'
    ) {
      const source = ctx.createBufferSource(),
        gain = ctx.createGain(),
        filter = ctx.createBiquadFilter();
      if (!this.noise) {
        this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      source.buffer = this.noise;
      filter.type = 'bandpass';
      const water = cue === 'blow' || cue === 'splash' || cue === 'rinse';
      filter.frequency.value = {
        blow: 1180,
        splash: 1850,
        rinse: 2400,
        mud: 680,
        wash: 1550,
        scoop: 510,
        tip: 1050,
      }[cue];
      filter.Q.value = 0.65;
      const delay = { blow: 0.48, splash: 0.29, rinse: 0, mud: 0, wash: 0, scoop: 0.29, tip: 0.48 }[cue];
      const start = now + delay;
      const length = cue === 'blow' ? 0.83 : cue === 'rinse' ? 0.25 : 0.49;
      if (water || cue === 'mud')
        filter.frequency.exponentialRampToValueAtTime(
          cue === 'rinse' ? 950 : cue === 'mud' ? 240 : cue === 'blow' ? 480 : 650,
          start + length,
        );
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(cue === 'rinse' ? 0.085 : 0.13, start + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.bus);
      source.start(start);
      source.stop(start + length + 0.01);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        filter.disconnect();
      };
      if (cue === 'scoop' || cue === 'tip') tone(112, cue === 'scoop' ? 157 : 95, 0.34, 0, 0.065, 'triangle');
    } else if (cue === 'clean') {
      [523, 659, 784].forEach((hz, i) => tone(hz, hz, 0.25, i * 0.085, 0.075));
    } else if (cue === 'away') {
      [392, 494, 587].forEach((hz, i) => tone(hz, hz, 0.26, i * 0.13, 0.075));
    } else {
      tone(392, 440, 0.18, 0, 0.045);
    }
  }
}
