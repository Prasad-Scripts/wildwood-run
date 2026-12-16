import * as THREE from 'three';
import { BiomeType, getBiomeLabel } from './types';

interface FloatingPopup {
  readonly sprite: THREE.Sprite;
  age: number;
  active: boolean;
}

/**
 * Real-world 3D diegetic UI rendered inside the Three.js scene:
 * 1. 3D Overhead Highway Arch Signboard that scrolls down the road on each level/biome change.
 * 2. 3D Speed/Boost Gauge Arc floating behind the vehicle in world space.
 * 3. Pooled 3D floating hologram popups (+10, +25, +40, +50) at impact/pass positions.
 */
export class WorldUI {
  private readonly gantryGroup = new THREE.Group();
  private readonly signCanvas: HTMLCanvasElement;
  private readonly signCtx: CanvasRenderingContext2D | null;
  private readonly signTexture: THREE.CanvasTexture;
  private readonly signMat: THREE.MeshBasicMaterial;
  private gantryActive = false;

  private readonly gaugeGroup = new THREE.Group();
  private readonly gaugeBars: THREE.Mesh[] = [];
  private readonly gaugeMats: THREE.MeshBasicMaterial[] = [];

  private readonly popups: FloatingPopup[] = [];
  private readonly popupTextures = new Map<number, THREE.CanvasTexture>();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly popupDuration = 0.75;

  constructor(scene: THREE.Scene) {
    this.signCanvas = document.createElement('canvas');
    this.signCanvas.width = 512;
    this.signCanvas.height = 128;
    this.signCtx = this.signCanvas.getContext('2d');
    this.signTexture = new THREE.CanvasTexture(this.signCanvas);
    this.signTexture.colorSpace = THREE.SRGBColorSpace;
    this.signMat = this.trackMat(
      new THREE.MeshBasicMaterial({ map: this.signTexture, side: THREE.DoubleSide })
    );

    this.buildOverheadGantry(scene);
    this.buildDiegeticSpeedGauge(scene);
    this.buildPopupPool(scene);
  }

  public showLevelSign(level: number, biome: BiomeType): void {
    this.drawSignCanvas(level, biome);
    this.gantryGroup.position.set(0, 0, -162);
    this.gantryGroup.visible = true;
    this.gantryActive = true;
  }

  public spawnScorePopup(amount: number, x: number, y: number, z: number): void {
    const tex = this.popupTextures.get(amount) ?? this.popupTextures.get(10);
    if (!tex) return;

    for (let i = 0; i < this.popups.length; i++) {
      const p = this.popups[i];
      if (!p.active) {
        p.active = true;
        p.age = 0;
        p.sprite.material.map = tex;
        p.sprite.material.opacity = 1;
        p.sprite.position.set(x, y + 1.2, z);
        p.sprite.scale.set(2.2, 1.1, 1);
        p.sprite.visible = true;
        return;
      }
    }
  }

  public update(
    distanceDelta: number,
    carX: number,
    carY: number,
    speedRatio: number,
    isBoosting: boolean,
    showGauge: boolean,
    dt: number
  ): void {
    // 3D Overhead Highway Sign scrolls toward the player so you drive right underneath it
    if (this.gantryActive) {
      this.gantryGroup.position.z += distanceDelta;
      if (this.gantryGroup.position.z > 14) {
        this.gantryActive = false;
        this.gantryGroup.visible = false;
      }
    }

    // 3D Diegetic curved speed gauge behind rear bumper
    this.gaugeGroup.visible = showGauge;
    if (showGauge) {
      this.gaugeGroup.position.set(carX, carY + 0.16, 2.35);
      const activeBars = Math.max(1, Math.round(speedRatio * this.gaugeBars.length));
      for (let i = 0; i < this.gaugeBars.length; i++) {
        const lit = i < activeBars;
        const bar = this.gaugeBars[i];
        const mat = this.gaugeMats[i];
        if (lit) {
          if (isBoosting) {
            mat.color.setHex(0xfacc15);
          } else if (i >= 5) {
            mat.color.setHex(0x38bdf8);
          } else {
            mat.color.setHex(0x4ade80);
          }
          mat.opacity = 0.92;
          bar.scale.y = 1.25;
        } else {
          mat.color.setHex(0x1f2937);
          mat.opacity = 0.4;
          bar.scale.y = 0.7;
        }
      }
    }

    // 3D Floating score popups
    for (let i = 0; i < this.popups.length; i++) {
      const p = this.popups[i];
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / this.popupDuration;
      if (t >= 1) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.sprite.position.y += dt * 3.4;
      p.sprite.position.z += distanceDelta * 0.35;
      p.sprite.material.opacity = 1 - t * t;
      const s = 1 + t * 0.25;
      p.sprite.scale.set(2.2 * s, 1.1 * s, 1);
    }
  }

