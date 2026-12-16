import * as THREE from 'three';
import { BiomeType } from './types';

interface RoadsideProp {
  readonly group: THREE.Group;
  readonly forestVariant: THREE.Object3D;
  readonly coldVariant: THREE.Object3D;
  readonly cityVariant: THREE.Object3D;
  readonly side: -1 | 1;
  readonly minXOffset: number;
  readonly maxXOffset: number;
  readonly isRoadsideNear: boolean;
}

interface BiomeSkyPalette {
  readonly sky: THREE.Color;
  readonly fog: THREE.Color;
  readonly hillA: THREE.Color;
  readonly hillB: THREE.Color;
  readonly mountainA: THREE.Color;
  readonly mountainB: THREE.Color;
}

const BIOME_PALETTES: Record<BiomeType, BiomeSkyPalette> = {
  forest: {
    sky: new THREE.Color(0x87ceeb),
    fog: new THREE.Color(0x9fd8e8),
    hillA: new THREE.Color(0x457d3d),
    hillB: new THREE.Color(0x3b7037),
    mountainA: new THREE.Color(0x4f7878),
    mountainB: new THREE.Color(0x3f695c),
  },
  cold: {
    sky: new THREE.Color(0xb8d8eb),
    fog: new THREE.Color(0xd2e7f4),
    hillA: new THREE.Color(0xd7e7f0),
    hillB: new THREE.Color(0xbcd3e2),
    mountainA: new THREE.Color(0x8aa8bd),
    mountainB: new THREE.Color(0x7092a8),
  },
  city: {
    sky: new THREE.Color(0x5b78a6),
    fog: new THREE.Color(0x7d98bd),
    hillA: new THREE.Color(0x4e5968),
    hillB: new THREE.Color(0x3e4754),
    mountainA: new THREE.Color(0x3c485e),
    mountainB: new THREE.Color(0x2f3a4d),
  },
};

/**
 * Multi-biome low-poly environment supporting Forest, Cold Lands, and Metro City,
 * plus pooled high-speed wind/plasma streak lines.
 */
export class Environment {
  private readonly scene: THREE.Scene;
  private readonly props: RoadsideProp[] = [];
  private readonly hills: THREE.Mesh[] = [];
  private readonly speedStreaks: THREE.Mesh[] = [];
  private readonly streakMat: THREE.MeshBasicMaterial;
  private readonly mountainBackdrop = new THREE.Group();
  private readonly cityBackdrop = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly hillMatA: THREE.MeshLambertMaterial;
  private readonly hillMatB: THREE.MeshLambertMaterial;
  private readonly mountainMatA: THREE.MeshLambertMaterial;
  private readonly mountainMatB: THREE.MeshLambertMaterial;

