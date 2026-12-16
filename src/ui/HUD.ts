import {
  AlienEffectType,
  CameraAngle,
  getBiomeForLevel,
  getBiomeLabel,
  getCameraAngleLabel,
  VehicleDefinition,
} from '../game/types';

export interface HUDCallbacks {
  onPause: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onSpaceAction: () => void;
  onFireChange: (active: boolean) => void;
  onBoostChange: (active: boolean) => void;
}

const SOUND_ON_ICON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
  <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
  <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
</svg>`;

const SOUND_OFF_ICON = `
<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
  <line x1="23" y1="9" x2="17" y2="15"/>
  <line x1="17" y1="9" x2="23" y2="15"/>
</svg>`;

export class HUD {
  private readonly root: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly bonusEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly timerBarEl: HTMLElement;
  private readonly flightPillEl: HTMLElement;
  private readonly alienPillEl: HTMLElement;
  private readonly camPillEl: HTMLElement;
  private readonly unlockBannerEl: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly jumpBtn: HTMLButtonElement;
  private readonly boostBtn: HTMLButtonElement;
  private readonly fireBtn: HTMLButtonElement;
  private readonly rightActionsEl: HTMLElement;

  private bonusTimer: number | null = null;
  private bannerTimer: number | null = null;
  private camTimer: number | null = null;
  private lastTimerDisplay = '';
  private lastSpeedKmh = -1;
  private flightShown = false;
  private lastAirborne = false;
  private lastAlienText = '';

  constructor(callbacks: HUDCallbacks) {
    this.root = document.getElementById('hud')!;
    this.scoreEl = document.getElementById('hud-score')!;
    this.bestEl = document.getElementById('hud-best')!;
    this.speedEl = document.getElementById('hud-speed')!;
    this.bonusEl = document.getElementById('hud-bonus')!;
    this.levelEl = document.getElementById('hud-level')!;
    this.timerEl = document.getElementById('hud-timer')!;
    this.timerBarEl = document.getElementById('hud-timer-bar')!;
    this.flightPillEl = document.getElementById('hud-flight-pill')!;
    this.alienPillEl = document.getElementById('hud-alien-pill')!;
    this.camPillEl = document.getElementById('hud-cam-pill')!;
    this.unlockBannerEl = document.getElementById('hud-unlock-banner')!;
    this.pauseBtn = document.getElementById('btn-pause') as HTMLButtonElement;
    this.camBtn = document.getElementById('btn-camera') as HTMLButtonElement;
    this.muteBtn = document.getElementById('btn-hud-mute') as HTMLButtonElement;
    this.jumpBtn = document.getElementById('btn-jump') as HTMLButtonElement;
    this.boostBtn = document.getElementById('btn-boost') as HTMLButtonElement;
    this.fireBtn = document.getElementById('btn-fire') as HTMLButtonElement;
    this.rightActionsEl = document.getElementById('right-actions')!;

    this.pauseBtn.addEventListener('click', callbacks.onPause);
    this.camBtn.addEventListener('click', callbacks.onCycleCamera);
    this.muteBtn.addEventListener('click', callbacks.onToggleMute);

    this.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      callbacks.onSpaceAction();
    });

    const stopFire = () => callbacks.onFireChange(false);
    this.fireBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      callbacks.onFireChange(true);
    });
    this.fireBtn.addEventListener('pointerup', stopFire);
    this.fireBtn.addEventListener('pointercancel', stopFire);
    this.fireBtn.addEventListener('pointerleave', stopFire);

    const stopBoost = () => callbacks.onBoostChange(false);
    this.boostBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      callbacks.onBoostChange(true);
    });
    this.boostBtn.addEventListener('pointerup', stopBoost);
    this.boostBtn.addEventListener('pointercancel', stopBoost);
    this.boostBtn.addEventListener('pointerleave', stopBoost);
  }

  public show(score: number, bestScore: number, muted: boolean): void {
    this.updateScores(score, bestScore);
    this.setMuted(muted);
    this.setFlightMode(false);
    this.setAirborne(false);
    this.setAlienEffect(null);
    this.root.classList.remove('hidden');
    this.rightActionsEl.classList.remove('hidden');
    this.fireBtn.classList.remove('hidden');
  }

  public hide(): void {
    this.clearTimers();
    this.setFlightMode(false);
    this.setAirborne(false);
    this.setAlienEffect(null);
    this.root.classList.add('hidden');
    this.rightActionsEl.classList.add('hidden');
    this.fireBtn.classList.add('hidden');
  }

  public updateScores(score: number, bestScore: number): void {
    this.scoreEl.textContent = String(score);
    this.bestEl.textContent = String(bestScore);
  }

  public updateSpeed(speedUnitsPerSec: number): void {
    const kmh = Math.round(speedUnitsPerSec * 3.6);
    if (kmh === this.lastSpeedKmh) return;
    this.lastSpeedKmh = kmh;
    this.speedEl.textContent = String(kmh);
  }

  public updateLevelTimer(level: number, timeRemaining: number, duration: number): void {
    const secs = Math.ceil(timeRemaining);
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    const formatted = `${mins}:${rem < 10 ? '0' : ''}${rem}`;
    const biomeLabel = getBiomeLabel(getBiomeForLevel(level));
    const key = `${level}|${formatted}`;

    if (key !== this.lastTimerDisplay) {
      this.lastTimerDisplay = key;
      this.levelEl.textContent = `LVL ${level} · ${biomeLabel}`;
      this.timerEl.textContent = formatted;
    }

    const progress =
      duration > 0 ? Math.max(0, Math.min(100, (1 - timeRemaining / duration) * 100)) : 0;
    this.timerBarEl.style.width = `${progress.toFixed(1)}%`;
  }

  public showCameraAngle(angle: CameraAngle): void {
    if (this.camTimer !== null) {
      window.clearTimeout(this.camTimer);
    }
    this.camPillEl.textContent = `CAM: ${getCameraAngleLabel(angle)}`;
    this.camPillEl.classList.remove('hidden');
    this.camTimer = window.setTimeout(() => {
      this.camPillEl.classList.add('hidden');
      this.camTimer = null;
    }, 1500);
  }

  public setFlightMode(flying: boolean): void {
    if (flying === this.flightShown) return;
    this.flightShown = flying;
    if (flying) {
      this.flightPillEl.classList.remove('hidden');
    } else {
      this.flightPillEl.classList.add('hidden');
    }
  }

  public setAirborne(airborne: boolean): void {
    if (airborne === this.lastAirborne) return;
    this.lastAirborne = airborne;
    this.jumpBtn.textContent = airborne ? 'LAND' : 'JUMP';
  }

  public setAlienEffect(effect: { effect: AlienEffectType; remaining: number } | null): void {
    if (!effect) {
      if (this.lastAlienText !== '') {
        this.lastAlienText = '';
        this.alienPillEl.classList.add('hidden');
      }
      return;
    }

    let label = '';
    if (effect.effect === 'emp_slow') {
      label = 'ALIEN EMP · SPEED DRAINED';
    } else if (effect.effect === 'zero_g_float') {
      label = 'ALIEN SPORE · ZERO-G FLOAT';
    } else {
      label = 'ALIEN SURGE · HYPER SPEED!';
    }

    if (label !== this.lastAlienText) {
      this.lastAlienText = label;
      this.alienPillEl.textContent = label;
      this.alienPillEl.classList.remove('hidden');
    }
  }

  public showBonus(bonus: number): void {
    if (this.bonusTimer !== null) {
      window.clearTimeout(this.bonusTimer);
    }
    this.bonusEl.textContent = `+${bonus}`;
    this.bonusEl.classList.remove('hidden');
    this.bonusTimer = window.setTimeout(() => {
      this.bonusEl.classList.add('hidden');
      this.bonusTimer = null;
    }, 650);
  }

  public showLevelUnlock(
    completedLevel: number,
    newLevel: number,
    vehicle: VehicleDefinition | null
  ): void {
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
    }
    const nextBiome = getBiomeLabel(getBiomeForLevel(newLevel));
    if (vehicle) {
      const kindLabel = vehicle.category === 'bike' ? 'BIKE' : 'LUXURY CAR';
      this.unlockBannerEl.textContent = `LVL ${completedLevel} CLEAR! NEW ${kindLabel}: ${vehicle.name.toUpperCase()} · ENTERING ${nextBiome}`;
    } else {
      this.unlockBannerEl.textContent = `LVL ${completedLevel} CLEAR! +50 BONUS · ENTERING ${nextBiome}`;
    }
    this.unlockBannerEl.classList.remove('hidden');
    this.bannerTimer = window.setTimeout(() => {
      this.unlockBannerEl.classList.add('hidden');
      this.bannerTimer = null;
    }, 3000);
  }

  public setMuted(muted: boolean): void {
    this.muteBtn.innerHTML = muted ? SOUND_OFF_ICON : SOUND_ON_ICON;
    this.muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    this.muteBtn.title = muted ? 'Unmute sound' : 'Mute sound';
  }

  private clearTimers(): void {
    if (this.bonusTimer !== null) {
      window.clearTimeout(this.bonusTimer);
      this.bonusTimer = null;
    }
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    if (this.camTimer !== null) {
      window.clearTimeout(this.camTimer);
      this.camTimer = null;
    }
    this.bonusEl.classList.add('hidden');
    this.unlockBannerEl.classList.add('hidden');
    this.camPillEl.classList.add('hidden');
    this.lastTimerDisplay = '';
    this.lastSpeedKmh = -1;
  }
}
