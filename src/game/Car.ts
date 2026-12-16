import * as THREE from 'three';
import { AlienEffectType, GAME_CONFIG, getVehicleById, VehicleDefinition } from './types';

export type AirActionResult = 'jump' | 'drop' | 'none';

/**
 * Low-poly player vehicle (luxury cars & superbikes) with smooth steering,
 * jump + Spacebar fast-drop physics, high-speed flight mode, alien effect states,
 * twin color-matching blasters, and 3D AABB hitbox.
 */
export class Car {
  public readonly group = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;
  private readonly auraRing: THREE.Mesh;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly muzzleFlashes: THREE.Mesh[] = [];
  private readonly muzzleMats: THREE.MeshBasicMaterial[] = [];
  private readonly exhaustFlames: THREE.Mesh[] = [];
  private readonly flightWings: THREE.Mesh[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly boundingBox = new THREE.Box3();
  private readonly boxMin = new THREE.Vector3();
  private readonly boxMax = new THREE.Vector3();

  private vehicleDef: VehicleDefinition;
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private visualSteer = 0;
  private isGrounded = true;
  private flyingMode = false;
  private flightTargetY = 0;
  private dropOverrideTimer = 0;
  private muzzleTimer = 0;
  private bobTime = 0;

  private activeEffect: AlienEffectType | null = null;
  private effectTimer = 0;

  private halfWidth = 0.74;
  private halfLength = 1.58;
  private height = 1.25;

  private readonly baseLateralSpeed = 13.5;
  private readonly steerResponsiveness = 13;
  private readonly baseJumpVelocity = 14.4;
  private readonly gravity = 36;
  private readonly wheelRadius = 0.36;

  constructor(scene: THREE.Scene, initialVehicleId = 'cruiser') {
    this.vehicleDef = getVehicleById(initialVehicleId);

    const shadowGeo = new THREE.CircleGeometry(1.15, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x16211b,
      transparent: true,
      opacity: 0.34,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.set(0, 0.02, 0);

    const auraGeo = new THREE.RingGeometry(1.15, 1.48, 20);
    auraGeo.rotateX(-Math.PI / 2);
    this.auraMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.auraRing = new THREE.Mesh(auraGeo, this.auraMat);
    this.auraRing.position.set(0, 0.2, 0);
    this.auraRing.visible = false;

    this.group.add(this.shadowMesh);
    this.bodyGroup.add(this.auraRing);
    this.group.add(this.bodyGroup);
    scene.add(this.group);

    this.setVehicle(this.vehicleDef.id);
  }

  public setVehicle(vehicleId: string): void {
    this.vehicleDef = getVehicleById(vehicleId);
    this.clearModel();

    if (this.vehicleDef.category === 'bike') {
      this.halfWidth = 0.5;
      this.halfLength = 1.28;
      this.height = 1.25;
    } else {
      this.halfWidth = 0.74;
      this.halfLength = 1.58;
      this.height = 1.22;
    }

    switch (this.vehicleDef.id) {
      case 'street_moto':
        this.buildRealisticBike(0xe11d48, 0xf8fafc, 0x1e293b);
        break;
      case 'apex_gt':
        this.buildSupercar(0x1b9970, 0xd8f3dc, 0x1e252b);
        break;
      case 'veloce_bike':
        this.buildRealisticBike(0x2248a8, 0xf4c430, 0x1b2029);
        break;
      case 'imperial_sedan':
        this.buildLuxurySedan(0x1f2229, 0xd4af37);
        break;
      case 'phantom_bike':
        this.buildRealisticBike(0x18181b, 0xef4444, 0xf0f4f8);
        break;
      case 'sovereign_hyper':
        this.buildHypercar(0xe0a928, 0x1e2026);
        break;
      case 'cruiser':
      default:
        this.buildCruiser();
        break;
    }

    this.addWeaponsAndThrusters();
    this.updateBoundingBox();
  }

  public getVehicle(): VehicleDefinition {
    return this.vehicleDef;
  }

  /**
   * Spacebar smart action: jumps when grounded, or dives rapidly back to the road when in the air.
   */
  public handleSpaceAction(): AirActionResult {
    if (this.y > 0.2 || !this.isGrounded) {
      return this.slamDown() ? 'drop' : 'none';
    }
    return this.jumpUp() ? 'jump' : 'none';
  }

  public jumpUp(): boolean {
    this.dropOverrideTimer = 0;
    if (this.flyingMode) {
      if (this.y <= this.flightTargetY + 0.45) {
        this.vy = 11.2 + this.vehicleDef.jumpBonus * 0.5;
        this.isGrounded = false;
        return true;
      }
      return false;
    }
    if (!this.isGrounded) return false;
    this.isGrounded = false;
    this.vy = this.baseJumpVelocity + this.vehicleDef.jumpBonus;
    return true;
  }

  public slamDown(): boolean {
    if (this.y <= 0.08 && this.isGrounded) return false;
    this.dropOverrideTimer = 2.4;
    this.vy = -32;
    this.isGrounded = false;
    return true;
  }

  public isAirborne(): boolean {
    return this.y > 0.2 || !this.isGrounded;
  }

  public isFlying(): boolean {
    return this.flyingMode && this.dropOverrideTimer <= 0;
  }

  public applyAlienEffect(effect: AlienEffectType): void {
    this.activeEffect = effect;
    this.effectTimer = 2.8;
    if (effect === 'zero_g_float') {
      this.dropOverrideTimer = 0;
      this.vy = Math.max(this.vy, 7.5);
      this.isGrounded = false;
      this.auraMat.color.setHex(0xe879f9);
    } else if (effect === 'emp_slow') {
      this.auraMat.color.setHex(0x4ade80);
    } else {
      this.auraMat.color.setHex(0xf97316);
    }
    this.auraRing.visible = true;
  }

  public getActiveEffect(): { effect: AlienEffectType; remaining: number } | null {
    if (!this.activeEffect || this.effectTimer <= 0) return null;
    return { effect: this.activeEffect, remaining: this.effectTimer };
  }

  public getSpeedMultiplier(): number {
    if (this.activeEffect === 'emp_slow') return 0.72;
    if (this.activeEffect === 'hyper_surge') return 1.28;
    return 1.0;
  }

  public triggerMuzzleFlash(colorHex: number): void {
    this.muzzleTimer = 0.065;
    for (let i = 0; i < this.muzzleMats.length; i++) {
      this.muzzleMats[i].color.setHex(colorHex);
    }
    for (let i = 0; i < this.muzzleFlashes.length; i++) {
      this.muzzleFlashes[i].visible = true;
    }
  }

  public getMuzzleOffsets(): ReadonlyArray<readonly [number, number, number]> {
    if (this.vehicleDef.category === 'bike') {
      return [
        [this.x - 0.24, this.y + 0.85, -1.15],
        [this.x + 0.24, this.y + 0.85, -1.15],
      ];
    }
    return [
      [this.x - 0.54, this.y + 0.82, -1.85],
      [this.x + 0.54, this.y + 0.82, -1.85],
    ];
  }

  public update(
    steerInput: number,
    forwardSpeed: number,
    dt: number,
    allowFlight = true,
    isBoosting = false
  ): { landed: boolean; enteredFlight: boolean } {
    this.bobTime += dt * 4.5;

    if (this.effectTimer > 0) {
      this.effectTimer -= dt;
      this.auraRing.rotation.z += dt * 4;
      if (this.effectTimer <= 0) {
        this.activeEffect = null;
        this.auraRing.visible = false;
      }
    }

    if (this.dropOverrideTimer > 0) {
      this.dropOverrideTimer = Math.max(0, this.dropOverrideTimer - dt);
    }

    // Alien EMP slightly wobbles steering responsiveness
    const steerPenalty = this.activeEffect === 'emp_slow' ? 0.68 : 1.0;
    const empWobble = this.activeEffect === 'emp_slow' ? Math.sin(this.bobTime * 4.5) * 0.25 : 0;
    const maxLat = (this.baseLateralSpeed + this.vehicleDef.steerSpeedBonus) * steerPenalty;
    const targetVx = (steerInput + empWobble) * maxLat;

    const blend = 1 - Math.exp(-this.steerResponsiveness * dt);
    this.vx += (targetVx - this.vx) * blend;
    this.x += this.vx * dt;

    if (this.x < -GAME_CONFIG.carBoundaryX) {
      this.x = -GAME_CONFIG.carBoundaryX;
      if (this.vx < 0) this.vx = 0;
    } else if (this.x > GAME_CONFIG.carBoundaryX) {
      this.x = GAME_CONFIG.carBoundaryX;
      if (this.vx > 0) this.vx = 0;
    }

    const wasFlying = this.isFlying();
    const speedAllowsFlight = allowFlight && forwardSpeed >= GAME_CONFIG.flightSpeedThreshold;
    const zeroGActive = this.activeEffect === 'zero_g_float';
    this.flyingMode = speedAllowsFlight || zeroGActive;
    const activeHover =
      (speedAllowsFlight && this.dropOverrideTimer <= 0) || zeroGActive;
    const enteredFlight = !wasFlying && this.isFlying();

    if (activeHover) {
      const ratio = THREE.MathUtils.clamp(
        (forwardSpeed - GAME_CONFIG.flightSpeedThreshold) /
          (GAME_CONFIG.maxSpeed - GAME_CONFIG.flightSpeedThreshold),
        0,
        1
      );
      const baseHover = zeroGActive ? 2.4 : 2.65 + ratio * 1.45;
      this.flightTargetY = baseHover + Math.sin(this.bobTime) * 0.16;
    } else {
      this.flightTargetY = 0;
    }

    const showWings = this.flyingMode && this.dropOverrideTimer <= 0;
    const wingScale = showWings ? 1 : 0.01;
    for (let i = 0; i < this.flightWings.length; i++) {
      this.flightWings[i].visible = showWings;
      this.flightWings[i].scale.x += (wingScale - this.flightWings[i].scale.x) * Math.min(1, 10 * dt);
    }

    const showFlames = isBoosting || showWings || this.activeEffect === 'hyper_surge';
    const flamePulse = 0.85 + Math.sin(this.bobTime * 11) * 0.3;
    for (let i = 0; i < this.exhaustFlames.length; i++) {
      this.exhaustFlames[i].visible = showFlames;
      if (showFlames) {
        this.exhaustFlames[i].scale.set(1, flamePulse, 1);
      }
    }

    let landed = false;
    if (activeHover) {
      if (this.y > this.flightTargetY + 0.1 || this.vy > 0) {
        this.vy -= this.gravity * 0.72 * dt;
        this.y += this.vy * dt;
        if (this.y <= this.flightTargetY) {
          this.y = this.flightTargetY;
          this.vy = 0;
        }
      } else {
        this.y += (this.flightTargetY - this.y) * Math.min(1, 5 * dt);
        this.vy = 0;
      }
      this.isGrounded = false;
    } else if (!this.isGrounded || this.y > 0) {
      this.vy -= this.gravity * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.isGrounded = true;
        landed = true;
      }
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        for (let i = 0; i < this.muzzleFlashes.length; i++) {
          this.muzzleFlashes[i].visible = false;
        }
      }
    }

    this.group.position.x = this.x;
    this.bodyGroup.position.y = this.y;

    const shadowScaleFactor = Math.max(0.35, 1 - this.y * 0.13);
    const baseShadowW = this.vehicleDef.category === 'bike' ? 0.62 : 1.0;
    const baseShadowL = this.vehicleDef.category === 'bike' ? 1.05 : 1.35;
    this.shadowMesh.scale.set(
      baseShadowW * shadowScaleFactor,
      1,
      baseShadowL * shadowScaleFactor
    );
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.1,
      0.34 - this.y * 0.05
    );