  private currentBiome: BiomeType = 'forest';
  private readonly spawnZ = -182;
  private readonly recycleZ = 20;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.hillMatA = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x457d3d, flatShading: true }));
    this.hillMatB = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3b7037, flatShading: true }));
    this.mountainMatA = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x4f7878, flatShading: true }));
    this.mountainMatB = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3f695c, flatShading: true }));

    this.streakMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
      })
    );

    this.buildBackdrops(scene);
    this.buildHills(scene);
    this.buildRoadsideProps(scene);
    this.buildSpeedStreaks(scene);
  }

  public setBiome(biome: BiomeType, dt: number, instant = false): void {
    this.currentBiome = biome;
    const palette = BIOME_PALETTES[biome];

    const isCity = biome === 'city';
    this.mountainBackdrop.visible = !isCity;
    this.cityBackdrop.visible = isCity;
    for (let i = 0; i < this.hills.length; i++) {
      this.hills[i].visible = !isCity;
    }

    const bg = this.scene.background;
    const fog = this.scene.fog;

    if (instant) {
      if (bg instanceof THREE.Color) bg.copy(palette.sky);
      if (fog instanceof THREE.Fog) fog.color.copy(palette.fog);
      this.hillMatA.color.copy(palette.hillA);
      this.hillMatB.color.copy(palette.hillB);
      this.mountainMatA.color.copy(palette.mountainA);
      this.mountainMatB.color.copy(palette.mountainB);

      for (let i = 0; i < this.props.length; i++) {
        this.applyPropBiome(this.props[i]);
      }
      return;
    }

    const alpha = Math.min(1, dt * 1.6);
    if (bg instanceof THREE.Color) bg.lerp(palette.sky, alpha);
    if (fog instanceof THREE.Fog) fog.color.lerp(palette.fog, alpha);
    this.hillMatA.color.lerp(palette.hillA, alpha);
    this.hillMatB.color.lerp(palette.hillB, alpha);
    this.mountainMatA.color.lerp(palette.mountainA, alpha);
    this.mountainMatB.color.lerp(palette.mountainB, alpha);
  }

  public update(distanceDelta: number, speedRatio = 0): void {
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      prop.group.position.z += distanceDelta;
      if (prop.group.position.z > this.recycleZ) {
        prop.group.position.z = this.spawnZ - Math.random() * 14;

        const minX = this.currentBiome === 'city' && !prop.isRoadsideNear ? 10.5 : prop.minXOffset;
        const maxX = this.currentBiome === 'city' && !prop.isRoadsideNear ? 24 : prop.maxXOffset;
        const distFromCenter = minX + Math.random() * (maxX - minX);
        prop.group.position.x = prop.side * distFromCenter;
        if (this.currentBiome === 'city') {
          prop.group.rotation.y = prop.isRoadsideNear && prop.side === 1 ? Math.PI : 0;
        } else {
          prop.group.rotation.y = Math.random() * Math.PI * 2;
        }

        this.applyPropBiome(prop);
      }
    }

    for (let i = 0; i < this.hills.length; i++) {
      const hill = this.hills[i];
      hill.position.z += distanceDelta;
      if (hill.position.z > 42) {
        hill.position.z -= 228;
      }
    }

    // High-speed streak lines appear above 35% speed ratio
    const streakIntensity = Math.max(0, Math.min(1, (speedRatio - 0.25) / 0.75));
    this.streakMat.opacity = streakIntensity * 0.55;
    const streaksVisible = streakIntensity > 0.04;

    for (let i = 0; i < this.speedStreaks.length; i++) {
      const streak = this.speedStreaks[i];
      streak.visible = streaksVisible;
      if (!streaksVisible) continue;
      streak.position.z += distanceDelta * 1.9;
      streak.scale.z = 1 + streakIntensity * 2.2;
      if (streak.position.z > 14) {
        streak.position.z = -95 - Math.random() * 40;
      }
    }
  }

  public reset(): void {
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      const t = i / this.props.length;
      prop.group.position.z = this.spawnZ + t * (this.recycleZ - this.spawnZ);
      const dist = prop.minXOffset + Math.random() * (prop.maxXOffset - prop.minXOffset);
      prop.group.position.x = prop.side * dist;
      prop.group.rotation.y = Math.random() * Math.PI * 2;
    }

    const hillCountHalf = this.hills.length / 2;
    for (let i = 0; i < hillCountHalf; i++) {
      const z = -180 + i * 38;
      this.hills[i * 2].position.z = z;
      this.hills[i * 2 + 1].position.z = z - 19;
    }

    this.streakMat.opacity = 0;
    for (let i = 0; i < this.speedStreaks.length; i++) {
      this.speedStreaks[i].visible = false;
    }

    this.setBiome('forest', 0, true);
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }

  private applyPropBiome(prop: RoadsideProp): void {
    prop.forestVariant.visible = this.currentBiome === 'forest';
    prop.coldVariant.visible = this.currentBiome === 'cold';
    prop.cityVariant.visible = this.currentBiome === 'city';
  }

  private buildSpeedStreaks(scene: THREE.Scene): void {
    const streakGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.05, 3.6));
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(streakGeo, this.streakMat);
      const side = i % 2 === 0 ? -1 : 1;
      mesh.position.set(
        side * (3.2 + (i % 5) * 1.4),
        1.2 + (i % 4) * 1.15,
        -10 - i * 5.5
      );
      mesh.visible = false;
      this.speedStreaks.push(mesh);
      scene.add(mesh);
    }
  }

  private buildBackdrops(scene: THREE.Scene): void {
    const snowMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xedf5f7, flatShading: true }));
    const mountainGeo = this.trackGeo(new THREE.ConeGeometry(1, 1, 6));
    const snowCapGeo = this.trackGeo(new THREE.ConeGeometry(0.36, 0.36, 6));

    const peaks: ReadonlyArray<readonly [number, number, number, number, boolean]> = [
      [-92, -172, 34, 46, true],
      [-56, -168, 28, 38, true],
      [-26, -176, 24, 30, false],
      [28, -175, 25, 33, false],
      [60, -168, 30, 42, true],
      [96, -172, 36, 48, true],
      [-74, -158, 22, 24, false],
      [76, -158, 24, 26, false],
    ];

    for (let i = 0; i < peaks.length; i++) {
      const [px, pz, radius, height, hasSnow] = peaks[i];
      const peak = new THREE.Mesh(mountainGeo, i % 2 === 0 ? this.mountainMatA : this.mountainMatB);
      peak.scale.set(radius, height, radius * 0.9);
      peak.position.set(px, height * 0.45, pz);
      peak.rotation.y = i * 0.7;
      this.mountainBackdrop.add(peak);

      if (hasSnow) {
        const cap = new THREE.Mesh(snowCapGeo, snowMat);
        cap.scale.set(radius, height, radius * 0.9);
        cap.position.set(px, height * 0.77, pz);
        cap.rotation.y = i * 0.7;
        this.mountainBackdrop.add(cap);
      }
    }
    scene.add(this.mountainBackdrop);

    const towerGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const skyTowerMatA = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x323d52, flatShading: true }));
    const skyTowerMatB = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x263042, flatShading: true }));
    const beaconMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd166 }));

    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 1) continue;
      const w = 10 + (Math.abs(i * 3) % 7);
      const h = 24 + (Math.abs(i * 7) % 28);
      const tower = new THREE.Mesh(towerGeo, i % 2 === 0 ? skyTowerMatA : skyTowerMatB);
      tower.scale.set(w, h, 10);
      tower.position.set(i * 15, h * 0.5, -170 - (Math.abs(i) % 3) * 6);
      this.cityBackdrop.add(tower);

      const strip = new THREE.Mesh(towerGeo, beaconMat);
      strip.scale.set(w * 0.65, 0.7, 0.5);
      strip.position.set(i * 15, h - 1.5, tower.position.z + 5.1);
      this.cityBackdrop.add(strip);
    }

    this.cityBackdrop.visible = false;
    scene.add(this.cityBackdrop);
  }

  private buildHills(scene: THREE.Scene): void {
    const hillGeo = this.trackGeo(new THREE.ConeGeometry(18, 12, 7));

    for (let i = 0; i < 6; i++) {
      const z = -180 + i * 38;

      const leftHill = new THREE.Mesh(hillGeo, i % 2 === 0 ? this.hillMatA : this.hillMatB);
      leftHill.scale.set(1.25, 0.8 + (i % 3) * 0.22, 1.7);
      leftHill.position.set(-34 - (i % 2) * 5, 3.2, z);
      leftHill.rotation.y = i * 0.9;
      this.hills.push(leftHill);
      scene.add(leftHill);

      const rightHill = new THREE.Mesh(hillGeo, i % 2 === 0 ? this.hillMatB : this.hillMatA);
      rightHill.scale.set(1.25, 0.85 + ((i + 1) % 3) * 0.2, 1.7);
      rightHill.position.set(34 + ((i + 1) % 2) * 5, 3.2, z - 19);
      rightHill.rotation.y = i * 1.1;
      this.hills.push(rightHill);
      scene.add(rightHill);
    }
  }

  private buildRoadsideProps(scene: THREE.Scene): void {
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 1.9, 6));
    const coneLowGeo = this.trackGeo(new THREE.ConeGeometry(1.55, 2.8, 7));
    const coneMidGeo = this.trackGeo(new THREE.ConeGeometry(1.25, 2.5, 7));
    const coneTopGeo = this.trackGeo(new THREE.ConeGeometry(0.88, 2.1, 7));
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.85, 0));
    const bushGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.75, 0));
    const grassGeo = this.trackGeo(new THREE.ConeGeometry(0.24, 0.85, 5));

    const trunkMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x6f4e37, flatShading: true }));
    const pineMats = [
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2d6a4f, flatShading: true })),
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3b7e57, flatShading: true })),
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x245940, flatShading: true })),
    ];
    const rockMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x7b838a, flatShading: true }));
    const bushMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x56a35a, flatShading: true }));
    const grassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x67b55e, flatShading: true }));

    const snowMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf1f7fa, flatShading: true }));
    const coldPineMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x2f5d62, flatShading: true }));
    const iceMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x8ad3eb, flatShading: true }));
    const iceSpireGeo = this.trackGeo(new THREE.ConeGeometry(0.7, 2.3, 5));

    const buildingMats = [
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x5c677d, flatShading: true })),
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x465266, flatShading: true })),
      this.trackMat(new THREE.MeshLambertMaterial({ color: 0x707d91, flatShading: true })),
    ];
    const windowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe699 }));
    const poleMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x323740, flatShading: true }));
    const lampGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));

    const bldgGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 1, 4.4));
    const winBandGeo = this.trackGeo(new THREE.BoxGeometry(4.52, 0.5, 4.52));
    const poleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 6));
    const armGeo = this.trackGeo(new THREE.BoxGeometry(1.1, 0.1, 0.1));
    const bulbGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.24));

    for (let i = 0; i < 48; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const root = new THREE.Group();

      const forestGroup = new THREE.Group();
      const leafMat = pineMats[i % pineMats.length];
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.95;
      const c1 = new THREE.Mesh(coneLowGeo, leafMat);
      c1.position.y = 2.6;
      const c2 = new THREE.Mesh(coneMidGeo, leafMat);
      c2.position.y = 3.9;
      const c3 = new THREE.Mesh(coneTopGeo, leafMat);
      c3.position.y = 5.05;
      forestGroup.add(trunk, c1, c2, c3);
      forestGroup.scale.setScalar(0.85 + (i % 5) * 0.16);

      const coldGroup = new THREE.Group();
      const cTrunk = new THREE.Mesh(trunkGeo, trunkMat);
      cTrunk.position.y = 0.95;
      const cc1 = new THREE.Mesh(coneLowGeo, coldPineMat);
      cc1.position.y = 2.6;
      const cc2 = new THREE.Mesh(coneMidGeo, snowMat);
      cc2.position.y = 3.9;
      const cc3 = new THREE.Mesh(coneTopGeo, snowMat);
      cc3.position.y = 5.05;
      coldGroup.add(cTrunk, cc1, cc2, cc3);
      coldGroup.scale.setScalar(0.85 + (i % 5) * 0.16);
      coldGroup.visible = false;

      const cityGroup = new THREE.Group();
      const floors = 8 + (i % 5) * 3.5;
      const tower = new THREE.Mesh(bldgGeo, buildingMats[i % buildingMats.length]);
      tower.scale.y = floors;
      tower.position.y = floors * 0.5;
      cityGroup.add(tower);

      for (let fy = 2.2; fy < floors - 1; fy += 2.6) {
        const winBand = new THREE.Mesh(winBandGeo, windowMat);
        winBand.position.y = fy;
        cityGroup.add(winBand);
      }
      cityGroup.visible = false;

      root.add(forestGroup, coldGroup, cityGroup);

      const z = this.spawnZ + (i / 48) * (this.recycleZ - this.spawnZ);
      const minXOffset = 8.8;
      const maxXOffset = 27;
      root.position.set(
        side * (minXOffset + Math.random() * (maxXOffset - minXOffset)),
        0,
        z
      );
      root.rotation.y = Math.random() * Math.PI * 2;

      scene.add(root);
      this.props.push({
        group: root,
        forestVariant: forestGroup,
        coldVariant: coldGroup,
        cityVariant: cityGroup,
        side,
        minXOffset,
        maxXOffset,
        isRoadsideNear: false,
      });
    }

    for (let i = 0; i < 22; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const root = new THREE.Group();

      const forestGroup = new THREE.Group();
      if (i % 3 === 0) {
        const rock = new THREE.Mesh(rockGeo, rockMat);
        rock.scale.set(1.1, 0.7, 0.95);
        rock.position.y = 0.35;
        forestGroup.add(rock);
      } else if (i % 3 === 1) {
        const bush = new THREE.Mesh(bushGeo, bushMat);
        bush.scale.set(1.1, 0.8, 1.0);
        bush.position.y = 0.45;
        forestGroup.add(bush);
      } else {
        for (let b = -1; b <= 1; b++) {
          const blade = new THREE.Mesh(grassGeo, grassMat);
          blade.position.set(b * 0.25, 0.38, (b % 2) * 0.15);
          blade.rotation.z = b * 0.18;
          forestGroup.add(blade);
        }
      }

      const coldGroup = new THREE.Group();
      if (i % 2 === 0) {
        const spire = new THREE.Mesh(iceSpireGeo, iceMat);
        spire.position.y = 1.1;
        const small = new THREE.Mesh(iceSpireGeo, iceMat);
        small.scale.set(0.65, 0.65, 0.65);
        small.position.set(0.45, 0.65, 0.2);
        coldGroup.add(spire, small);
      } else {
        const snowMound = new THREE.Mesh(rockGeo, snowMat);
        snowMound.scale.set(1.25, 0.65, 1.0);
        snowMound.position.y = 0.32;
        coldGroup.add(snowMound);
      }
      coldGroup.visible = false;

      const cityGroup = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.3;
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(0.45, 4.55, 0);
      const bulb = new THREE.Mesh(bulbGeo, lampGlowMat);
      bulb.position.set(0.85, 4.45, 0);
      cityGroup.add(pole, arm, bulb);
      cityGroup.visible = false;

      root.add(forestGroup, coldGroup, cityGroup);

      const z = this.spawnZ + (i / 22) * (this.recycleZ - this.spawnZ);
      const minXOffset = 7.4;
      const maxXOffset = 12.0;
      root.position.set(
        side * (minXOffset + Math.random() * (maxXOffset - minXOffset)),
        0,
        z
      );
      root.rotation.y = Math.random() * Math.PI * 2;

      scene.add(root);
      this.props.push({
        group: root,
        forestVariant: forestGroup,
        coldVariant: coldGroup,
        cityVariant: cityGroup,
        side,
        minXOffset,
        maxXOffset,
        isRoadsideNear: true,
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
