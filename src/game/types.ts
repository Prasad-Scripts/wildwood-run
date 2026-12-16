export enum GameState {
  MENU = 'MENU',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  GAME_OVER = 'GAME_OVER',
}

export type ObstacleKind = 'fallen_tree' | 'rock' | 'barrier' | 'log' | 'stump';

export type BiomeType = 'forest' | 'cold' | 'city';

export type VehicleCategory = 'car' | 'bike';

export type AlienEffectType = 'emp_slow' | 'zero_g_float' | 'hyper_surge';

export type CameraAngle = 'chase' | 'close' | 'cockpit' | 'aerial';

export const CAMERA_ANGLES: readonly CameraAngle[] = ['chase', 'close', 'cockpit', 'aerial'];

export function getCameraAngleLabel(angle: CameraAngle): string {
  switch (angle) {
    case 'chase':
      return 'CHASE CAM';
    case 'close':
      return 'LOW ACTION';
    case 'cockpit':
      return 'FIRST PERSON';
    case 'aerial':
      return 'HIGH AERIAL';
  }
}

export interface VehicleDefinition {
  readonly id: string;
  readonly name: string;
  readonly category: VehicleCategory;
  readonly unlockLevel: number;
  readonly description: string;
  readonly steerSpeedBonus: number;
  readonly jumpBonus: number;
  readonly topSpeedBonus: number;
}

export const VEHICLES: readonly VehicleDefinition[] = [
  {
    id: 'cruiser',
    name: 'Forest Cruiser',
    category: 'car',
    unlockLevel: 0,
    description: 'All-terrain starter SUV',
    steerSpeedBonus: 0,
    jumpBonus: 0,
    topSpeedBonus: 0,
  },
  {
    id: 'street_moto',
    name: 'Street Moto 1000R',
    category: 'bike',
    unlockLevel: 0,
    description: 'Realistic starter sportbike',
    steerSpeedBonus: 1.8,
    jumpBonus: 0.6,
    topSpeedBonus: 4,
  },
  {
    id: 'apex_gt',
    name: 'Apex GT',
    category: 'car',
    unlockLevel: 1,
    description: 'Luxury emerald supercar',
    steerSpeedBonus: 1.4,
    jumpBonus: 0.5,
    topSpeedBonus: 6,
  },
  {
    id: 'veloce_bike',
    name: 'Veloce R1',
    category: 'bike',
    unlockLevel: 2,
    description: 'Agile midnight superbike',
    steerSpeedBonus: 2.5,
    jumpBonus: 1.0,
    topSpeedBonus: 8,
  },
  {
    id: 'imperial_sedan',
    name: 'Imperial Royale',
    category: 'car',
    unlockLevel: 3,
    description: 'Obsidian & gold luxury GT',
    steerSpeedBonus: 2.0,
    jumpBonus: 0.7,
    topSpeedBonus: 10,
  },
  {
    id: 'phantom_bike',
    name: 'Phantom X',
    category: 'bike',
    unlockLevel: 4,
    description: 'Crimson carbon hyper-bike',
    steerSpeedBonus: 3.1,
    jumpBonus: 1.3,
    topSpeedBonus: 13,
  },
  {
    id: 'sovereign_hyper',
    name: 'Sovereign V12',
    category: 'car',
    unlockLevel: 5,
    description: 'Flagship gold hypercar',
    steerSpeedBonus: 3.4,
    jumpBonus: 1.5,
    topSpeedBonus: 16,
  },
];

export function getVehicleById(id: string): VehicleDefinition {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
}

export function getLevelDurationSeconds(level: number): number {
  if (level <= 1) return 20;
  if (level === 2) return 25;
  if (level === 3) return 30;
  if (level === 4) return 35;
  if (level === 5) return 40;
  return 40 + (level - 5) * 10;
}

export function getBiomeForLevel(level: number): BiomeType {
  const index = (Math.max(1, level) - 1) % 3;
  if (index === 0) return 'forest';
  if (index === 1) return 'cold';
  return 'city';
}

export function getBiomeLabel(biome: BiomeType): string {
  if (biome === 'forest') return 'FOREST';
  if (biome === 'cold') return 'COLD LANDS';
  return 'METRO CITY';
}

export interface GameConfig {
  readonly roadWidth: number;
  readonly carBoundaryX: number;
  readonly lanes: readonly [number, number, number];
  readonly baseSpeed: number;
  readonly flightSpeedThreshold: number;
  readonly maxSpeed: number;
  readonly boostSpeedDelta: number;
  readonly speedRampPerSecond: number;
  readonly distancePerPoint: number;
  readonly obstacleBonus: number;
  readonly enemyBonus: number;
  readonly alienBonus: number;
  readonly levelClearBonus: number;
}

export const GAME_CONFIG: GameConfig = {
  roadWidth: 11,
  carBoundaryX: 4.1,
  lanes: [-3.3, 0, 3.3],
  baseSpeed: 30,
  flightSpeedThreshold: 48,
  maxSpeed: 84,
  boostSpeedDelta: 20,
  speedRampPerSecond: 0.72,
  distancePerPoint: 2.2,
  obstacleBonus: 10,
  enemyBonus: 25,
  alienBonus: 40,
  levelClearBonus: 50,
};
