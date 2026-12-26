import {
  getMusicTrack,
  type MusicTrackEntry,
  type MusicTrackId,
} from "./music-catalog";
import {
  clampMusicVolume,
  DEFAULT_MUSIC_VOLUME,
} from "./music-preferences";

export interface EffectiveMusicGainInput {
  desiredTrackId: MusicTrackId | null;
  localVolume: number;
  localMuted: boolean;
  globalMutedByGm: boolean;
  tabHidden: boolean;
  mediaPaused: boolean;
  sessionPaused: boolean;
  duckFactor: number;
}

/**
 * Calcula o ganho efetivo da trilha musical respeitando estritamente a hierarquia:
 * 1) Sem trilha desejada (fora de combate) -> 0
 * 2) Mute global do Mestre -> 0 (sempre prevalece sobre volume/mute local)
 * 3) Mute local ou volume 0% -> 0
 * 4) Aba oculta, vídeo/locução ativo ou sessão pausada -> 0 (pausa suave)
 * 5) Caso contrário -> localVolume * duckFactor
 */
export function computeEffectiveMusicGain(
  input: EffectiveMusicGainInput,
): number {
  if (!input.desiredTrackId) return 0;
  if (input.globalMutedByGm) return 0;
  if (input.localMuted) return 0;
  const vol = clampMusicVolume(input.localVolume);
  if (vol <= 0) return 0;
  if (input.tabHidden || input.mediaPaused || input.sessionPaused) return 0;
  const duck = Math.max(0, Math.min(1, Number.isFinite(input.duckFactor) ? input.duckFactor : 1));
  return Math.max(0, Math.min(1, vol * duck));
}

export interface MusicEngineState {
  desiredTrackId: MusicTrackId | null;
  activeTrackId: MusicTrackId | null;
  loadingTrackId: MusicTrackId | null;
  playing: boolean;
  unlocked: boolean;
  autoplayBlocked: boolean;
  localVolume: number;
  localMuted: boolean;
  globalMutedByGm: boolean;
  effectiveMuted: boolean;
  tabHidden: boolean;
  mediaPaused: boolean;
  sessionPaused: boolean;
  duckFactor: number;
  failures: number;
  cachedBytes: number;
  loadedTrackIds: MusicTrackId[];
}

export interface DynamicMusicEngineOptions {
  crossfadeSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  quickFadeSec?: number;
  debounceMs?: number;
  maxCacheBytes?: number;
}

interface PlayingVoice {
  trackId: MusicTrackId;
  source: AudioBufferSourceNode;
  fadeGain: GainNode;
  stopTimer: ReturnType<typeof setTimeout> | null;
  stopped: boolean;
  startedAt: number;
  offset: number;
  loopStart: number;
  loopEnd: number;
}

const DEFAULT_CROSSFADE_SEC = 1.5;
const DEFAULT_FADE_IN_SEC = 1.2;
const DEFAULT_FADE_OUT_SEC = 1.0;
const DEFAULT_QUICK_FADE_SEC = 0.25;
const DEFAULT_DEBOUNCE_MS = 220;
const DEFAULT_MAX_CACHE_BYTES = 30 * 1024 * 1024;

function bufferByteSize(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * 4;
}

function safeRamp(node: GainNode, target: number, seconds: number): void {
  const clamped = Math.max(0, Math.min(1, target));
  const now = node.context.currentTime;
  const duration = Math.max(0.01, seconds);
  try {
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(clamped, now + duration);
  } catch {
    node.gain.value = clamped;
  }
}

export class DynamicMusicEngine {
  private readonly crossfadeSec: number;
  private readonly fadeInSec: number;
  private readonly fadeOutSec: number;
  private readonly quickFadeSec: number;
  private readonly debounceMs: number;
  private readonly maxCacheBytes: number;

  private ctx: AudioContext | undefined;
  private masterGain: GainNode | undefined;
  private duckGain: GainNode | undefined;

  private activeVoice: PlayingVoice | null = null;
  private resumePosition: { trackId: MusicTrackId; offset: number } | null = null;
  private readonly fadingVoices = new Set<PlayingVoice>();

