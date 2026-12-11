// Audio DSP Service: Vocal Mastering for Quran Reciters
// Features: 250Hz Resonance Notch Cut, 3500Hz Presence/Brilliance Boost, and Spiritual Sanctuary Reverb
// Optimized with Dynamic Limiter and Ultra-Light Impulse to prevent mobile distortion and stuttering.

export interface AudioDspConfig {
    enabled: boolean;
    cut250Gain: number;       // In dB (e.g. -3.5 dB to cut boxiness/resonance)
    boost3500Gain: number;    // In dB (e.g. +2.0 dB for gentle clarity without clipping)
    reverbLevel: number;      // 0.0 to 0.4 (e.g. 0.12 for subtle natural ambience)
    presetName: 'recommended' | 'haram' | 'studio' | 'custom';
}

export const DEFAULT_DSP_CONFIG: AudioDspConfig = {
    enabled: false,           // Disabled by default: native hardware playback for 100% pure audio without clipping
    cut250Gain: -3.5,         // خفض رنين طفيف ومريح
    boost3500Gain: 2.0,       // وضوح هادئ بدون تشويه (+2.0dB بدلاً من +4.5dB)
    reverbLevel: 0.12,        // صدى خفيف موزون (12%)
    presetName: 'recommended'
};

const STORAGE_KEY = 'qran_audio_dsp_settings_v2';
const LEGACY_STORAGE_KEY = 'qran_audio_dsp_settings_v1';

class AudioDspManager {
    private audioCtx: AudioContext | null = null;
    private sourceNode: MediaElementAudioSourceNode | null = null;
    private attachedAudioElement: HTMLAudioElement | null = null;
    
    // DSP Nodes
    private filter250Node: BiquadFilterNode | null = null;
    private filter3500Node: BiquadFilterNode | null = null;
    private convolverNode: ConvolverNode | null = null;
    private wetGainNode: GainNode | null = null;
    private dryGainNode: GainNode | null = null;
    private masterGainNode: GainNode | null = null;
    private limiterNode: DynamicsCompressorNode | null = null;

    private config: AudioDspConfig;
    private listeners: Set<(config: AudioDspConfig) => void> = new Set();

    constructor() {
        this.config = this.loadConfig();
    }

