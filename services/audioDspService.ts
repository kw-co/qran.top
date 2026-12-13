// Audio DSP Service: Vocal Mastering for Quran Reciters
// Features: 250Hz Resonance Notch Cut, 3500Hz Presence/Brilliance Boost, and Warm Sanctuary Reverb
// Engineered for glitch-free mobile & background/screen-off playback using 'playback' latencyHint
// and zero-overhead native bypass when disabled.

export interface AudioDspConfig {
    enabled: boolean;
    cut250Gain: number;       // In dB (e.g. -3.5 dB to cut boxiness/resonance)
    boost3500Gain: number;    // In dB (e.g. +2.0 dB for gentle clarity without sibilance/hiss)
    reverbLevel: number;      // 0.0 to 0.4 (e.g. 0.12 for subtle natural ambience)
    presetName: 'recommended' | 'haram' | 'studio' | 'custom';
}

export const DEFAULT_DSP_CONFIG: AudioDspConfig = {
    enabled: false,           // Disabled by default: native hardware playback for 100% pure audio
    cut250Gain: -3.5,         // خفض رنين طفيف ومريح
    boost3500Gain: 2.0,       // وضوح هادئ بدون تشويه أو حدة
    reverbLevel: 0.12,        // صدى دافئ وخفيف (12%)
    presetName: 'recommended'
};

const STORAGE_KEY = 'qran_audio_dsp_settings_v2';
const LEGACY_STORAGE_KEY = 'qran_audio_dsp_settings_v1';

class AudioDspManager {
    private audioCtx: AudioContext | null = null;
    private sourceNode: MediaElementAudioSourceNode | null = null;
    private attachedAudioElement: HTMLAudioElement | null = null;

    // DSP Nodes
    private preGainNode: GainNode | null = null;
    private filter250Node: BiquadFilterNode | null = null;
    private filter3500Node: BiquadFilterNode | null = null;
    private convolverNode: ConvolverNode | null = null;
    private reverbLowpassNode: BiquadFilterNode | null = null;
    private wetGainNode: GainNode | null = null;
    private dryGainNode: GainNode | null = null;
    private masterGainNode: GainNode | null = null;

    private config: AudioDspConfig;
    private isConvolverConnected = false;
    private isDirectBypass = false;
    private isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
    private listeners: Set<(config: AudioDspConfig) => void> = new Set();