  private readonly cache = new Map<string, { buffer: AudioBuffer; trackId: MusicTrackId }>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failedUrls = new Set<string>();
  private cachedBytes = 0;

  private abortController = new AbortController();
  private requestGen = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private transientDuckTimer: ReturnType<typeof setTimeout> | null = null;
  private transientDuckFactor = 1;
  private readonly holdDucks = new Map<string, number>();

  private desiredTrackId: MusicTrackId | null = null;
  private loadingTrackId: MusicTrackId | null = null;
  private unlocked = false;
  private autoplayBlocked = false;
  private localVolume = DEFAULT_MUSIC_VOLUME;
  private localMuted = false;
  private globalMutedByGm = false;
  private tabHidden = false;
  private mediaPaused = false;
  private sessionPaused = false;
  private failures = 0;
  private disposed = false;

  private readonly listeners = new Set<() => void>();
  private cachedState: MusicEngineState | null = null;

  constructor(options?: DynamicMusicEngineOptions) {
    this.crossfadeSec = options?.crossfadeSec ?? DEFAULT_CROSSFADE_SEC;
    this.fadeInSec = options?.fadeInSec ?? DEFAULT_FADE_IN_SEC;
    this.fadeOutSec = options?.fadeOutSec ?? DEFAULT_FADE_OUT_SEC;
    this.quickFadeSec = options?.quickFadeSec ?? DEFAULT_QUICK_FADE_SEC;
    this.debounceMs = options?.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.maxCacheBytes = options?.maxCacheBytes ?? DEFAULT_MAX_CACHE_BYTES;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.cachedState = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  private currentDuckFactor(): number {
    let factor = this.transientDuckFactor;
    for (const hold of this.holdDucks.values()) {
      if (hold < factor) factor = hold;
    }
    return Math.max(0.05, Math.min(1, factor));
  }

  private isEffectivelySilent(): boolean {
    return (
      computeEffectiveMusicGain({
        desiredTrackId: this.desiredTrackId,
        localVolume: this.localVolume,
        localMuted: this.localMuted,
        globalMutedByGm: this.globalMutedByGm,
        tabHidden: this.tabHidden,
        mediaPaused: this.mediaPaused,
        sessionPaused: this.sessionPaused,
        duckFactor: 1,
      }) <= 0
    );
  }

  getState(): MusicEngineState {
    if (this.cachedState) return this.cachedState;
    const duckFactor = this.currentDuckFactor();
    const effectiveMuted =
      this.globalMutedByGm || this.localMuted || this.localVolume <= 0;
    const loadedSet = new Set<MusicTrackId>();
    for (const item of this.cache.values()) {
      loadedSet.add(item.trackId);
    }
    this.cachedState = Object.freeze({
      desiredTrackId: this.desiredTrackId,
      activeTrackId: this.activeVoice && !this.activeVoice.stopped ? this.activeVoice.trackId : null,
      loadingTrackId: this.loadingTrackId,
      playing: Boolean(
        this.activeVoice &&
          !this.activeVoice.stopped &&
          !this.isEffectivelySilent() &&
          this.ctx?.state === "running",
      ),
      unlocked: this.unlocked,
      autoplayBlocked: this.autoplayBlocked,
      localVolume: this.localVolume,
      localMuted: this.localMuted,
      globalMutedByGm: this.globalMutedByGm,
      effectiveMuted,
      tabHidden: this.tabHidden,
      mediaPaused: this.mediaPaused,
      sessionPaused: this.sessionPaused,
      duckFactor,
      failures: this.failures,
      cachedBytes: this.cachedBytes,
      loadedTrackIds: Array.from(loadedSet),
    });
    return this.cachedState;
  }

  /**
   * Deve ser chamado exclusivamente a partir de um gesto explícito do usuário
   * (pointerdown, click, keydown, touchstart). Nunca força autoplay ao abrir a página.
   */
  unlock(): boolean {
    if (this.disposed || typeof window === "undefined") return false;
    try {
      if (!this.ctx) {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) {
          this.autoplayBlocked = true;
          this.emit();
          return false;
        }
        this.ctx = new AudioCtor();
        const createdContext = this.ctx;
        createdContext.onstatechange = () => {
          if (this.disposed || this.ctx !== createdContext) return;
          const running = createdContext.state === "running";
          this.unlocked = running;
          this.autoplayBlocked = !running;
          this.emit();
          if (running) this.reconcilePlayback(false);
        };
        this.duckGain = this.ctx.createGain();
        this.masterGain = this.ctx.createGain();
        this.duckGain.gain.value = this.currentDuckFactor();
        this.masterGain.gain.value = this.isEffectivelySilent()
          ? 0
          : this.localVolume;
        this.duckGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }

      if (this.ctx.state !== "running" && this.ctx.state !== "closed") {
        const resumePromise = this.ctx.resume();
        if (resumePromise && typeof resumePromise.then === "function") {
          void resumePromise
            .then(() => {
              if (this.disposed) return;
              const running = this.ctx?.state === "running";
              this.unlocked = running;
              this.autoplayBlocked = !running;
              this.emit();
              if (running) {
                this.reconcilePlayback(true);
              }
            })
            .catch(() => {
              if (this.disposed) return;
              this.unlocked = false;
              this.autoplayBlocked = true;
              this.emit();
            });
        }
        return false;
      }

      if (this.ctx.state === "running") {
        const changed = !this.unlocked || this.autoplayBlocked;
        this.unlocked = true;
        this.autoplayBlocked = false;
        if (changed) this.emit();
        this.reconcilePlayback(true);
        return true;
      }

      this.autoplayBlocked = true;
      this.emit();
      return false;
    } catch {
      this.failures++;
      this.autoplayBlocked = true;
      this.emit();
      return false;
    }
  }

