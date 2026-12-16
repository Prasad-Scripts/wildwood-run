import * as THREE from 'three';
import { CAMERA_ANGLES, CameraAngle } from './types';

interface CameraPreset {
  readonly camZ: number;
  readonly camY: number;
  readonly lookZ: number;
  readonly lookY: number;
  readonly camXFollow: number;
  readonly lookXFollow: number;
  readonly fovOffset: number;
}

const CAMERA_PRESETS: Record<CameraAngle, CameraPreset> = {
  chase: {
    camZ: 8.4,
    camY: 4.3,
    lookZ: -16,
    lookY: 1.2,
    camXFollow: 0.52,
    lookXFollow: 0.34,
    fovOffset: 0,
  },
  close: {
    camZ: 5.4,
    camY: 2.45,
    lookZ: -18,
    lookY: 1.05,
    camXFollow: 0.78,
    lookXFollow: 0.56,
    fovOffset: 4,
  },
  cockpit: {
    camZ: -0.35,
    camY: 1.56,
    lookZ: -26,
    lookY: 1.05,
    camXFollow: 1.0,
    lookXFollow: 0.94,
    fovOffset: 8,
  },
  aerial: {
    camZ: 12.6,
    camY: 8.8,
    lookZ: -18,
    lookY: 0.8,
    camXFollow: 0.4,
    lookXFollow: 0.25,
    fovOffset: -2,
  },
};

/**
 * Multi-angle third/first-person camera with smooth transitions,
 * speed-reactive FOV, altitude tracking, and 3D menu showcase orbit.
 */
export class GameCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly targetLookAt = new THREE.Vector3(0, 1.2, -16);
  private angle: CameraAngle = 'chase';
  private aspectScaleZ = 0;
  private aspectScaleY = 0;
  private baseFov = 56;

  constructor(aspect: number, initialAngle: CameraAngle = 'chase') {
    this.angle = initialAngle;
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 240);
    this.adjustForAspect(aspect);
    this.snapToAngle();
  }

  public setAngle(angle: CameraAngle): void {
    this.angle = angle;
  }

  public getAngle(): CameraAngle {
    return this.angle;
  }

  public cycleAngle(): CameraAngle {
    const idx = CAMERA_ANGLES.indexOf(this.angle);
    this.angle = CAMERA_ANGLES[(idx + 1) % CAMERA_ANGLES.length];
    return this.angle;
  }

  public resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    this.adjustForAspect(aspect);
    this.camera.updateProjectionMatrix();
  }

  public updateMenuShowcase(elapsedSeconds: number, dt: number): void {
    const smooth = 1 - Math.exp(-3.5 * dt);
    const orbitX = Math.sin(elapsedSeconds * 0.45) * 4.8;
    const orbitZ = 6.2 + Math.cos(elapsedSeconds * 0.45) * 1.4;
    const orbitY = 2.6 + Math.sin(elapsedSeconds * 0.7) * 0.35;

    this.camera.position.x += (orbitX - this.camera.position.x) * smooth;
    this.camera.position.y += (orbitY - this.camera.position.y) * smooth;
    this.camera.position.z += (orbitZ - this.camera.position.z) * smooth;

    this.targetLookAt.x += (0 - this.targetLookAt.x) * smooth;
    this.targetLookAt.y += (0.85 - this.targetLookAt.y) * smooth;
    this.targetLookAt.z += (-1.5 - this.targetLookAt.z) * smooth;

    if (Math.abs(this.camera.fov - this.baseFov) > 0.05) {
      this.camera.fov += (this.baseFov - this.camera.fov) * smooth;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.targetLookAt);
  }

  public update(carX: number, carY: number, speedRatio: number, dt: number): void {
    const preset = CAMERA_PRESETS[this.angle];
    const smooth = 1 - Math.exp(-(this.angle === 'cockpit' ? 14 : 7.5) * dt);

    const isCockpit = this.angle === 'cockpit';
    const extraZ = isCockpit ? 0 : this.aspectScaleZ;
    const extraY = isCockpit ? 0 : this.aspectScaleY;

    const targetCamX = carX * preset.camXFollow;
    const targetCamY = preset.camY + extraY + carY * (isCockpit ? 0.98 : 0.74);
    const targetCamZ = preset.camZ + extraZ;

    const targetLookX = carX * preset.lookXFollow;
    const targetLookY = preset.lookY + carY * (isCockpit ? 0.92 : 0.65);

    this.camera.position.x += (targetCamX - this.camera.position.x) * smooth;
    this.camera.position.y += (targetCamY - this.camera.position.y) * smooth;
    this.camera.position.z += (targetCamZ - this.camera.position.z) * smooth;

    this.targetLookAt.x += (targetLookX - this.targetLookAt.x) * smooth;
    this.targetLookAt.y += (targetLookY - this.targetLookAt.y) * smooth;
    this.targetLookAt.z += (preset.lookZ - this.targetLookAt.z) * smooth;

    const targetFov =
      this.baseFov + preset.fovOffset + Math.max(0, Math.min(1, speedRatio)) * 7;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * smooth;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.targetLookAt);
  }

  public reset(): void {
    this.snapToAngle();
  }

  private snapToAngle(): void {
    const preset = CAMERA_PRESETS[this.angle];
    const isCockpit = this.angle === 'cockpit';
    this.camera.fov = this.baseFov + preset.fovOffset;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      0,
      preset.camY + (isCockpit ? 0 : this.aspectScaleY),
      preset.camZ + (isCockpit ? 0 : this.aspectScaleZ)
    );
    this.targetLookAt.set(0, preset.lookY, preset.lookZ);
    this.camera.lookAt(this.targetLookAt);
  }

  private adjustForAspect(aspect: number): void {
    if (aspect < 0.85) {
      this.baseFov = 64;
      this.aspectScaleZ = 1.2;
      this.aspectScaleY = 0.5;
    } else if (aspect < 1.2) {
      this.baseFov = 60;
      this.aspectScaleZ = 0.5;
      this.aspectScaleY = 0.2;
    } else {
      this.baseFov = 56;
      this.aspectScaleZ = 0;
      this.aspectScaleY = 0;
    }
  }
}
