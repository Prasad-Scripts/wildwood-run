import * as THREE from 'three';
import { AlienEffectType, GAME_CONFIG } from './types';

export type EnemyKind =
  | 'drone'
  | 'interceptor'
  | 'alien_ufo'
  | 'alien_spore'
  | 'alien_stalker';

export interface ActiveEnemy {
  readonly group: THREE.Group;
  readonly kind: EnemyKind;
  readonly isAlien: boolean;
  readonly alienEffect: AlienEffectType | null;
  readonly box: THREE.Box3;
  readonly halfX: number;
  readonly halfY: number;
  readonly halfZ: number;
  baseX: number;
  baseY: number;
  hp: number;
  maxHp: number;
  extraSpeed: number;
  phase: number;
  flashTimer: number;
  active: boolean;
}

/**
 * Pooled enemy and alien species manager:
 * - Hostile Drones & Armored Interceptors (crash on contact)
 * - 3 Alien Species (UFO EMP, Zero-G Spore, Hyper-Surge Stalker) that affect the car
 */
export class EnemyManager {
  private readonly pool: ActiveEnemy[] = [];
  private readonly activeList: ActiveEnemy[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly boxMin = new THREE.Vector3();
  private readonly boxMax = new THREE.Vector3();

  private readonly spawnZ = -160;
  private readonly recycleZ = 16;

  private distanceUntilNextEnemy = 30;
  private elapsedTime = 0;

  constructor(scene: THREE.Scene) {
    this.buildPool(scene);
  }

  public update(distanceDelta: number, totalDistance: number, playerFlying: boolean, dt: number): void {
    this.elapsedTime += dt;
    this.distanceUntilNextEnemy -= distanceDelta;

    if (this.distanceUntilNextEnemy <= 0) {
      this.spawnNext(playerFlying);
      const difficulty = Math.min(1, totalDistance / 2000);
      this.distanceUntilNextEnemy = 34 - difficulty * 12 + Math.random() * 14;
    }

    for (let i = this.activeList.length - 1; i >= 0; i--) {
      const enemy = this.activeList[i];
      enemy.group.position.z += distanceDelta + enemy.extraSpeed * dt;

      if (enemy.kind === 'drone' || enemy.kind === 'alien_spore') {
        enemy.group.position.y = enemy.baseY + Math.sin(this.elapsedTime * 4.5 + enemy.phase) * 0.25;
      } else if (enemy.kind === 'alien_ufo') {
        enemy.group.position.x = enemy.baseX + Math.sin(this.elapsedTime * 2.6 + enemy.phase) * 1.1;
        enemy.group.position.y = enemy.baseY + Math.cos(this.elapsedTime * 3.8 + enemy.phase) * 0.24;
        enemy.group.rotation.y += dt * 2.5;
      } else if (enemy.kind === 'alien_stalker') {
        enemy.group.position.x = enemy.baseX + Math.sin(this.elapsedTime * 3.4 + enemy.phase) * 0.9;
      }

      if (enemy.flashTimer > 0) {
        enemy.flashTimer -= dt;
        if (enemy.flashTimer <= 0) {
          enemy.group.scale.setScalar(1);
        }
      }

      const px = enemy.group.position.x;
      const py = enemy.group.position.y;
      const pz = enemy.group.position.z;
      this.boxMin.set(px - enemy.halfX, py, pz - enemy.halfZ);
      this.boxMax.set(px + enemy.halfX, py + enemy.halfY * 2, pz + enemy.halfZ);
      enemy.box.set(this.boxMin, this.boxMax);

      if (pz > this.recycleZ) {
        enemy.active = false;
        enemy.group.visible = false;
        this.activeList.splice(i, 1);
      }
    }
  }

  public getActiveEnemies(): readonly ActiveEnemy[] {
    return this.activeList;
  }

  public deactivateEnemy(enemy: ActiveEnemy): void {
    enemy.active = false;
    enemy.group.visible = false;
    enemy.group.scale.setScalar(1);
    const idx = this.activeList.indexOf(enemy);
    if (idx !== -1) {
      this.activeList.splice(idx, 1);
    }
  }

  public applyDamage(enemy: ActiveEnemy, damage: number): boolean {
    if (!enemy.active) return false;
    enemy.hp -= damage;
    if (enemy.hp <= 0) {
      this.deactivateEnemy(enemy);
      return true;
    }

    enemy.flashTimer = 0.08;
    enemy.group.scale.setScalar(1.14);
    return false;
  }

  public reset(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const e = this.pool[i];
      e.active = false;
      e.hp = e.maxHp;
      e.flashTimer = 0;
      e.group.scale.setScalar(1);
      e.group.rotation.set(0, 0, 0);
      e.group.visible = false;
      e.group.position.set(0, 0, this.spawnZ);
    }
    this.activeList.length = 0;
    this.distanceUntilNextEnemy = 30;
    this.elapsedTime = 0;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }

