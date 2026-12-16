import * as THREE from 'three';
import { BiomeType, GAME_CONFIG } from './types';

interface RoadPalette {
  readonly road: THREE.Color;
  readonly shoulder: THREE.Color;
  readonly ground: THREE.Color;
  readonly centerLine: THREE.Color;
}

const ROAD_PALETTES: Record<BiomeType, RoadPalette> = {
  forest: {
    road: new THREE.Color(0x3b4048),
    shoulder: new THREE.Color(0x877459),
    ground: new THREE.Color(0x4b8740),
    centerLine: new THREE.Color(0xf4e285),
  },
  cold: {
    road: new THREE.Color(0x526170),
    shoulder: new THREE.Color(0xc5dae6),
    ground: new THREE.Color(0xdbeaf2),
    centerLine: new THREE.Color(0xf5fbff),
  },
  city: {
    road: new THREE.Color(0x282b33),
    shoulder: new THREE.Color(0x737b87),
    ground: new THREE.Color(0x505763),
    centerLine: new THREE.Color(0xffd166),
  },
};

/**
 * Pooled endless road with asphalt surface, shoulders, ground verges, and lane markings.
 * Supports smooth color transitions across Forest, Cold, and City biomes.
 */
export class Road {
  private readonly segments: THREE.Group[] = [];
  private readonly segmentLength = 22;
  private readonly segmentCount = 10;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly roadMat: THREE.MeshLambertMaterial;
  private readonly shoulderMat: THREE.MeshLambertMaterial;
  private readonly groundMat: THREE.MeshLambertMaterial;
  private readonly centerLineMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.roadMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3b4048 }));
    this.shoulderMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x877459 }));
    this.groundMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x4b8740 }));
    this.centerLineMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf4e285 }));
    const edgeLineMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xe6ebee }));

    const roadGeo = this.trackGeo(new THREE.PlaneGeometry(GAME_CONFIG.roadWidth, this.segmentLength));
    roadGeo.rotateX(-Math.PI / 2);

    const shoulderGeo = this.trackGeo(new THREE.PlaneGeometry(1.5, this.segmentLength));
    shoulderGeo.rotateX(-Math.PI / 2);

    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(140, this.segmentLength));
    groundGeo.rotateX(-Math.PI / 2);

    const edgeGeo = this.trackGeo(new THREE.PlaneGeometry(0.18, this.segmentLength));
    edgeGeo.rotateX(-Math.PI / 2);

    const dashGeo = this.trackGeo(new THREE.PlaneGeometry(0.16, 3.8));
    dashGeo.rotateX(-Math.PI / 2);

    const halfRoad = GAME_CONFIG.roadWidth / 2;

    for (let i = 0; i < this.segmentCount; i++) {
      const seg = new THREE.Group();

      const ground = new THREE.Mesh(groundGeo, this.groundMat);
      ground.position.y = -0.05;
      seg.add(ground);

      const leftShoulder = new THREE.Mesh(shoulderGeo, this.shoulderMat);
      leftShoulder.position.set(-halfRoad - 0.75, -0.02, 0);
      const rightShoulder = new THREE.Mesh(shoulderGeo, this.shoulderMat);
      rightShoulder.position.set(halfRoad + 0.75, -0.02, 0);
      seg.add(leftShoulder, rightShoulder);

      const asphalt = new THREE.Mesh(roadGeo, this.roadMat);
      asphalt.position.y = 0;
      seg.add(asphalt);

      const leftEdge = new THREE.Mesh(edgeGeo, edgeLineMat);
      leftEdge.position.set(-halfRoad + 0.35, 0.01, 0);
      const rightEdge = new THREE.Mesh(edgeGeo, edgeLineMat);
      rightEdge.position.set(halfRoad - 0.35, 0.01, 0);
      seg.add(leftEdge, rightEdge);

      for (let d = -1; d <= 1; d += 2) {
        for (let zOff = -this.segmentLength / 2 + 3; zOff < this.segmentLength / 2; zOff += 7.3) {
          const dash = new THREE.Mesh(dashGeo, this.centerLineMat);
          dash.position.set(d * 1.65, 0.012, zOff);
          seg.add(dash);
        }
      }

      seg.position.z = 12 - i * this.segmentLength;
      this.segments.push(seg);
      scene.add(seg);
    }
  }

  public updateBiome(biome: BiomeType, dt: number, instant = false): void {
    const palette = ROAD_PALETTES[biome];
    if (instant) {
      this.roadMat.color.copy(palette.road);
      this.shoulderMat.color.copy(palette.shoulder);
      this.groundMat.color.copy(palette.ground);
      this.centerLineMat.color.copy(palette.centerLine);
      return;
    }
    const alpha = Math.min(1, dt * 1.8);
    this.roadMat.color.lerp(palette.road, alpha);
    this.shoulderMat.color.lerp(palette.shoulder, alpha);
    this.groundMat.color.lerp(palette.ground, alpha);
    this.centerLineMat.color.lerp(palette.centerLine, alpha);
  }

  public update(distanceDelta: number): void {
    let minZ = Infinity;
    for (let i = 0; i < this.segments.length; i++) {
      this.segments[i].position.z += distanceDelta;
      if (this.segments[i].position.z < minZ) {
        minZ = this.segments[i].position.z;
      }
    }

    const recycleZ = this.segmentLength * 1.15;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (seg.position.z > recycleZ) {
        seg.position.z = minZ - this.segmentLength;
        minZ = seg.position.z;
      }
    }
  }

  public reset(): void {
    for (let i = 0; i < this.segments.length; i++) {
      this.segments[i].position.z = 12 - i * this.segmentLength;
    }
    this.updateBiome('forest', 0, true);
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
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
