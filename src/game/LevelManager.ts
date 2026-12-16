import { Storage } from '../storage/Storage';
import { getLevelDurationSeconds, VehicleDefinition, VEHICLES } from './types';

export interface LevelCompleteInfo {
  readonly completedLevel: number;
  readonly newLevel: number;
  readonly unlockedVehicle: VehicleDefinition | null;
}

export interface LevelCallbacks {
  onTimerUpdate: (level: number, timeRemaining: number, duration: number) => void;
  onLevelComplete: (info: LevelCompleteInfo) => void;
}

/**
 * Manages timed levels and unlocks luxury cars and bikes upon completing each level timer.
 */
export class LevelManager {
  private level = 1;
  private levelDuration: number = getLevelDurationSeconds(1);
  private timeRemaining: number = this.levelDuration;
  private readonly unlockedThisRun: VehicleDefinition[] = [];
  private readonly callbacks: LevelCallbacks;

  constructor(callbacks: LevelCallbacks) {
    this.callbacks = callbacks;
  }

  public update(dt: number): void {
    this.timeRemaining -= dt;

    if (this.timeRemaining <= 0) {
      const completedLevel = this.level;
      this.level += 1;
      this.levelDuration = getLevelDurationSeconds(this.level);
      this.timeRemaining = this.levelDuration;
      Storage.setHighestLevel(this.level);

      const unlockedVehicle = this.unlockForLevel(completedLevel);
      if (unlockedVehicle) {
        this.unlockedThisRun.push(unlockedVehicle);
      }

      this.callbacks.onLevelComplete({
        completedLevel,
        newLevel: this.level,
        unlockedVehicle,
      });
    }

    this.callbacks.onTimerUpdate(this.level, Math.max(0, this.timeRemaining), this.levelDuration);
  }

  public getLevel(): number {
    return this.level;
  }

  public getTimeRemaining(): number {
    return Math.max(0, this.timeRemaining);
  }

  public getLevelDuration(): number {
    return this.levelDuration;
  }

  public getUnlockedThisRun(): readonly VehicleDefinition[] {
    return this.unlockedThisRun;
  }

  public reset(): void {
    this.level = 1;
    this.levelDuration = getLevelDurationSeconds(1);
    this.timeRemaining = this.levelDuration;
    this.unlockedThisRun.length = 0;
    this.callbacks.onTimerUpdate(this.level, this.timeRemaining, this.levelDuration);
  }

  private unlockForLevel(completedLevel: number): VehicleDefinition | null {
    const alreadyUnlocked = new Set(Storage.getUnlockedVehicleIds());
    const reward = VEHICLES.find((v) => v.unlockLevel === completedLevel);
    if (!reward || alreadyUnlocked.has(reward.id)) {
      return null;
    }
    Storage.unlockVehicle(reward.id);
    return reward;
  }
}