    private loadConfig(): AudioDspConfig {
        try {
            // Clean up legacy v1 storage which had enabled: true by default
            if (typeof localStorage !== 'undefined') {
                if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
                    localStorage.removeItem(LEGACY_STORAGE_KEY);
                }
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    return { ...DEFAULT_DSP_CONFIG, ...parsed };
                }
            }
        } catch (e) {
            console.warn('[AudioDsp] Failed to load config from storage:', e);
        }
        return { ...DEFAULT_DSP_CONFIG };
    }

    public saveConfig(newConfig: Partial<AudioDspConfig>) {
        this.config = { ...this.config, ...newConfig };
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
            }
        } catch (e) {
            console.warn('[AudioDsp] Failed to save config to storage:', e);
        }
        this.applyParameters();
        this.notifyListeners();
    }

    public getConfig(): AudioDspConfig {
        return { ...this.config };
    }

    public subscribe(listener: (config: AudioDspConfig) => void) {
        this.listeners.add(listener);
        listener(this.getConfig());
        return () => {
            this.listeners.delete(listener);
        };
    }

    private notifyListeners() {
        const current = this.getConfig();
        this.listeners.forEach(l => l(current));
    }

    /**
     * Synthesizes an acoustic impulse response mimicking a large carpeted sanctuary / mosque
     * Optimized for mobile: short 0.5s duration and high decay to eliminate CPU buffer underruns.
     */
    private createSanctuaryImpulse(ctx: AudioContext, duration = 0.5, decay = 3.6): AudioBuffer {
        const sampleRate = ctx.sampleRate;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const impulse = ctx.createBuffer(2, length, sampleRate);
        const left = impulse.getChannelData(0);
        const right = impulse.getChannelData(1);

        // Discrete early reflections in first 35ms
        const earlyReflections = [
            { time: 0.010, gain: 0.35 },
            { time: 0.018, gain: 0.28 },
            { time: 0.026, gain: 0.20 },
            { time: 0.034, gain: 0.15 },
        ];

        let prevL = 0;
        let prevR = 0;
        let maxPeak = 0.001;

        for (let i = 0; i < length; i++) {
            const progress = i / length;
            // Exponential volume envelope
            const envelope = Math.pow(1 - progress, decay);

            // Gaussian/uniform noise with soft lowpass filtering (damping highs over time)
            const rawL = (Math.random() * 2 - 1);
            const rawR = (Math.random() * 2 - 1);

            // Progressive LP filter: alpha decreases as time progresses
            const filterCoeff = Math.max(0.06, 0.40 - progress * 0.30);
            prevL = prevL + filterCoeff * (rawL - prevL);
            prevR = prevR + filterCoeff * (rawR - prevR);

            let sampleL = prevL * envelope;
            let sampleR = prevR * envelope;

            // Inject early reflection spikes
            for (const er of earlyReflections) {
                const sampleIdx = Math.floor(er.time * sampleRate);
                if (Math.abs(i - sampleIdx) < 2) {
                    sampleL += (er.gain * (Math.random() * 0.3 + 0.7)) * 0.4;
                    sampleR += (er.gain * (Math.random() * 0.3 + 0.7)) * 0.4;
                }
            }

            left[i] = sampleL;
            right[i] = sampleR;

            if (Math.abs(sampleL) > maxPeak) maxPeak = Math.abs(sampleL);
            if (Math.abs(sampleR) > maxPeak) maxPeak = Math.abs(sampleR);
        }

        // Normalize impulse peak amplitude to 0.30 to ensure it never adds clipping energy
        const normFactor = 0.30 / maxPeak;
        for (let i = 0; i < length; i++) {
            left[i] *= normFactor;
            right[i] *= normFactor;
        }

        return impulse;
    }

    /**
     * Initializes the Web Audio API graph and attaches to the HTMLAudioElement
     */
    public attachAudioElement(audioElement: HTMLAudioElement) {
        if (this.attachedAudioElement === audioElement && this.audioCtx) {
            return;
        }

        try {
            const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
            if (!AudioCtxClass) {
                console.warn('[AudioDsp] Web Audio API is not supported in this browser.');
                return;
            }

            if (!this.audioCtx) {
                this.audioCtx = new AudioCtxClass();
            }

            const ctx = this.audioCtx;

            // Note: createMediaElementSource can ONLY be called once per audio element
            if (!this.sourceNode || this.attachedAudioElement !== audioElement) {
                try {
                    this.sourceNode = ctx.createMediaElementSource(audioElement);
                } catch (e: any) {
                    console.warn('[AudioDsp] MediaElementAudioSource already created or error:', e);
                }
            }
            this.attachedAudioElement = audioElement;

            if (!this.sourceNode) return;

            // 1. Filter 1: 250Hz Resonance Cut (Peaking)
            this.filter250Node = ctx.createBiquadFilter();
            this.filter250Node.type = 'peaking';
            this.filter250Node.frequency.value = 250;
            this.filter250Node.Q.value = 1.6;

            // 2. Filter 2: 3500Hz Presence & Brilliance Boost
            this.filter3500Node = ctx.createBiquadFilter();
            this.filter3500Node.type = 'peaking';
            this.filter3500Node.frequency.value = 3500;
            this.filter3500Node.Q.value = 1.1;

            // 3. Reverb Convolver Node (lightweight)
            this.convolverNode = ctx.createConvolver();
            this.convolverNode.buffer = this.createSanctuaryImpulse(ctx);

            // 4. Gains
            this.dryGainNode = ctx.createGain();
            this.wetGainNode = ctx.createGain();
            this.masterGainNode = ctx.createGain();

            // 5. Anti-Clipping Dynamics Limiter
            // Ceils audio output so loud reciter recordings never distort or clip on mobile speakers
            this.limiterNode = ctx.createDynamicsCompressor();
            this.limiterNode.threshold.value = -1.5; // dBFS
            this.limiterNode.knee.value = 3.0;
            this.limiterNode.ratio.value = 12.0;
            this.limiterNode.attack.value = 0.003;
            this.limiterNode.release.value = 0.06;

            // Connect DSP Graph:
            // source -> filter250 -> filter3500 -> dryGain -> masterGain -> limiter -> destination
            //                                   \-> convolver -> wetGain -> masterGain
            this.sourceNode.disconnect();
            this.sourceNode.connect(this.filter250Node);
            this.filter250Node.connect(this.filter3500Node);

            // Dry path
            this.filter3500Node.connect(this.dryGainNode);
            this.dryGainNode.connect(this.masterGainNode);

            // Wet (Reverb) path
            this.filter3500Node.connect(this.convolverNode);
            this.convolverNode.connect(this.wetGainNode);
            this.wetGainNode.connect(this.masterGainNode);

            // Master through anti-clipping limiter out to hardware speakers
            this.masterGainNode.connect(this.limiterNode);
            this.limiterNode.connect(ctx.destination);

            this.applyParameters();
        } catch (err) {
            console.error('[AudioDsp] Failed to initialize audio graph:', err);
        }
    }

    /**
     * Resumes AudioContext if suspended by browser autoplay policy
     */
    public ensureContextRunning() {
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(e => console.warn('[AudioDsp] Error resuming context:', e));
        }
    }

    /**
     * Updates the DSP nodes with current configuration
     */
    private applyParameters() {
        if (!this.audioCtx) return;
        const now = this.audioCtx.currentTime;

        const isEnabled = this.config.enabled;

        // 250Hz Resonance Cut: 0dB if disabled, or configured cut (e.g. -3.5dB)
        if (this.filter250Node) {
            const target250 = isEnabled ? this.config.cut250Gain : 0;
            this.filter250Node.gain.cancelScheduledValues(now);
            this.filter250Node.gain.setTargetAtTime(target250, now, 0.04);
        }

        // 3500Hz Presence Boost: 0dB if disabled, or configured boost (e.g. +2.0dB)
        if (this.filter3500Node) {
            const target3500 = isEnabled ? this.config.boost3500Gain : 0;
            this.filter3500Node.gain.cancelScheduledValues(now);
            this.filter3500Node.gain.setTargetAtTime(target3500, now, 0.04);
        }

        // Dry & Wet Gains
        if (this.dryGainNode && this.wetGainNode) {
            const targetDry = 1.0;
            const targetWet = isEnabled ? this.config.reverbLevel : 0.0;

            this.dryGainNode.gain.cancelScheduledValues(now);
            this.dryGainNode.gain.setTargetAtTime(targetDry, now, 0.04);

            this.wetGainNode.gain.cancelScheduledValues(now);
            this.wetGainNode.gain.setTargetAtTime(targetWet, now, 0.04);
        }

        if (this.masterGainNode) {
            this.masterGainNode.gain.cancelScheduledValues(now);
            this.masterGainNode.gain.setTargetAtTime(1.0, now, 0.04);
        }
    }

    public toggleEnabled(): boolean {
        this.ensureContextRunning();
        const next = !this.config.enabled;
        this.saveConfig({ enabled: next });
        return next;
    }

    public setPreset(preset: 'recommended' | 'haram' | 'studio' | 'custom') {
        this.ensureContextRunning();
        switch (preset) {
            case 'recommended':
                this.saveConfig({
                    enabled: true,
                    cut250Gain: -3.5,
                    boost3500Gain: 2.0,
                    reverbLevel: 0.12,
                    presetName: 'recommended'
                });
                break;
            case 'haram':
                this.saveConfig({
                    enabled: true,
                    cut250Gain: -3.0,
                    boost3500Gain: 2.8,
                    reverbLevel: 0.22,
                    presetName: 'haram'
                });
                break;
            case 'studio':
                this.saveConfig({
                    enabled: true,
                    cut250Gain: -4.5,
                    boost3500Gain: 2.2,
                    reverbLevel: 0.0,
                    presetName: 'studio'
                });
                break;
            default:
                break;
        }
    }
}

export const audioDspService = new AudioDspManager();
