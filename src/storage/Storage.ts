import { CAMERA_ANGLES, CameraAngle } from '../game/types';

const BEST_SCORE_KEY = 'forest_drive_best_score';
const MUTED_KEY = 'forest_drive_muted';
const UNLOCKED_VEHICLES_KEY = 'forest_drive_unlocked_vehicles';
const SELECTED_VEHICLE_KEY = 'forest_drive_selected_vehicle';
const HIGHEST_LEVEL_KEY = 'forest_drive_highest_level';
const CAMERA_ANGLE_KEY = 'forest_drive_camera_angle';

/**
 * Safe wrapper around browser localStorage for score, unlocks, and settings.
 */
export class Storage {
  public static getBestScore(): number {
    try {
      const raw = window.localStorage.getItem(BEST_SCORE_KEY);
      if (!raw) return 0;
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  public static setBestScore(score: number): void {
    try {
      const safeScore = Math.max(0, Math.floor(score));
      window.localStorage.setItem(BEST_SCORE_KEY, String(safeScore));
    } catch {
      // Ignore storage errors (e.g., private browsing restrictions)
    }
  }

  public static isMuted(): boolean {
    try {
      return window.localStorage.getItem(MUTED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  public static setMuted(muted: boolean): void {
    try {
      window.localStorage.setItem(MUTED_KEY, muted ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }

  public static getUnlockedVehicleIds(): string[] {
    const base = ['cruiser', 'street_moto'];
    try {
      const raw = window.localStorage.getItem(UNLOCKED_VEHICLES_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return base;
      const set = new Set<string>(base);
      for (const item of parsed) {
        if (typeof item === 'string') set.add(item);
      }
      return Array.from(set);
    } catch {
      return base;
    }
  }

  public static unlockVehicle(id: string): void {
    try {
      const current = new Set(Storage.getUnlockedVehicleIds());
      current.add(id);
      window.localStorage.setItem(UNLOCKED_VEHICLES_KEY, JSON.stringify(Array.from(current)));
    } catch {
      // Ignore storage errors
    }
  }

  public static getSelectedVehicleId(): string {
    try {
      return window.localStorage.getItem(SELECTED_VEHICLE_KEY) || 'cruiser';
    } catch {
      return 'cruiser';
    }
  }

  public static setSelectedVehicleId(id: string): void {
    try {
      window.localStorage.setItem(SELECTED_VEHICLE_KEY, id);
    } catch {
      // Ignore storage errors
    }
  }

  public static getHighestLevel(): number {
    try {
      const raw = window.localStorage.getItem(HIGHEST_LEVEL_KEY);
      if (!raw) return 1;
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
    } catch {
      return 1;
    }
  }

  public static setHighestLevel(level: number): void {
    try {
      const current = Storage.getHighestLevel();
      if (level > current) {
        window.localStorage.setItem(HIGHEST_LEVEL_KEY, String(Math.floor(level)));
      }
    } catch {
      // Ignore storage errors
    }
  }

  public static getCameraAngle(): CameraAngle {
    try {
      const raw = window.localStorage.getItem(CAMERA_ANGLE_KEY) as CameraAngle | null;
      return raw && CAMERA_ANGLES.includes(raw) ? raw : 'chase';
    } catch {
      return 'chase';
    }
  }

  public static setCameraAngle(angle: CameraAngle): void {
    try {
      window.localStorage.setItem(CAMERA_ANGLE_KEY, angle);
    } catch {
      // Ignore storage errors
    }
  }
}