    constructor() {
        this.config = this.loadConfig();

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                this.isDocumentHidden = document.hidden;
                if (!this.isDocumentHidden && this.audioCtx && this.config.enabled && this.attachedAudioElement && !this.attachedAudioElement.paused) {
                    if (this.audioCtx.state !== 'running') {
                        this.audioCtx.resume().catch(() => {});
                    }
                }
                this.applyParameters();
            });
        }
    }

    private createAudioContext(): AudioContext | null {
        const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtxClass) {
            console.warn('[AudioDsp] Web Audio API is not supported in this browser.');
            return null;
        }

        // CRITICAL for Android background / screen-off playback:
        // 'playback' selects large OS audio buffers (~150-250ms) instead of tiny 'interactive' ~5ms buffers
        // that cause severe buffer-underrun distortion when the screen locks.
        try {
            return new AudioCtxClass({ latencyHint: 'playback' });
        } catch {
            return new AudioCtxClass();
        }
    }

    private loadConfig(): AudioDspConfig {
        try {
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
     * Synthesizes a silky, lightweight warm acoustic impulse response without high-frequency hiss.
     * Kept compact (0.42s) so mobile CPUs handle convolution smoothly without buffer underruns.
     */
    private createSanctuaryImpulse(ctx: AudioContext, duration = 0.42, decay = 3.5): AudioBuffer {
        const sampleRate = ctx.sampleRate;
        const length = Math.max(1, Math.floor(sampleRate * duration));
        const impulse = ctx.createBuffer(2, length, sampleRate);
        const left = impulse.getChannelData(0);
        const right = impulse.getChannelData(1);

        const earlyReflections = [
            { time: 0.011, gain: 0.24, widthSec: 0.002 },
            { time: 0.021, gain: 0.18, widthSec: 0.0025 },
            { time: 0.032, gain: 0.14, widthSec: 0.003 },
        ];

        let lp1L = 0, lp2L = 0, lp3L = 0;
        let lp1R = 0, lp2R = 0, lp3R = 0;
        let maxPeak = 0.001;

        for (let i = 0; i < length; i++) {
            const progress = i / length;
            const fadeIn = Math.min(1, i / (sampleRate * 0.008));
            const envelope = fadeIn * Math.pow(1 - progress, decay);

            const rawL = Math.random() - Math.random();
            const rawR = Math.random() - Math.random();

            const alpha = Math.max(0.035, 0.22 - progress * 0.17);
            lp1L = lp1L + alpha * (rawL - lp1L);
            lp2L = lp2L + alpha * (lp1L - lp2L);
            lp3L = lp3L + alpha * (lp2L - lp3L);

            lp1R = lp1R + alpha * (rawR - lp1R);
            lp2R = lp2R + alpha * (lp1R - lp2R);
            lp3R = lp3R + alpha * (lp2R - lp3R);

            let sampleL = lp3L * envelope;
            let sampleR = lp3R * envelope;

            const t = i / sampleRate;
            for (const er of earlyReflections) {
                const dist = Math.abs(t - er.time);
                if (dist < er.widthSec) {
                    const hann = 0.5 * (1 + Math.cos((Math.PI * dist) / er.widthSec));
                    sampleL += er.gain * hann * 0.24;
                    sampleR += er.gain * hann * 0.22;
                }
            }

            left[i] = sampleL;
            right[i] = sampleR;

            if (Math.abs(sampleL) > maxPeak) maxPeak = Math.abs(sampleL);
            if (Math.abs(sampleR) > maxPeak) maxPeak = Math.abs(sampleR);
        }

        const normFactor = 0.22 / maxPeak;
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
        if (this.attachedAudioElement === audioElement && this.audioCtx && this.sourceNode) {
            this.applyParameters();
            return;
        }

        try {
            if (!this.audioCtx) {
                this.audioCtx = this.createAudioContext();
                if (!this.audioCtx) return;

                this.audioCtx.onstatechange = () => {
                    if (
                        this.audioCtx &&
                        this.config.enabled &&
                        this.attachedAudioElement &&
                        !this.attachedAudioElement.paused &&
                        this.audioCtx.state !== 'running'
                    ) {
                        this.audioCtx.resume().catch(() => {});
                    }
                };
            }

            const ctx = this.audioCtx;

            if (this.attachedAudioElement !== audioElement) {
                try {
                    if (this.sourceNode) {
                        this.sourceNode.disconnect();
                    }
                    this.sourceNode = ctx.createMediaElementSource(audioElement);
                } catch (e: any) {
                    console.warn('[AudioDsp] MediaElementAudioSource error:', e);
                }
                this.attachedAudioElement = audioElement;
            }

            if (!this.sourceNode) return;

            // Create nodes once per AudioContext
            if (!this.preGainNode) {
                this.preGainNode = ctx.createGain();
                this.preGainNode.gain.value = 0.82;

                this.filter250Node = ctx.createBiquadFilter();
                this.filter250Node.type = 'peaking';
                this.filter250Node.frequency.value = 250;
                this.filter250Node.Q.value = 1.4;

                this.filter3500Node = ctx.createBiquadFilter();
                this.filter3500Node.type = 'peaking';
                this.filter3500Node.frequency.value = 3500;
                this.filter3500Node.Q.value = 0.85;

                this.convolverNode = ctx.createConvolver();
                this.convolverNode.buffer = this.createSanctuaryImpulse(ctx);

                this.reverbLowpassNode = ctx.createBiquadFilter();
                this.reverbLowpassNode.type = 'lowpass';
                this.reverbLowpassNode.frequency.value = 2400;
                this.reverbLowpassNode.Q.value = 0.5;

                this.dryGainNode = ctx.createGain();
                this.wetGainNode = ctx.createGain();
                this.masterGainNode = ctx.createGain();

                // Connect DSP Processing Chain (no heavy lookahead compressor to keep mobile background audio silky)
                this.preGainNode.connect(this.filter250Node);
                this.filter250Node.connect(this.filter3500Node);

                this.filter3500Node.connect(this.dryGainNode);
                this.dryGainNode.connect(this.masterGainNode);

                this.convolverNode.connect(this.reverbLowpassNode);
                this.reverbLowpassNode.connect(this.wetGainNode);
                this.wetGainNode.connect(this.masterGainNode);

                this.masterGainNode.connect(ctx.destination);
                this.isConvolverConnected = false;
            }

            this.isDirectBypass = false;
            this.sourceNode.disconnect();
            this.sourceNode.connect(this.preGainNode);

            this.applyParameters();
        } catch (err) {
            console.error('[AudioDsp] Failed to initialize audio graph:', err);
        }
    }

    /**
     * Releases references and suspends AudioContext when switching back to pure native HTMLAudioElement
     */
    public detachAudioElement() {
        try {
            if (this.sourceNode) {
                this.sourceNode.disconnect();
                this.sourceNode = null;
            }
            this.attachedAudioElement = null;
            this.isDirectBypass = false;
            this.isConvolverConnected = false;
            if (this.audioCtx && this.audioCtx.state === 'running') {
                this.audioCtx.suspend().catch(() => {});
            }
        } catch (err) {
            console.warn('[AudioDsp] Notice detaching audio element:', err);
        }
    }

    public isElementAttached(audioElement: HTMLAudioElement | null): boolean {
        return Boolean(audioElement && this.attachedAudioElement === audioElement && this.sourceNode);
    }

    /**
     * Initializes/resumes AudioContext synchronously inside user gesture so activation never starts suspended/silent
     */
    public ensureContextRunning() {
        try {
            if (!this.audioCtx) {
                this.audioCtx = this.createAudioContext();
            }
            if (this.audioCtx && this.audioCtx.state !== 'running') {
                this.audioCtx.resume().catch(e => console.warn('[AudioDsp] Error resuming context:', e));
            }
        } catch (e) {
            console.warn('[AudioDsp] Error ensuring context running:', e);
        }
    }

    /**
     * Updates the DSP nodes with current configuration
     */
    private applyParameters() {
        if (!this.audioCtx) return;
        const now = this.audioCtx.currentTime;
        const isEnabled = this.config.enabled;

        // Wire direct destination bypass if disabled while still attached
        if (this.sourceNode && this.preGainNode) {
            if (!isEnabled && !this.isDirectBypass) {
                try {
                    this.sourceNode.disconnect();
                    this.sourceNode.connect(this.audioCtx.destination);
                    this.isDirectBypass = true;
                } catch {}
            } else if (isEnabled && this.isDirectBypass) {
                try {
                    this.sourceNode.disconnect();
                    this.sourceNode.connect(this.preGainNode);
                    this.isDirectBypass = false;
                } catch {}
            }
        }

        if (isEnabled && this.audioCtx.state !== 'running') {
            this.audioCtx.resume().catch(() => {});
        }

        // Bypass heavy ConvolverNode FFT while screen is turned off/backgrounded on mobile
        // so background CPU throttling never starves the audio thread or causes crackling.
        const shouldUseReverb = isEnabled && this.config.reverbLevel > 0.001 && !this.isDocumentHidden;

        if (this.filter3500Node && this.convolverNode) {
            if (shouldUseReverb && !this.isConvolverConnected) {
                try {
                    this.filter3500Node.connect(this.convolverNode);
                    this.isConvolverConnected = true;
                } catch {}
            } else if (!shouldUseReverb && this.isConvolverConnected) {
                try {
                    this.filter3500Node.disconnect(this.convolverNode);
                    this.isConvolverConnected = false;
                } catch {}
            }
        }

        if (this.preGainNode) {
            const targetPre = isEnabled ? 0.82 : 1.0;
            this.preGainNode.gain.cancelScheduledValues(now);
            this.preGainNode.gain.setTargetAtTime(targetPre, now, 0.04);
        }

        if (this.filter250Node) {
            const target250 = isEnabled ? this.config.cut250Gain : 0;
            this.filter250Node.gain.cancelScheduledValues(now);
            this.filter250Node.gain.setTargetAtTime(target250, now, 0.04);
        }

        if (this.filter3500Node) {
            const target3500 = isEnabled ? this.config.boost3500Gain : 0;
            this.filter3500Node.gain.cancelScheduledValues(now);
            this.filter3500Node.gain.setTargetAtTime(target3500, now, 0.04);
        }

        if (this.dryGainNode && this.wetGainNode) {
            const targetDry = 1.0;
            const targetWet = shouldUseReverb ? this.config.reverbLevel : 0.0;

            this.dryGainNode.gain.cancelScheduledValues(now);
            this.dryGainNode.gain.setTargetAtTime(targetDry, now, 0.04);

            this.wetGainNode.gain.cancelScheduledValues(now);
            this.wetGainNode.gain.setTargetAtTime(targetWet, now, 0.04);
        }

        if (this.masterGainNode) {
            const targetMaster = shouldUseReverb ? 0.94 : 1.0;
            this.masterGainNode.gain.cancelScheduledValues(now);
            this.masterGainNode.gain.setTargetAtTime(targetMaster, now, 0.04);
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
                    boost3500Gain: 2.5,
                    reverbLevel: 0.22,
                    presetName: 'haram'
                });
                break;
            case 'studio':
                this.saveConfig({
                    enabled: true,
                    cut250Gain: -4.5,
                    boost3500Gain: 2.0,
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
