import * as THREE from 'three';
import { GAME_CONFIG, ObstacleKind } from './types';

export interface ActiveObstacle {
  readonly group: THREE.Group;
  readonly kind: ObstacleKind;
  readonly box: THREE.Box3;
  readonly halfX: number;
  readonly halfY: number;
  readonly halfZ: number;
  active: boolean;
  passed: boolean;
}

/**
 * Pooled obstacle spawner and recycler with guaranteed open safe lanes.
 */
export class ObstacleManager {
  private readonly pool: ActiveObstacle[] = [];
  private readonly activeList: ActiveObstacle[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly laneIndices: [number, number, number] = [0, 1, 2];
  private readonly boxMin = new THREE.Vector3();
  private readonly boxMax = new THREE.Vector3();

  private readonly spawnZ = -152;
  private readonly passCarZ = 2.2;
  private readonly recycleZ = 16;

  private distanceUntilNextRow = 10;

  constructor(scene: THREE.Scene) {
    this.buildPool(scene);
  }

  public update(
    distanceDelta: number,
    totalDistance: number,
    currentSpeed: number,
    onObstacleAvoided: () => void
  ): void {
    this.distanceUntilNextRow -= distanceDelta;
    if (this.distanceUntilNextRow <= 0) {
      this.spawnRow(totalDistance);
      const difficulty = Math.min(1, totalDistance / 1800);
      const minReactionGap = currentSpeed * 0.64;
      const baseGap = 38 - difficulty * 14 + Math.random() * 8;
      this.distanceUntilNextRow = Math.max(minReactionGap, baseGap);
    }

    for (let i = this.activeList.length - 1; i >= 0; i--) {
      const obs = this.activeList[i];
      obs.group.position.z += distanceDelta;

      const px = obs.group.position.x;
      const pz = obs.group.position.z;
      this.boxMin.set(px - obs.halfX, 0, pz - obs.halfZ);
      this.boxMax.set(px + obs.halfX, obs.halfY * 2, pz + obs.halfZ);
      obs.box.set(this.boxMin, this.boxMax);

      if (!obs.passed && pz > this.passCarZ) {
        obs.passed = true;
        onObstacleAvoided();
      }

      if (pz > this.recycleZ) {
        obs.active = false;
        obs.group.visible = false;
        this.activeList.splice(i, 1);
      }
    }
  }

  public getActiveObstacles(): readonly ActiveObstacle[] {
    return this.activeList;
  }

  public reset(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const obs = this.pool[i];
      obs.active = false;
      obs.passed = false;
      obs.group.visible = false;
      obs.group.position.set(0, 0, this.spawnZ);
    }
    this.activeList.length = 0;
    this.distanceUntilNextRow = 10;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }

  private spawnRow(totalDistance: number): void {
    const difficulty = Math.min(1, totalDistance / 1600);
    const twoLaneChance = totalDistance < 140 ? 0 : 0.14 + difficulty * 0.42;
    const count = Math.random() < twoLaneChance ? 2 : 1;

    // Shuffle lane indices in-place to guarantee distinct lanes and at least 1 safe open path
    for (let i = this.laneIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = this.laneIndices[i];
      this.laneIndices[i] = this.laneIndices[j];
      this.laneIndices[j] = tmp;
    }

    for (let i = 0; i < count; i++) {
      const obs = this.acquireRandomInactive();
      if (!obs) break;

      const laneIndex = this.laneIndices[i];
      const jitterX = (Math.random() - 0.5) * 0.35;
      const laneX = GAME_CONFIG.lanes[laneIndex] + jitterX;

      obs.active = true;
      obs.passed = false;
      obs.group.position.set(laneX, 0, this.spawnZ - i * 0.4);
      obs.group.visible = true;

      this.boxMin.set(laneX - obs.halfX, 0, obs.group.position.z - obs.halfZ);
      this.boxMax.set(laneX + obs.halfX, obs.halfY * 2, obs.group.position.z + obs.halfZ);
      obs.box.set(this.boxMin, this.boxMax);

      this.activeList.push(obs);
    }
  }

  private acquireRandomInactive(): ActiveObstacle | null {
    const startIdx = Math.floor(Math.random() * this.pool.length);
    for (let offset = 0; offset < this.pool.length; offset++) {
      const candidate = this.pool[(startIdx + offset) % this.pool.length];
      if (!candidate.active) {
        return candidate;
      }
    }
    return null;
  }

