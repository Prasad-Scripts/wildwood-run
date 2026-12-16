import * as THREE from 'three';

export interface Collidable {
  readonly active: boolean;
  readonly box: THREE.Box3;
}

/**
 * Lightweight AABB collision detection between the player vehicle and any active collidable list.
 */
export class CollisionDetector {
  public static check<T extends Collidable>(
    carBox: THREE.Box3,
    targets: readonly T[]
  ): T | null {
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (!target.active) continue;
      if (carBox.intersectsBox(target.box)) {
        return target;
      }
    }
    return null;
  }
}
