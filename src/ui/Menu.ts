import { VehicleDefinition, VEHICLES } from '../game/types';

export interface MenuCallbacks {
  onPlay: () => void;
  onToggleMute: () => void;
  onSelectVehicle: (vehicleId: string) => void;
}

export class MenuUI {
  private readonly root: HTMLElement;
  private readonly bestScoreEl: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly vehicleNameEl: HTMLElement;
  private readonly vehicleMetaEl: HTMLElement;
  private readonly vehicleBadgeEl: HTMLElement;

  private currentIndex = 0;
  private unlockedIds = new Set<string>(['cruiser']);
  private readonly callbacks: MenuCallbacks;

  constructor(callbacks: MenuCallbacks) {
    this.callbacks = callbacks;
    this.root = document.getElementById('menu-screen')!;
    this.bestScoreEl = document.getElementById('menu-best-score')!;
    this.playBtn = document.getElementById('btn-play') as HTMLButtonElement;
    this.muteBtn = document.getElementById('btn-menu-mute') as HTMLButtonElement;
    this.prevBtn = document.getElementById('btn-prev-vehicle') as HTMLButtonElement;
    this.nextBtn = document.getElementById('btn-next-vehicle') as HTMLButtonElement;
    this.vehicleNameEl = document.getElementById('vehicle-name')!;
    this.vehicleMetaEl = document.getElementById('vehicle-meta')!;
    this.vehicleBadgeEl = document.getElementById('vehicle-lock-badge')!;

    this.playBtn.addEventListener('click', callbacks.onPlay);
    this.muteBtn.addEventListener('click', callbacks.onToggleMute);
    this.prevBtn.addEventListener('click', () => this.cycleVehicle(-1));
    this.nextBtn.addEventListener('click', () => this.cycleVehicle(1));
  }

  public show(
    bestScore: number,
    muted: boolean,
    unlockedVehicleIds: string[],
    selectedVehicleId: string
  ): void {
    this.bestScoreEl.textContent = String(bestScore);
    this.setMuted(muted);
    this.unlockedIds = new Set(unlockedVehicleIds);

    const idx = VEHICLES.findIndex((v) => v.id === selectedVehicleId);
    this.currentIndex = idx >= 0 ? idx : 0;
    this.renderGarage();

    this.root.classList.remove('hidden');
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }

  public setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
  }

  private cycleVehicle(delta: number): void {
    const len = VEHICLES.length;
    this.currentIndex = (this.currentIndex + delta + len) % len;
    const vehicle = VEHICLES[this.currentIndex];
    this.renderGarage();
    this.callbacks.onSelectVehicle(vehicle.id);
  }

  private renderGarage(): void {
    const vehicle: VehicleDefinition = VEHICLES[this.currentIndex];
    const isUnlocked = this.unlockedIds.has(vehicle.id);
    const kind = vehicle.category === 'bike' ? 'BIKE' : 'CAR';

    this.vehicleNameEl.textContent = vehicle.name;
    this.vehicleMetaEl.textContent = `${kind} · ${vehicle.description}`;

    if (isUnlocked) {
      this.vehicleBadgeEl.textContent = 'UNLOCKED';
      this.vehicleBadgeEl.className = 'vehicle-status unlocked';
      this.playBtn.disabled = false;
      this.playBtn.textContent = 'Play';
    } else {
      this.vehicleBadgeEl.textContent = `COMPLETE LEVEL ${vehicle.unlockLevel} TIMER`;
      this.vehicleBadgeEl.className = 'vehicle-status locked';
      this.playBtn.disabled = true;
      this.playBtn.textContent = `Locked (Level ${vehicle.unlockLevel})`;
    }
  }
}