  public reset(): void {
    this.gantryActive = false;
    this.gantryGroup.visible = false;
    this.gaugeGroup.visible = false;
    for (let i = 0; i < this.popups.length; i++) {
      this.popups[i].active = false;
      this.popups[i].sprite.visible = false;
    }
  }

  public dispose(): void {
    this.signTexture.dispose();
    this.popupTextures.forEach((tex) => tex.dispose());
    this.popupTextures.clear();
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }

  private buildOverheadGantry(scene: THREE.Scene): void {
    const steelMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x475569, flatShading: true }));
    const frameMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e293b, flatShading: true }));

    const pillarGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.28, 7.8, 6));
    const beamGeo = this.trackGeo(new THREE.BoxGeometry(13.6, 0.3, 0.3));
    const boardBackGeo = this.trackGeo(new THREE.BoxGeometry(9.2, 2.35, 0.22));
    const boardFaceGeo = this.trackGeo(new THREE.PlaneGeometry(8.9, 2.15));

    const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
    leftPillar.position.set(-6.5, 3.9, 0);
    const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
    rightPillar.position.set(6.5, 3.9, 0);

    const beam = new THREE.Mesh(beamGeo, steelMat);
    beam.position.set(0, 7.6, 0);

    const backing = new THREE.Mesh(boardBackGeo, frameMat);
    backing.position.set(0, 6.7, 0);

    const frontFace = new THREE.Mesh(boardFaceGeo, this.signMat);
    frontFace.position.set(0, 6.7, 0.13);

    this.gantryGroup.add(leftPillar, rightPillar, beam, backing, frontFace);
    this.gantryGroup.visible = false;
    scene.add(this.gantryGroup);
  }

  private buildDiegeticSpeedGauge(scene: THREE.Scene): void {
    const barGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.14));
    const count = 7;

    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * 2 - 1; // -1 to +1
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x4ade80,
          transparent: true,
          opacity: 0.85,
        })
      );
      const bar = new THREE.Mesh(barGeo, mat);
      bar.position.set(t * 1.05, 0, Math.abs(t) * -0.18);
      bar.rotation.y = t * -0.25;
      this.gaugeBars.push(bar);
      this.gaugeMats.push(mat);
      this.gaugeGroup.add(bar);
    }

    this.gaugeGroup.visible = false;
    scene.add(this.gaugeGroup);
  }

  private buildPopupPool(scene: THREE.Scene): void {
    const values: ReadonlyArray<readonly [number, string]> = [
      [10, '#86efac'],
      [25, '#fde047'],
      [40, '#f472b6'],
      [50, '#7dd3fc'],
    ];

    for (let i = 0; i < values.length; i++) {
      const [val, color] = values[i];
      this.popupTextures.set(val, this.createPopupTexture(`+${val}`, color));
    }

    const defaultTex = this.popupTextures.get(10)!;
    for (let i = 0; i < 10; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: defaultTex,
          transparent: true,
          depthTest: false,
        })
      );
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this.popups.push({
        sprite,
        age: 0,
        active: false,
      });
    }
  }

  private createPopupTexture(text: string, color: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 128);
      ctx.font = 'bold 64px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(12, 20, 16, 0.85)';
      ctx.strokeText(text, 128, 64);
      ctx.fillStyle = color;
      ctx.fillText(text, 128, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private drawSignCanvas(level: number, biome: BiomeType): void {
    const ctx = this.signCtx;
    if (!ctx) return;

    const bg = biome === 'forest' ? '#14532d' : biome === 'cold' ? '#0c4a6e' : '#1e1b4b';
    const accent = biome === 'forest' ? '#86efac' : biome === 'cold' ? '#bae6fd' : '#fde047';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`LEVEL ${level} · ${getBiomeLabel(biome)}`, 256, 52);

    ctx.fillStyle = accent;
    ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    ctx.fillText('DRIVE · FLY · DEFEND', 256, 94);

    this.signTexture.needsUpdate = true;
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