  clearFailedCache(): void {
    this.failedUrls.clear();
    if (this.unlocked && !this.isEffectivelySilent() && this.desiredTrackId) {
      this.reconcilePlayback(true);
    }
  }

  setLocalPreferences(volume: number, muted: boolean): void {
    const nextVolume = clampMusicVolume(volume);
    const nextMuted = Boolean(muted);
    if (nextVolume === this.localVolume && nextMuted === this.localMuted) {
      return;
    }
    this.localVolume = nextVolume;
    this.localMuted = nextMuted;
    this.syncGainAndLifecycle(this.quickFadeSec);
    this.emit();
  }

  setGlobalMutedByGm(muted: boolean): void {
    const next = Boolean(muted);
    if (next === this.globalMutedByGm) return;
    this.globalMutedByGm = next;
    // Mute global prevalece imediatamente; reativar respeita localMuted e localVolume intactos.
    this.syncGainAndLifecycle(this.quickFadeSec);
    this.emit();
  }

  setTabHidden(hidden: boolean): void {
    const next = Boolean(hidden);
    if (next === this.tabHidden) return;
    this.tabHidden = next;
    this.syncGainAndLifecycle(this.quickFadeSec);
    this.emit();
  }

  setMediaPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (next === this.mediaPaused) return;
    this.mediaPaused = next;
    this.syncGainAndLifecycle(this.quickFadeSec);
    this.emit();
  }

  setSessionPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (next === this.sessionPaused) return;
    this.sessionPaused = next;
    this.syncGainAndLifecycle(this.quickFadeSec);
    this.emit();
  }

  setDesiredTrack(trackId: MusicTrackId | null): void {
    if (this.disposed) return;
    if (trackId === this.desiredTrackId) return;
    this.desiredTrackId = trackId;
    // Invalida o pedido anterior logo na troca, inclusive A→B→A antes do decode/debounce.
    this.requestGen++;
    this.loadingTrackId = null;
    if (this.resumePosition?.trackId !== trackId) this.resumePosition = null;
    this.emit();

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    // Silenciar imediatamente ao sair de combate; debounce leve para trocas rápidas de mapa/preset
    if (trackId === null || this.debounceMs <= 0) {
      this.reconcilePlayback(false);
      return;
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.reconcilePlayback(false);
    }, this.debounceMs);
  }

  /**
   * Atenuação suave temporária (ex.: narração curta, impacto crítico ou estímulo sonoro)
   * sem alterar volume local, regras ou timing do combate.
   */
  duck(factor = 0.38, durationMs = 2000): void {
    if (this.disposed) return;
    const clampedFactor = Math.max(0.12, Math.min(1, factor));
    const clampedDuration = Math.max(200, Math.min(10_000, durationMs));

    if (this.transientDuckTimer) {
      clearTimeout(this.transientDuckTimer);
      this.transientDuckTimer = null;
    }

    this.transientDuckFactor = Math.min(this.transientDuckFactor, clampedFactor);
    if (this.duckGain) {
      safeRamp(this.duckGain, this.currentDuckFactor(), 0.2);
    }
    this.emit();

    this.transientDuckTimer = setTimeout(() => {
      this.transientDuckTimer = null;
      this.transientDuckFactor = 1;
      if (this.duckGain) {
        safeRamp(this.duckGain, this.currentDuckFactor(), 0.75);
      }
      this.emit();
    }, clampedDuration);
  }

  /**
   * Atenuação mantida por chave enquanto diálogo/narração estiver ativo.
   * Passe `null` para liberar a chave.
   */
  setHoldDuck(key: string, factor: number | null): void {
    if (this.disposed) return;
    const prev = this.currentDuckFactor();
    if (factor === null) {
      this.holdDucks.delete(key);
    } else {
      this.holdDucks.set(key, Math.max(0.1, Math.min(1, factor)));
    }
    const next = this.currentDuckFactor();
    if (next !== prev) {
      if (this.duckGain) {
        safeRamp(this.duckGain, next, next < prev ? 0.22 : 0.75);
      }
      this.emit();
    }
  }

  private preservePlaybackPosition(voice: PlayingVoice): void {
    if (this.desiredTrackId !== voice.trackId || !this.ctx) return;
    const span = voice.loopEnd - voice.loopStart;
    if (span <= 0) return;
    const elapsed = Math.max(0, this.ctx.currentTime - voice.startedAt);
    this.resumePosition = {
      trackId: voice.trackId,
      offset: voice.loopStart + (voice.offset - voice.loopStart + elapsed) % span,
    };
  }

  private stopObsoleteFades(): void {
    for (const voice of Array.from(this.fadingVoices)) {
      this.hardStopVoice(voice);
    }
  }

  private syncGainAndLifecycle(rampSec: number): void {
    if (this.disposed) return;
    const silent = this.isEffectivelySilent();

    if (silent) {
      // Cancela carregamentos em andamento e desce volume suavemente até pausar/parar
      this.requestGen++;
      this.loadingTrackId = null;
      if (this.masterGain) {
        safeRamp(this.masterGain, 0, rampSec);
      }
      this.stopObsoleteFades();
      if (this.activeVoice) {
        this.preservePlaybackPosition(this.activeVoice);
        this.fadeOutAndStopVoice(this.activeVoice, rampSec);
        this.activeVoice = null;
      }
      return;
    }

    if (this.masterGain) {
      safeRamp(this.masterGain, this.localVolume, rampSec);
    }
    if (this.duckGain) {
      safeRamp(this.duckGain, this.currentDuckFactor(), 0.2);
    }

    if (this.unlocked) {
      this.reconcilePlayback(false);
    }
  }

  private reconcilePlayback(immediate: boolean): void {
    if (this.disposed) return;
    const target = this.desiredTrackId;

    if (!target || this.isEffectivelySilent()) {
      this.requestGen++;
      this.loadingTrackId = null;
      this.stopObsoleteFades();
      if (this.activeVoice) {
        this.preservePlaybackPosition(this.activeVoice);
        this.fadeOutAndStopVoice(
          this.activeVoice,
          immediate ? this.quickFadeSec : this.fadeOutSec,
        );
        this.activeVoice = null;
      }
      this.emit();
      return;
    }

    // Nunca inicia ou baixa áudio sem gesto de desbloqueio do usuário
    if (!this.unlocked || !this.ctx || !this.duckGain || !this.masterGain) {
      return;
    }

    if (this.ctx.state !== "running") {
      this.autoplayBlocked = true;
      this.emit();
      return;
    }

    // Mesma trilha já tocando -> jamais reiniciar nem baixar novamente!
    if (this.activeVoice && !this.activeVoice.stopped && this.activeVoice.trackId === target) {
      safeRamp(this.masterGain, this.localVolume, this.quickFadeSec);
      return;
    }

    // Mesma trilha já sendo carregada -> aguardar
    if (this.loadingTrackId === target) {
      return;
    }

    const gen = ++this.requestGen;
    this.loadingTrackId = target;
    this.emit();

    void this.loadAndStartTrack(target, gen);
  }

  private async loadAudioUrl(
    context: AudioContext,
    trackId: MusicTrackId,
    url: string,
    signal: AbortSignal,
  ): Promise<AudioBuffer | null> {
    const cached = this.cache.get(url);
    if (cached) {
      // LRU refresh
      this.cache.delete(url);
      this.cache.set(url, cached);
      return cached.buffer;
    }
    if (this.failedUrls.has(url) || signal.aborted) {
      return null;
    }
    const inFlight = this.pendingLoads.get(url);
    if (inFlight) return inFlight;

    const task = fetch(url, { signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const arrayBuffer = await response.arrayBuffer();
        if (signal.aborted || this.disposed) return null;
        const decoded = await context.decodeAudioData(arrayBuffer);
        if (signal.aborted || this.disposed) return null;

        const size = bufferByteSize(decoded);
        while (this.cachedBytes + size > this.maxCacheBytes && this.cache.size > 0) {
          const oldest = this.cache.entries().next().value;
          if (!oldest) break;
          const [oldKey, oldVal] = oldest;
          this.cache.delete(oldKey);
          this.cachedBytes -= bufferByteSize(oldVal.buffer);
        }
        if (size <= this.maxCacheBytes) {
          this.cache.set(url, { buffer: decoded, trackId });
          this.cachedBytes += size;
        }
        return decoded;
      })
      .catch(() => {
        if (!signal.aborted && !this.disposed) {
          this.failedUrls.add(url);
          this.failures++;
        }
        return null;
      })
      .finally(() => {
        this.pendingLoads.delete(url);
      });

    this.pendingLoads.set(url, task);
    return task;
  }

  private async loadTrackBuffer(
    context: AudioContext,
    entry: MusicTrackEntry,
    signal: AbortSignal,
  ): Promise<AudioBuffer | null> {
    let buffer = await this.loadAudioUrl(context, entry.id, entry.ogg, signal);
    if (!buffer && !signal.aborted && !this.disposed) {
      buffer = await this.loadAudioUrl(context, entry.id, entry.mp3, signal);
    }
    return buffer;
  }

  private async loadAndStartTrack(
    trackId: MusicTrackId,
    gen: number,
  ): Promise<void> {
    const context = this.ctx;
    if (!context) return;

    const entry = getMusicTrack(trackId);
    const buffer = await this.loadTrackBuffer(
      context,
      entry,
      this.abortController.signal,
    );

    if (
      this.disposed ||
      gen !== this.requestGen ||
      this.desiredTrackId !== trackId ||
      this.isEffectivelySilent()
    ) {
      if (gen === this.requestGen && this.loadingTrackId === trackId) {
        this.loadingTrackId = null;
        this.emit();
      }
      return;
    }

    this.loadingTrackId = null;

    if (!buffer || !this.ctx || !this.duckGain || !this.masterGain || this.ctx.state !== "running") {
      // Se a nova trilha falhou, não deixa a anterior enganosa tocando indefinidamente.
      if (!buffer) {
        this.stopObsoleteFades();
        if (this.activeVoice) {
          this.fadeOutAndStopVoice(this.activeVoice, this.quickFadeSec);
          this.activeVoice = null;
        }
      }
      this.emit();
      return;
    }

    // Garante instância única: se já houver voz ativa de outra trilha, faz crossfade suave
    const previous = this.activeVoice;
    const isCrossfade = Boolean(previous && !previous.stopped);
    const fadeDuration = isCrossfade ? this.crossfadeSec : this.fadeInSec;

    // No máximo duas vozes: a atual e sua antecessora durante o crossfade.
    // Uma terceira mudança encerra a cauda obsoleta antes de criar a próxima.
    this.stopObsoleteFades();
    let source: AudioBufferSourceNode | undefined;
    let fadeGain: GainNode | undefined;
    try {
      source = this.ctx.createBufferSource();
      fadeGain = this.ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = entry.loopStart;
      source.loopEnd = Math.min(buffer.duration, entry.loopEnd);

      fadeGain.gain.value = 0;
      source.connect(fadeGain);
      fadeGain.connect(this.duckGain);

      const resume = this.resumePosition?.trackId === trackId ? this.resumePosition.offset : source.loopStart;
      const offset = Math.max(source.loopStart, Math.min(source.loopEnd - 0.001, resume));
      this.resumePosition = null;
      const voice: PlayingVoice = {
        trackId,
        source,
        fadeGain,
        stopTimer: null,
        stopped: false,
        startedAt: this.ctx.currentTime,
        offset,
        loopStart: source.loopStart,
        loopEnd: source.loopEnd,
      };

      source.onended = () => {
        voice.stopped = true;
        this.fadingVoices.delete(voice);
        if (this.activeVoice === voice) {
          this.activeVoice = null;
          this.emit();
        }
        try {
          voice.source.disconnect();
          voice.fadeGain.disconnect();
        } catch {
          // ignore disconnect errors on closed context
        }
      };

      source.start(0, offset);
      if (previous && !previous.stopped) {
        this.fadeOutAndStopVoice(previous, fadeDuration);
      }

      this.activeVoice = voice;
      safeRamp(this.masterGain, this.localVolume, this.quickFadeSec);
      safeRamp(this.duckGain, this.currentDuckFactor(), this.quickFadeSec);
      safeRamp(fadeGain, entry.gain, fadeDuration);
      this.emit();
    } catch {
      try { source?.stop(); } catch { /* source may not have started */ }
      try { source?.disconnect(); fadeGain?.disconnect(); } catch { /* ignore closed context */ }
      if (this.activeVoice) {
        this.fadeOutAndStopVoice(this.activeVoice, this.quickFadeSec);
        this.activeVoice = null;
      }
      this.failures++;
      this.emit();
    }
  }

  private fadeOutAndStopVoice(voice: PlayingVoice, seconds: number): void {
    if (voice.stopped) return;
    this.fadingVoices.add(voice);
    safeRamp(voice.fadeGain, 0, seconds);

    if (voice.stopTimer) {
      clearTimeout(voice.stopTimer);
    }

    const stopDelayMs = Math.max(20, Math.round((seconds + 0.06) * 1000));
    voice.stopTimer = setTimeout(() => {
      voice.stopTimer = null;
      this.hardStopVoice(voice);
    }, stopDelayMs);
  }

  private hardStopVoice(voice: PlayingVoice): void {
    if (voice.stopTimer) {
      clearTimeout(voice.stopTimer);
      voice.stopTimer = null;
    }
    this.fadingVoices.delete(voice);
    if (voice.stopped) return;
    voice.stopped = true;
    try {
      voice.source.stop();
    } catch {
      // already stopped
    }
    try {
      voice.source.disconnect();
      voice.fadeGain.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.requestGen++;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.transientDuckTimer) {
      clearTimeout(this.transientDuckTimer);
      this.transientDuckTimer = null;
    }
    this.abortController.abort();
    this.pendingLoads.clear();

    if (this.activeVoice) {
      this.hardStopVoice(this.activeVoice);
      this.activeVoice = null;
    }
    for (const voice of Array.from(this.fadingVoices)) {
      this.hardStopVoice(voice);
    }
    this.fadingVoices.clear();

    try {
      this.duckGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // ignore
    }
    if (this.ctx) this.ctx.onstatechange = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = undefined;
    this.duckGain = undefined;
    this.masterGain = undefined;

    this.cache.clear();
    this.failedUrls.clear();
    this.holdDucks.clear();
    this.cachedBytes = 0;
    this.desiredTrackId = null;
    this.loadingTrackId = null;
    this.unlocked = false;
    this.listeners.clear();
    this.cachedState = null;
  }
}

let singletonEngine: DynamicMusicEngine | null = null;

export function getDynamicMusicEngine(): DynamicMusicEngine {
  if (!singletonEngine) {
    singletonEngine = new DynamicMusicEngine();
  }
  return singletonEngine;
}

export function resetDynamicMusicEngineForTests(): void {
  if (singletonEngine) {
    singletonEngine.dispose();
    singletonEngine = null;
  }
}
