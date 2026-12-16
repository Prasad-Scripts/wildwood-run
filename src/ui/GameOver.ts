import { VehicleDefinition } from '../game/types';

export interface GameOverCallbacks {
  onRestart: () => void;
  onMainMenu: () => void;
}

export class GameOverUI {
  private readonly root: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly bestEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly recordPill: HTMLElement;
  private readonly unlocksEl: HTMLElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  constructor(callbacks: GameOverCallbacks) {
    this.root = document.getElementById('gameover-screen')!;
    this.scoreEl = document.getElementById('gameover-score')!;
    this.bestEl = document.getElementById('gameover-best')!;
    this.levelEl = document.getElementById('gameover-level')!;
    this.recordPill = document.getElementById('new-record-pill')!;
    this.unlocksEl = document.getElementById('gameover-unlocks')!;
    this.restartBtn = document.getElementById('btn-restart') as HTMLButtonElement;
    this.menuBtn = document.getElementById('btn-gameover-menu') as HTMLButtonElement;

    this.restartBtn.addEventListener('click', callbacks.onRestart);
    this.menuBtn.addEventListener('click', callbacks.onMainMenu);
  }

  public show(
    finalScore: number,
    bestScore: number,
    levelReached: number,
    isNewRecord: boolean,
    unlockedThisRun: readonly VehicleDefinition[]
  ): void {
    this.scoreEl.textContent = String(finalScore);
    this.bestEl.textContent = String(bestScore);
    this.levelEl.textContent = String(levelReached);

    if (isNewRecord && finalScore > 0) {
      this.recordPill.classList.remove('hidden');
    } else {
      this.recordPill.classList.add('hidden');
    }

    if (unlockedThisRun.length > 0) {
      const names = unlockedThisRun.map((v) => v.name).join(', ');
      this.unlocksEl.textContent = `Unlocked in Garage: ${names}`;
      this.unlocksEl.classList.remove('hidden');
    } else {
      this.unlocksEl.classList.add('hidden');
    }

    this.root.classList.remove('hidden');
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }
}