  private buildPool(scene: THREE.Scene): void {
    const woodMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x6f4e37, flatShading: true }));
    const cutWoodMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xc9a27e, flatShading: true }));
    const pineMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2d6a4f, flatShading: true }));
    const mossMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x529954, flatShading: true }));
    const rockMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x737b82, flatShading: true }));
    const rockDarkMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x586066, flatShading: true }));
    const orangeMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xe76f51, flatShading: true }));
    const whiteMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf4f6f8, flatShading: true }));

    // Shared geometries
    const fallenTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.36, 2.5, 7));
    fallenTrunkGeo.rotateZ(Math.PI / 2);
    const branchConeGeo = this.trackGeo(new THREE.ConeGeometry(0.65, 1.2, 6));
    branchConeGeo.rotateZ(-Math.PI / 2);

    const boulderGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.95, 0));
    const smallRockGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.55, 0));

    const barrierBoardGeo = this.trackGeo(new THREE.BoxGeometry(2.5, 0.42, 0.14));
    const barrierStripeGeo = this.trackGeo(new THREE.BoxGeometry(0.42, 0.43, 0.16));
    const barrierLegGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.95, 0.55));

    const logGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 2.3, 8));
    logGeo.rotateZ(Math.PI / 2);
    const logCapGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 2.32, 8));
    logCapGeo.rotateZ(Math.PI / 2);

    const stumpGeo = this.trackGeo(new THREE.CylinderGeometry(0.68, 0.86, 1.05, 8));
    const stumpTopGeo = this.trackGeo(new THREE.CylinderGeometry(0.6, 0.6, 1.07, 8));
    const mossGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.38, 0));

    const kinds: readonly ObstacleKind[] = ['fallen_tree', 'rock', 'barrier', 'log', 'stump'];

    // 20 pooled obstacles (4 per kind)
    for (let i = 0; i < 20; i++) {
      const kind = kinds[i % kinds.length];
      const group = new THREE.Group();
      group.visible = false;

      let halfX = 1.0;
      let halfY = 0.65;
      let halfZ = 0.7;

      switch (kind) {
        case 'fallen_tree': {
          const trunk = new THREE.Mesh(fallenTrunkGeo, woodMat);
          trunk.position.set(-0.15, 0.34, 0);
          const foliage1 = new THREE.Mesh(branchConeGeo, pineMat);
          foliage1.position.set(0.7, 0.55, 0);
          const foliage2 = new THREE.Mesh(branchConeGeo, pineMat);
          foliage2.scale.set(0.8, 0.8, 0.8);
          foliage2.position.set(0.2, 0.62, 0.25);
          group.add(trunk, foliage1, foliage2);
          halfX = 1.22;
          halfY = 0.62;
          halfZ = 0.58;
          break;
        }
        case 'rock': {
          const mainRock = new THREE.Mesh(boulderGeo, rockMat);
          mainRock.scale.set(1.15, 0.88, 0.95);
          mainRock.position.set(-0.1, 0.62, 0);
          const sideRock = new THREE.Mesh(smallRockGeo, rockDarkMat);
          sideRock.position.set(0.72, 0.38, 0.22);
          group.add(mainRock, sideRock);
          halfX = 1.05;
          halfY = 0.72;
          halfZ = 0.85;
          break;
        }
        case 'barrier': {
          const leftLeg = new THREE.Mesh(barrierLegGeo, woodMat);
          leftLeg.position.set(-0.92, 0.48, 0);
          const rightLeg = new THREE.Mesh(barrierLegGeo, woodMat);
          rightLeg.position.set(0.92, 0.48, 0);
          const board = new THREE.Mesh(barrierBoardGeo, orangeMat);
          board.position.set(0, 0.78, 0);
          const s1 = new THREE.Mesh(barrierStripeGeo, whiteMat);
          s1.position.set(-0.65, 0.78, 0);
          const s2 = new THREE.Mesh(barrierStripeGeo, whiteMat);
          s2.position.set(0.65, 0.78, 0);
          group.add(leftLeg, rightLeg, board, s1, s2);
          halfX = 1.2;
          halfY = 0.65;
          halfZ = 0.36;
          break;
        }
        case 'log': {
          const log1 = new THREE.Mesh(logGeo, woodMat);
          log1.position.set(0, 0.32, -0.34);
          const log1Cap = new THREE.Mesh(logCapGeo, cutWoodMat);
          log1Cap.position.copy(log1.position);

          const log2 = new THREE.Mesh(logGeo, woodMat);
          log2.position.set(0, 0.32, 0.34);
          const log2Cap = new THREE.Mesh(logCapGeo, cutWoodMat);
          log2Cap.position.copy(log2.position);

          const logTop = new THREE.Mesh(logGeo, woodMat);
          logTop.position.set(0, 0.84, 0);
          const logTopCap = new THREE.Mesh(logCapGeo, cutWoodMat);
          logTopCap.position.copy(logTop.position);

          group.add(log1, log1Cap, log2, log2Cap, logTop, logTopCap);
          halfX = 1.12;
          halfY = 0.58;
          halfZ = 0.64;
          break;
        }
        case 'stump': {
          const stump = new THREE.Mesh(stumpGeo, woodMat);
          stump.position.y = 0.52;
          const stumpTop = new THREE.Mesh(stumpTopGeo, cutWoodMat);
          stumpTop.position.y = 0.52;
          const moss = new THREE.Mesh(mossGeo, mossMat);
          moss.position.set(0.56, 0.32, 0.35);
          group.add(stump, stumpTop, moss);
          halfX = 0.82;
          halfY = 0.6;
          halfZ = 0.82;
          break;
        }
      }

      scene.add(group);
      this.pool.push({
        group,
        kind,
        box: new THREE.Box3(),
        halfX,
        halfY,
        halfZ,
        active: false,
        passed: false,
      });
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }
}
