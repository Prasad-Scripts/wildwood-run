import * as THREE from 'three';
import { ActiveEnemy } from './Enemy';

interface Bolt {
  readonly mesh: THREE.Mesh;
  readonly box: THREE.Box3;
  colorHex: number;
  active: boolean;
}

interface ExplosionBurst {
  readonly group: THREE.Group;
  readonly shards: THREE.Mesh[];
  readonly dirs: THREE.Vector3[];
  readonly mat: THREE.MeshBasicMaterial;
  age: number;
  active: boolean;
}

const PLASMA_COLORS: readonly number[] = [
  0x38bdf8, // Cyan
  0xf472b6, // Neon Magenta
  0x4ade80, // Electric Lime
  0xfacc15, // Solar Gold
  0xa78bfa, // Hyper Violet
];

/**
 * Pooled color-changing twin/quad blaster system and color-matched explosion bursts.
 */
export class WeaponManager {
  private readonly bolts: Bolt[] = [];
  private readonly bursts: ExplosionBurst[] = [];
  private readonly plasmaMats: THREE.MeshBasicMaterial[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly boxMin = new THREE.Vector3();
  private readonly boxMax = new THREE.Vector3();

  private readonly baseBoltSpeed = 105;
  private readonly maxRangeZ = -175;
  private readonly fireCooldownDuration = 0.16;
  private readonly burstDuration = 0.42;

  private fireCooldown = 0;
  private colorIndex = 0;

  constructor(scene: THREE.Scene) {
    for (let c = 0; c < PLASMA_COLORS.length; c++) {
      this.plasmaMats.push(
        this.trackMat(new THREE.MeshBasicMaterial({ color: PLASMA_COLORS[c] }))
      );
    }

    const boltGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.16, 1.75));
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(boltGeo, this.plasmaMats[0]);
      mesh.visible = false;
      scene.add(mesh);
      this.bolts.push({
        mesh,
        box: new THREE.Box3(),
        colorHex: PLASMA_COLORS[0],
        active: false,
      });
    }

    const shardGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.32, 0));
    for (let i = 0; i < 12; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const shards: THREE.Mesh[] = [];
      const dirs: THREE.Vector3[] = [];
      const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff8c42 }));

      for (let s = 0; s < 7; s++) {
        const shard = new THREE.Mesh(shardGeo, mat);
        const angle = (s / 7) * Math.PI * 2;
        const dir = new THREE.Vector3(
          Math.cos(angle) * (0.75 + (s % 2) * 0.45),
          0.35 + (s % 3) * 0.4,
          Math.sin(angle) * (0.75 + (s % 2) * 0.45)
        );
        group.add(shard);
        shards.push(shard);
        dirs.push(dir);
      }

      scene.add(group);
      this.bursts.push({
        group,
        shards,
        dirs,
        mat,
        age: 0,
        active: false,
      });
    }
  }

  public canFire(): boolean {
    return this.fireCooldown <= 0;
  }

  /**
   * Fires color-cycling plasma bolts (twin normal, quad at high speed).
   * Returns the plasma color hex used, or null if not fired.
   */
  public fire(
    muzzles: ReadonlyArray<readonly [number, number, number]>,
    highSpeedMode: boolean,
    speedRatio: number
  ): number | null {
    if (this.fireCooldown > 0) return null;
    this.fireCooldown = highSpeedMode ? 0.13 : this.fireCooldownDuration;

    const colorIdx = this.colorIndex;
    this.colorIndex = (this.colorIndex + 1) % PLASMA_COLORS.length;
    const colorHex = PLASMA_COLORS[colorIdx];
    const mat = this.plasmaMats[colorIdx];
    const zScale = 1 + speedRatio * 1.45;

    for (let m = 0; m < muzzles.length; m++) {
      const bolt = this.acquireBolt();
      if (!bolt) break;
      const [mx, my, mz] = muzzles[m];
      bolt.active = true;
      bolt.colorHex = colorHex;
      bolt.mesh.material = mat;
      bolt.mesh.scale.set(1, 1, zScale);
      bolt.mesh.position.set(mx, my, mz);
      bolt.mesh.visible = true;
      this.updateBoltBox(bolt);

      // Extra wingtip plasma bolts during high-speed / flight mode
      if (highSpeedMode) {
        const wingBolt = this.acquireBolt();
        if (wingBolt) {
          const wingOffset = m === 0 ? -0.65 : 0.65;
          wingBolt.active = true;
          wingBolt.colorHex = colorHex;
          wingBolt.mesh.material = mat;
          wingBolt.mesh.scale.set(0.85, 0.85, zScale * 1.15);
          wingBolt.mesh.position.set(mx + wingOffset, my - 0.12, mz + 0.35);
          wingBolt.mesh.visible = true;
          this.updateBoltBox(wingBolt);
        }
      }
    }

    return colorHex;
  }

  public spawnExplosion(x: number, y: number, z: number, colorHex = 0xff8c42): void {
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      if (!b.active) {
        b.active = true;
        b.age = 0;
        b.mat.color.setHex(colorHex);
        b.group.position.set(x, y, z);
        b.group.visible = true;
        for (let s = 0; s < b.shards.length; s++) {
          b.shards[s].position.set(0, 0, 0);
          b.shards[s].scale.setScalar(1);
        }
        return;
      }
    }
  }

  public update(
    dt: number,
    playerSpeed: number,
    enemies: readonly ActiveEnemy[],
    onHitEnemy: (enemy: ActiveEnemy, boltColorHex: number) => void
  ): void {
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    const boltTravel = (this.baseBoltSpeed + playerSpeed * 0.65) * dt;

    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i];
      if (!bolt.active) continue;

      bolt.mesh.position.z -= boltTravel;
      if (bolt.mesh.position.z < this.maxRangeZ) {
        bolt.active = false;
        bolt.mesh.visible = false;
        continue;
      }

      this.updateBoltBox(bolt);

      for (let e = 0; e < enemies.length; e++) {
        const enemy = enemies[e];
        if (!enemy.active) continue;
        if (bolt.box.intersectsBox(enemy.box)) {
          bolt.active = false;
          bolt.mesh.visible = false;
          onHitEnemy(enemy, bolt.colorHex);
          break;
        }
      }
    }

    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;

      b.age += dt;
      const t = b.age / this.burstDuration;
      if (t >= 1) {
        b.active = false;
        b.group.visible = false;
        continue;
      }

      const scale = Math.max(0.05, 1 - t);
      const spread = b.age * 11.5;
      for (let s = 0; s < b.shards.length; s++) {
        const shard = b.shards[s];
        const dir = b.dirs[s];
        shard.position.set(dir.x * spread, dir.y * spread, dir.z * spread);
        shard.scale.setScalar(scale);
        shard.rotation.x += dt * 9;
        shard.rotation.y += dt * 7;
      }
    }
  }

  public reset(): void {
    this.fireCooldown = 0;
    this.colorIndex = 0;
    for (let i = 0; i < this.bolts.length; i++) {
      this.bolts[i].active = false;
      this.bolts[i].mesh.visible = false;
    }
    for (let i = 0; i < this.bursts.length; i++) {
      this.bursts[i].active = false;
      this.bursts[i].group.visible = false;
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }

  private acquireBolt(): Bolt | null {
    for (let i = 0; i < this.bolts.length; i++) {
      if (!this.bolts[i].active) return this.bolts[i];
    }
    return null;
  }

  private updateBoltBox(bolt: Bolt): void {
    const p = bolt.mesh.position;
    this.boxMin.set(p.x - 0.38, p.y - 0.48, p.z - 1.1);
    this.boxMax.set(p.x + 0.38, p.y + 0.58, p.z + 1.1);
    bolt.box.set(this.boxMin, this.boxMax);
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