  private spawnNext(playerFlying: boolean): void {
    const roll = Math.random();
    let kind: EnemyKind;
    if (roll < 0.24) {
      kind = 'alien_ufo';
    } else if (roll < 0.42) {
      kind = 'alien_spore';
    } else if (roll < 0.58) {
      kind = 'alien_stalker';
    } else if (playerFlying || roll < 0.8) {
      kind = 'drone';
    } else {
      kind = 'interceptor';
    }

    const candidate = this.acquireInactive(kind);
    if (!candidate) return;

    const laneIdx = Math.floor(Math.random() * GAME_CONFIG.lanes.length);
    const laneX = GAME_CONFIG.lanes[laneIdx] + (Math.random() - 0.5) * 0.35;

    if (candidate.kind === 'drone' || candidate.kind === 'alien_ufo' || candidate.kind === 'alien_spore') {
      candidate.baseY = playerFlying ? 2.55 + Math.random() * 1.2 : 0.9 + Math.random() * 0.5;
      candidate.extraSpeed = candidate.kind === 'alien_ufo' ? 5.5 : 7.5;
    } else {
      candidate.baseY = 0;
      candidate.extraSpeed = candidate.kind === 'alien_stalker' ? 8.5 : 4.5;
    }

    candidate.baseX = laneX;
    candidate.active = true;
    candidate.hp = candidate.maxHp;
    candidate.flashTimer = 0;
    candidate.phase = Math.random() * Math.PI * 2;
    candidate.group.scale.setScalar(1);
    candidate.group.position.set(laneX, candidate.baseY, this.spawnZ);
    candidate.group.visible = true;

    this.boxMin.set(laneX - candidate.halfX, candidate.baseY, this.spawnZ - candidate.halfZ);
    this.boxMax.set(
      laneX + candidate.halfX,
      candidate.baseY + candidate.halfY * 2,
      this.spawnZ + candidate.halfZ
    );
    candidate.box.set(this.boxMin, this.boxMax);

    this.activeList.push(candidate);
  }