    const targetSteer = this.vx / Math.max(1, maxLat);
    this.visualSteer += (targetSteer - this.visualSteer) * blend;
    this.bodyGroup.rotation.y = -this.visualSteer * 0.15;
    const leanFactor = this.vehicleDef.category === 'bike' || activeHover ? 0.28 : 0.045;
    this.bodyGroup.rotation.z = this.visualSteer * leanFactor;

    const targetPitch = activeHover
      ? THREE.MathUtils.clamp(this.vy * 0.015 + 0.04, -0.15, 0.2)
      : this.isGrounded
        ? 0
        : THREE.MathUtils.clamp(this.vy * 0.022, -0.24, 0.24);
    this.bodyGroup.rotation.x += (targetPitch - this.bodyGroup.rotation.x) * Math.min(1, 14 * dt);

    const spinFactor = this.isGrounded ? 1 : 0.35;
    const wheelDelta = (forwardSpeed * dt * spinFactor) / this.wheelRadius;
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].rotation.x -= wheelDelta;
    }

    this.updateBoundingBox();
    return { landed, enteredFlight };
  }

  public getX(): number {
    return this.x;
  }

  public getY(): number {
    return this.y;
  }

  public getBoundingBox(): THREE.Box3 {
    return this.boundingBox;
  }

  public reset(): void {
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.visualSteer = 0;
    this.isGrounded = true;
    this.flyingMode = false;
    this.flightTargetY = 0;
    this.dropOverrideTimer = 0;
    this.muzzleTimer = 0;
    this.bobTime = 0;
    this.activeEffect = null;
    this.effectTimer = 0;
    this.auraRing.visible = false;
    this.group.position.set(0, 0, 0);
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.rotation.set(0, 0, 0);
    for (let i = 0; i < this.muzzleFlashes.length; i++) {
      this.muzzleFlashes[i].visible = false;
    }
    for (let i = 0; i < this.flightWings.length; i++) {
      this.flightWings[i].visible = false;
    }
    for (let i = 0; i < this.exhaustFlames.length; i++) {
      this.exhaustFlames[i].visible = false;
    }
    this.updateBoundingBox();
  }

  public dispose(): void {
    this.clearModel();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.auraRing.geometry.dispose();
    this.auraMat.dispose();
  }

  private updateBoundingBox(): void {
    this.boxMin.set(this.x - this.halfWidth, this.y + 0.08, -this.halfLength);
    this.boxMax.set(this.x + this.halfWidth, this.y + this.height, this.halfLength);
    this.boundingBox.set(this.boxMin, this.boxMax);
  }

  private clearModel(): void {
    this.wheels.length = 0;
    this.muzzleFlashes.length = 0;
    this.muzzleMats.length = 0;
    this.exhaustFlames.length = 0;
    this.flightWings.length = 0;
    while (this.bodyGroup.children.length > 0) {
      const child = this.bodyGroup.children[0];
      this.bodyGroup.remove(child);
    }
    this.bodyGroup.add(this.auraRing);

    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    this.geometries.length = 0;
    this.materials.length = 0;
  }

  private addWeaponsAndThrusters(): void {
    const gunMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x353942, flatShading: true }));
    const wingMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x38bdf8, flatShading: true }));
    const thrusterMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));

    const isBike = this.vehicleDef.category === 'bike';
    const barrelX = isBike ? 0.24 : 0.54;
    const barrelY = isBike ? 0.85 : 0.82;
    const barrelZ = isBike ? -0.95 : -1.55;

    const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.55, 6));
    barrelGeo.rotateX(Math.PI / 2);
    const flashGeo = this.trackGeo(new THREE.ConeGeometry(0.18, 0.42, 6));
    flashGeo.rotateX(-Math.PI / 2);

    for (let side = -1; side <= 1; side += 2) {
      const barrel = new THREE.Mesh(barrelGeo, gunMat);
      barrel.position.set(side * barrelX, barrelY, barrelZ);
      this.bodyGroup.add(barrel);

      const flashMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      const flash = new THREE.Mesh(flashGeo, flashMat);
      flash.position.set(side * barrelX, barrelY, barrelZ - 0.4);
      flash.visible = false;
      this.muzzleMats.push(flashMat);
      this.muzzleFlashes.push(flash);
      this.bodyGroup.add(flash);
    }

    const wingGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.06, 0.72));
    const wingOffsetX = isBike ? 0.65 : 1.25;
    const wingY = isBike ? 0.62 : 0.45;
    for (let side = -1; side <= 1; side += 2) {
      const wing = new THREE.Mesh(wingGeo, wingMat);
      wing.position.set(side * wingOffsetX, wingY, 0.15);
      wing.rotation.y = side * -0.22;
      wing.visible = false;
      this.flightWings.push(wing);
      this.bodyGroup.add(wing);
    }

    const thrustGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.1, 8));
    const thrust = new THREE.Mesh(thrustGeo, thrusterMat);
    thrust.position.set(0, 0.18, 0.2);
    thrust.visible = false;
    this.flightWings.push(thrust);
    this.bodyGroup.add(thrust);

    // Rear exhaust boost / flight flame cones
    const flameGeo = this.trackGeo(new THREE.ConeGeometry(0.16, 0.72, 6));
    flameGeo.rotateX(Math.PI / 2);
    const flameMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const rearZ = isBike ? 1.15 : 2.02;
    const flameOffsets = isBike ? [0] : [-0.46, 0.46];
    for (let i = 0; i < flameOffsets.length; i++) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(flameOffsets[i], 0.36, rearZ);
      flame.visible = false;
      this.exhaustFlames.push(flame);
      this.bodyGroup.add(flame);
    }
  }

  private addFourWheels(rimColor: number, tireWidth = 0.28): void {
    const darkMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x202327, flatShading: true }));
    const rimMat = this.trackMat(new THREE.MeshLambertMaterial({ color: rimColor, flatShading: true }));

    const tireGeo = this.trackGeo(
      new THREE.CylinderGeometry(this.wheelRadius, this.wheelRadius, tireWidth, 12)
    );
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, tireWidth + 0.02, 8));
    hubGeo.rotateZ(Math.PI / 2);

    const coords: ReadonlyArray<readonly [number, number]> = [
      [-0.86, -1.12],
      [0.86, -1.12],
      [-0.86, 1.12],
      [0.86, 1.12],
    ];

    for (let i = 0; i < coords.length; i++) {
      const [wx, wz] = coords[i];
      const wheel = new THREE.Mesh(tireGeo, darkMat);
      wheel.position.set(wx, this.wheelRadius, wz);
      wheel.add(new THREE.Mesh(hubGeo, rimMat));
      this.wheels.push(wheel);
      this.bodyGroup.add(wheel);
    }
  }

  private addHeadAndTailLights(yPos: number, frontZ: number, rearZ: number, xOffset = 0.56): void {
    const headlightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfff5c0 }));
    const taillightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
    const lightGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.08));

    const fl = new THREE.Mesh(lightGeo, headlightMat);
    fl.position.set(-xOffset, yPos, frontZ);
    const fr = new THREE.Mesh(lightGeo, headlightMat);
    fr.position.set(xOffset, yPos, frontZ);

    const rl = new THREE.Mesh(lightGeo, taillightMat);
    rl.position.set(-xOffset, yPos + 0.04, rearZ);
    const rr = new THREE.Mesh(lightGeo, taillightMat);
    rr.position.set(xOffset, yPos + 0.04, rearZ);

    this.bodyGroup.add(fl, fr, rl, rr);
  }

  private buildCruiser(): void {
    const bodyMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xd94f34, flatShading: true }));
    const roofMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xf4efe6, flatShading: true }));
    const glassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x263847, flatShading: true }));
    const bumperMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x3b4046, flatShading: true }));
    const darkMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x24272b, flatShading: true }));

    const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.76, 0.62, 3.65)), bodyMat);
    chassis.position.set(0, 0.56, 0);

    const bumperGeo = this.trackGeo(new THREE.BoxGeometry(1.82, 0.22, 0.24));
    const frontBumper = new THREE.Mesh(bumperGeo, bumperMat);
    frontBumper.position.set(0, 0.34, -1.84);
    const rearBumper = new THREE.Mesh(bumperGeo, bumperMat);
    rearBumper.position.set(0, 0.34, 1.84);

    const cabin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.48, 0.56, 2.05)), roofMat);
    cabin.position.set(0, 1.12, 0.22);

    const windshield = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.34, 0.42, 2.1)), glassMat);
    windshield.position.set(0, 1.11, 0.22);

    const sideGlass = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.52, 0.38, 1.72)), glassMat);
    sideGlass.position.set(0, 1.12, 0.22);

    const rack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.16, 0.08, 1.3)), bumperMat);
    rack.position.set(0, 1.43, 0.25);

    const spareGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10));
    spareGeo.rotateX(Math.PI / 2);
    const spareTire = new THREE.Mesh(spareGeo, darkMat);
    spareTire.position.set(0, 0.72, 1.9);

    this.bodyGroup.add(chassis, frontBumper, rearBumper, cabin, windshield, sideGlass, rack, spareTire);
    this.addHeadAndTailLights(0.58, -1.84, 1.84);
    this.addFourWheels(0xcfd6dc);
  }

  private buildSupercar(bodyColor: number, accentColor: number, trimColor: number): void {
    const bodyMat = this.trackMat(new THREE.MeshLambertMaterial({ color: bodyColor, flatShading: true }));
    const accentMat = this.trackMat(new THREE.MeshLambertMaterial({ color: accentColor, flatShading: true }));
    const trimMat = this.trackMat(new THREE.MeshLambertMaterial({ color: trimColor, flatShading: true }));
    const glassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1b2631, flatShading: true }));

    const base = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.86, 0.46, 3.8)), bodyMat);
    base.position.set(0, 0.44, 0);

    const nose = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.66, 0.28, 0.9)), bodyMat);
    nose.position.set(0, 0.4, -1.55);
    nose.rotation.x = 0.14;

    const cabin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.38, 0.42, 1.75)), glassMat);
    cabin.position.set(0, 0.84, 0.08);

    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.26, 0.1, 1.2)), bodyMat);
    roof.position.set(0, 1.06, 0.14);

    const stripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.03, 3.6)), accentMat);
    stripe.position.set(0, 0.68, 0);

    const wingBlade = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.86, 0.07, 0.36)), trimMat);
    wingBlade.position.set(0, 0.96, 1.72);
    const wingStrutGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.32, 0.18));
    const strutL = new THREE.Mesh(wingStrutGeo, trimMat);
    strutL.position.set(-0.48, 0.8, 1.72);
    const strutR = new THREE.Mesh(wingStrutGeo, trimMat);
    strutR.position.set(0.48, 0.8, 1.72);

    this.bodyGroup.add(base, nose, cabin, roof, stripe, wingBlade, strutL, strutR);
    this.addHeadAndTailLights(0.48, -1.91, 1.91, 0.62);
    this.addFourWheels(0xe5e9ec, 0.32);
  }

  private buildLuxurySedan(bodyColor: number, goldColor: number): void {
    const bodyMat = this.trackMat(new THREE.MeshLambertMaterial({ color: bodyColor, flatShading: true }));
    const goldMat = this.trackMat(new THREE.MeshLambertMaterial({ color: goldColor, flatShading: true }));
    const glassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e2833, flatShading: true }));

    const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.84, 0.56, 4.05)), bodyMat);
    chassis.position.set(0, 0.5, 0);

    const cabin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.5, 0.48, 2.15)), glassMat);
    cabin.position.set(0, 0.98, 0.12);

    const roof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.42, 0.12, 1.7)), bodyMat);
    roof.position.set(0, 1.22, 0.14);

    const goldTrim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.88, 0.08, 3.85)), goldMat);
    goldTrim.position.set(0, 0.44, 0);

    const grille = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.76, 0.3, 0.08)), goldMat);
    grille.position.set(0, 0.48, -2.03);

    this.bodyGroup.add(chassis, cabin, roof, goldTrim, grille);
    this.addHeadAndTailLights(0.52, -2.03, 2.03, 0.62);
    this.addFourWheels(goldColor, 0.28);
  }

  private buildHypercar(bodyColor: number, carbonColor: number): void {
    const bodyMat = this.trackMat(new THREE.MeshLambertMaterial({ color: bodyColor, flatShading: true }));
    const carbonMat = this.trackMat(new THREE.MeshLambertMaterial({ color: carbonColor, flatShading: true }));
    const glassMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x16222c, flatShading: true }));

    const floor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.96, 0.22, 3.95)), carbonMat);
    floor.position.set(0, 0.3, 0);

    const shell = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.84, 0.36, 3.7)), bodyMat);
    shell.position.set(0, 0.54, 0.05);

    const canopy = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 0.38, 1.6)), glassMat);
    canopy.position.set(0, 0.86, 0.02);

    const wing = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.96, 0.08, 0.42)), carbonMat);
    wing.position.set(0, 1.02, 1.76);

    const fin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.36, 1.0)), bodyMat);
    fin.position.set(0, 0.94, 1.2);

    this.bodyGroup.add(floor, shell, canopy, wing, fin);
    this.addHeadAndTailLights(0.5, -1.86, 1.9, 0.64);
    this.addFourWheels(bodyColor, 0.34);
  }

  private buildRealisticBike(primaryColor: number, accentColor: number, riderHelmetColor: number): void {
    const fairingMat = this.trackMat(
      new THREE.MeshPhongMaterial({ color: primaryColor, shininess: 85, specular: 0x555555 })
    );
    const accentMat = this.trackMat(
      new THREE.MeshPhongMaterial({ color: accentColor, shininess: 90, specular: 0x777777 })
    );
    const metalMat = this.trackMat(
      new THREE.MeshPhongMaterial({ color: 0x94a3b8, shininess: 110, specular: 0xffffff })
    );
    const engineMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x334155, flatShading: true }));
    const rubberMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x141619 }));
    const seatMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1e2024 }));
    const suitMat = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x1b1f26, flatShading: true }));
    const helmetMat = this.trackMat(
      new THREE.MeshPhongMaterial({ color: riderHelmetColor, shininess: 100, specular: 0xffffff })
    );
    const visorMat = this.trackMat(
      new THREE.MeshPhongMaterial({ color: 0x0f172a, shininess: 120, specular: 0x93c5fd, transparent: true, opacity: 0.85 })
    );
    const headlightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8d6 }));
    const taillightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xff2a3c }));

    // Realistic rounded sportbike tires (Torus) + alloy spoke hubs + brake discs
    const tireGeo = this.trackGeo(new THREE.TorusGeometry(0.28, 0.095, 10, 18));
    tireGeo.rotateY(Math.PI / 2);
    const rimGeo = this.trackGeo(new THREE.TorusGeometry(0.2, 0.025, 6, 16));
    rimGeo.rotateY(Math.PI / 2);
    const hubGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 10));
    hubGeo.rotateZ(Math.PI / 2);
    const discGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 14));
    discGeo.rotateZ(Math.PI / 2);
    const spokeGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.36, 0.025));

    const buildWheel = (zPos: number, isRear: boolean): THREE.Mesh => {
      const wheel = new THREE.Mesh(tireGeo, rubberMat);
      wheel.position.set(0, 0.375, zPos);
      if (isRear) wheel.scale.set(1.35, 1.02, 1.02);

      const rim = new THREE.Mesh(rimGeo, accentMat);
      const hub = new THREE.Mesh(hubGeo, metalMat);
      const disc = new THREE.Mesh(discGeo, metalMat);
      disc.position.x = 0.09;

      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(spokeGeo, metalMat);
        spoke.rotation.x = (s / 3) * Math.PI;
        wheel.add(spoke);
      }
      wheel.add(rim, hub, disc);
      return wheel;
    };

    const frontWheel = buildWheel(-0.98, false);
    const rearWheel = buildWheel(0.95, true);
    this.wheels.push(frontWheel, rearWheel);
    this.bodyGroup.add(frontWheel, rearWheel);

    // Twin telescopic front forks at realistic 24-deg rake angle
    const forkGeo = this.trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.82, 8));
    for (let side = -1; side <= 1; side += 2) {
      const fork = new THREE.Mesh(forkGeo, metalMat);
      fork.position.set(side * 0.13, 0.72, -0.78);
      fork.rotation.x = 0.42;
      this.bodyGroup.add(fork);
    }

    // Front mudguard fender
    const fender = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.22, 0.06, 0.42)), fairingMat);
    fender.position.set(0, 0.72, -0.98);
    fender.rotation.x = -0.3;

    // Rear swingarm + mono-shock
    const swingGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.08, 0.72));
    for (let side = -1; side <= 1; side += 2) {
      const arm = new THREE.Mesh(swingGeo, metalMat);
      arm.position.set(side * 0.14, 0.42, 0.62);
      arm.rotation.x = -0.18;
      this.bodyGroup.add(arm);
    }

    // Exposed engine block & crankcase
    const engineBlock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.36, 0.56)), engineMat);
    engineBlock.position.set(0, 0.52, -0.08);
    const sump = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.4, 8)), metalMat);
    sump.rotateZ(Math.PI / 2);
    sump.position.set(0, 0.44, -0.05);

    // Sculpted side fairings & belly pan
    const lowerCowl = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.34, 1.05)), fairingMat);
    lowerCowl.position.set(0, 0.56, -0.25);

    // Sculpted fuel tank
    const tank = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.26, 10, 8)), fairingMat);
    tank.scale.set(0.95, 0.75, 1.45);
    tank.position.set(0, 0.9, -0.26);

    // Stepped rider seat & sleek upward-swept tail section
    const seat = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 0.1, 0.56)), seatMat);
    seat.position.set(0, 0.84, 0.28);

    const tail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.34, 0.18, 0.62)), fairingMat);
    tail.position.set(0, 0.92, 0.72);
    tail.rotation.x = -0.28;

    // Front aero nose & clear bubble windscreen
    const nose = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.28, 0.58)), fairingMat);
    nose.position.set(0, 0.88, -0.78);
    nose.rotation.x = 0.25;

    const windscreen = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.38, 8)), visorMat);
    windscreen.position.set(0, 1.08, -0.68);
    windscreen.rotation.x = 0.72;

    // Clip-on handlebars, grips, and side mirrors
    const bar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.74, 8)), metalMat);
    bar.rotateZ(Math.PI / 2);
    bar.position.set(0, 1.0, -0.56);

    const mirrorGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 0.06, 0.05));
    for (let side = -1; side <= 1; side += 2) {
      const mirror = new THREE.Mesh(mirrorGeo, seatMat);
      mirror.position.set(side * 0.36, 1.12, -0.68);
      this.bodyGroup.add(mirror);
    }

    // Twin angled chrome sport exhausts
    const exhaustGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.058, 0.68, 8));
    exhaustGeo.rotateX(Math.PI / 2);
    for (let side = -1; side <= 1; side += 2) {
      const pipe = new THREE.Mesh(exhaustGeo, metalMat);
      pipe.position.set(side * 0.21, 0.54, 0.72);
      pipe.rotation.x = -0.32;
      this.bodyGroup.add(pipe);
    }

    // Realistic LED headlights & tail light
    const headlight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.09, 0.08)), headlightMat);
    headlight.position.set(0, 0.88, -1.07);
    const taillight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.22, 0.07, 0.06)), taillightMat);
    taillight.position.set(0, 1.0, 1.0);

    // Articulated Sport Rider (tucked torso, legs, arms, rounded visor helmet)
    const riderPelvis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.3, 0.18, 0.28)), suitMat);
    riderPelvis.position.set(0, 0.94, 0.24);

    const riderTorso = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.17, 0.15, 0.52, 8)), suitMat);
    riderTorso.position.set(0, 1.18, 0.02);
    riderTorso.rotation.x = -0.78;

    const riderBackStripe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.42, 0.06)), accentMat);
    riderBackStripe.position.set(0, 1.24, 0.14);
    riderBackStripe.rotation.x = -0.78;

    const armGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.05, 0.48, 6));
    const thighGeo = this.trackGeo(new THREE.CylinderGeometry(0.075, 0.06, 0.42, 6));
    const shinGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.048, 0.4, 6));

    for (let side = -1; side <= 1; side += 2) {
      const arm = new THREE.Mesh(armGeo, suitMat);
      arm.position.set(side * 0.24, 1.14, -0.32);
      arm.rotation.x = 1.05;
      arm.rotation.z = side * -0.18;

      const thigh = new THREE.Mesh(thighGeo, suitMat);
      thigh.position.set(side * 0.19, 0.82, 0.04);
      thigh.rotation.x = 1.15;

      const shin = new THREE.Mesh(shinGeo, suitMat);
      shin.position.set(side * 0.19, 0.56, 0.08);
      shin.rotation.x = -0.25;

      this.bodyGroup.add(arm, thigh, shin);
    }

    const helmet = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.175, 12, 10)), helmetMat);
    helmet.scale.set(0.95, 1.0, 1.12);
    helmet.position.set(0, 1.38, -0.22);

    const helmetVisor = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.16, 10, 8)), visorMat);
    helmetVisor.scale.set(0.98, 0.58, 0.9);
    helmetVisor.position.set(0, 1.37, -0.28);

    this.bodyGroup.add(
      fender,
      engineBlock,
      sump,
      lowerCowl,
      tank,
      seat,
      tail,
      nose,
      windscreen,
      bar,
      headlight,
      taillight,
      riderPelvis,
      riderTorso,
      riderBackStripe,
      helmet,
      helmetVisor
    );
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