  private acquireInactive(preferredKind: EnemyKind): ActiveEnemy | null {
    for (let i = 0; i < this.pool.length; i++) {
      const item = this.pool[i];
      if (!item.active && item.kind === preferredKind) {
        return item;
      }
    }
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) return this.pool[i];
    }
    return null;
  }

  private buildPool(scene: THREE.Scene): void {
    const hullMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2c2433, flatShading: true }));
    const armorMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x8f1d2c, flatShading: true }));
    const glowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff4d6d }));
    const tireMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x191b1f, flatShading: true }));

    // Alien materials
    const saucerSilverMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xcbd5e1, flatShading: true }));
    const alienGreenMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    const sporeMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xc026d3, flatShading: true }));
    const sporeGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf472b6 }));
    const stalkerMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xea580c, flatShading: true }));
    const stalkerEyeMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));

    // Shared geometries
    const droneCoreGeo = this.trackGeo(new THREE.OctahedronGeometry(0.62, 0));
    const droneArmGeo = this.trackGeo(new THREE.BoxGeometry(2.1, 0.1, 0.22));
    const rotorGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 8));
    const droneEyeGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 0.2, 0.12));

    const carBodyGeo = this.trackGeo(new THREE.BoxGeometry(1.75, 0.58, 3.2));
    const carCabinGeo = this.trackGeo(new THREE.BoxGeometry(1.36, 0.42, 1.55));
    const visorGeo = this.trackGeo(new THREE.BoxGeometry(1.22, 0.18, 0.1));
    const tireGeo = this.trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10));
    tireGeo.rotateZ(Math.PI / 2);

    const saucerDiscGeo = this.trackGeo(new THREE.CylinderGeometry(1.15, 1.45, 0.36, 12));
    const saucerDomeGeo = this.trackGeo(new THREE.SphereGeometry(0.65, 10, 6));
    const saucerBeamGeo = this.trackGeo(new THREE.ConeGeometry(0.75, 1.2, 8));

    const sporeHeadGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.76, 0));
    const tentacleGeo = this.trackGeo(new THREE.ConeGeometry(0.16, 0.85, 5));

    const stalkerBodyGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.72, 0));
    const hornGeo = this.trackGeo(new THREE.ConeGeometry(0.18, 0.72, 5));

    // 5 Scout Drones
    for (let i = 0; i < 5; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const core = new THREE.Mesh(droneCoreGeo, armorMat);
      core.position.y = 0.6;
      const armA = new THREE.Mesh(droneArmGeo, hullMat);
      armA.position.y = 0.65;
      armA.rotation.y = Math.PI / 4;
      const armB = new THREE.Mesh(droneArmGeo, hullMat);
      armB.position.y = 0.65;
      armB.rotation.y = -Math.PI / 4;
      const eye = new THREE.Mesh(droneEyeGeo, glowMat);
      eye.position.set(0, 0.58, 0.56);

      const rotorCoords: ReadonlyArray<readonly [number, number]> = [
        [-0.75, -0.75],
        [0.75, -0.75],
        [-0.75, 0.75],
        [0.75, 0.75],
      ];
      for (let r = 0; r < rotorCoords.length; r++) {
        const rotor = new THREE.Mesh(rotorGeo, hullMat);
        rotor.position.set(rotorCoords[r][0], 0.72, rotorCoords[r][1]);
        group.add(rotor);
      }
      group.add(core, armA, armB, eye);
      scene.add(group);

      this.pool.push({
        group,
        kind: 'drone',
        isAlien: false,
        alienEffect: null,
        box: new THREE.Box3(),
        halfX: 0.98,
        halfY: 0.65,
        halfZ: 0.9,
        baseX: 0,
        baseY: 1.0,
        hp: 1,
        maxHp: 1,
        extraSpeed: 7.5,
        phase: 0,
        flashTimer: 0,
        active: false,
      });
    }

    // 4 Armored Interceptors
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const body = new THREE.Mesh(carBodyGeo, hullMat);
      body.position.y = 0.54;
      const cabin = new THREE.Mesh(carCabinGeo, armorMat);
      cabin.position.set(0, 1.0, 0);
      const visor = new THREE.Mesh(visorGeo, glowMat);
      visor.position.set(0, 0.62, 1.62);

      const wheelCoords: ReadonlyArray<readonly [number, number]> = [
        [-0.86, -1.0],
        [0.86, -1.0],
        [-0.86, 1.0],
        [0.86, 1.0],
      ];
      for (let w = 0; w < wheelCoords.length; w++) {
        const wheel = new THREE.Mesh(tireGeo, tireMat);
        wheel.position.set(wheelCoords[w][0], 0.34, wheelCoords[w][1]);
        group.add(wheel);
      }

      group.add(body, cabin, visor);
      scene.add(group);

      this.pool.push({
        group,
        kind: 'interceptor',
        isAlien: false,
        alienEffect: null,
        box: new THREE.Box3(),
        halfX: 0.88,
        halfY: 0.65,
        halfZ: 1.48,
        baseX: 0,
        baseY: 0,
        hp: 2,
        maxHp: 2,
        extraSpeed: 4.5,
        phase: 0,
        flashTimer: 0,
        active: false,
      });
    }

    // 4 Alien UFO Saucers (EMP Slow)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const disc = new THREE.Mesh(saucerDiscGeo, saucerSilverMat);
      disc.position.y = 0.72;
      const dome = new THREE.Mesh(saucerDomeGeo, alienGreenMat);
      dome.position.y = 1.05;
      const beam = new THREE.Mesh(saucerBeamGeo, alienGreenMat);
      beam.position.y = 0.25;
      group.add(disc, dome, beam);
      scene.add(group);

      this.pool.push({
        group,
        kind: 'alien_ufo',
        isAlien: true,
        alienEffect: 'emp_slow',
        box: new THREE.Box3(),
        halfX: 1.15,
        halfY: 0.72,
        halfZ: 1.15,
        baseX: 0,
        baseY: 1.1,
        hp: 1,
        maxHp: 1,
        extraSpeed: 5.5,
        phase: 0,
        flashTimer: 0,
        active: false,
      });
    }

    // 4 Alien Spore Creatures (Zero-G Float)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const cap = new THREE.Mesh(sporeHeadGeo, sporeMat);
      cap.position.y = 0.85;
      const core = new THREE.Mesh(droneEyeGeo, sporeGlowMat);
      core.position.set(0, 0.85, 0.68);
      group.add(cap, core);

      for (let t = 0; t < 4; t++) {
        const angle = (t / 4) * Math.PI * 2;
        const tendril = new THREE.Mesh(tentacleGeo, sporeGlowMat);
        tendril.rotation.x = Math.PI;
        tendril.position.set(Math.cos(angle) * 0.42, 0.35, Math.sin(angle) * 0.42);
        group.add(tendril);
      }
      scene.add(group);

      this.pool.push({
        group,
        kind: 'alien_spore',
        isAlien: true,
        alienEffect: 'zero_g_float',
        box: new THREE.Box3(),
        halfX: 0.85,
        halfY: 0.7,
        halfZ: 0.85,
        baseX: 0,
        baseY: 1.0,
        hp: 1,
        maxHp: 1,
        extraSpeed: 7.5,
        phase: 0,
        flashTimer: 0,
        active: false,
      });
    }

    // 4 Alien Stalker Beasts (Hyper Surge)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const body = new THREE.Mesh(stalkerBodyGeo, stalkerMat);
      body.scale.set(1.1, 0.95, 1.3);
      body.position.y = 0.7;

      const hornL = new THREE.Mesh(hornGeo, stalkerEyeMat);
      hornL.position.set(-0.38, 1.32, 0.2);
      hornL.rotation.z = 0.35;
      const hornR = new THREE.Mesh(hornGeo, stalkerEyeMat);
      hornR.position.set(0.38, 1.32, 0.2);
      hornR.rotation.z = -0.35;

      const visor = new THREE.Mesh(droneEyeGeo, stalkerEyeMat);
      visor.position.set(0, 0.78, 0.82);

      group.add(body, hornL, hornR, visor);
      scene.add(group);

      this.pool.push({
        group,
        kind: 'alien_stalker',
        isAlien: true,
        alienEffect: 'hyper_surge',
        box: new THREE.Box3(),
        halfX: 0.85,
        halfY: 0.72,
        halfZ: 0.95,
        baseX: 0,
        baseY: 0,
        hp: 1,
        maxHp: 1,
        extraSpeed: 8.5,
        phase: 0,
        flashTimer: 0,
        active: false,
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
