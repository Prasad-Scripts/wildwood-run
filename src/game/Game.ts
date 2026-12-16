import * as THREE from 'three';
import { Controls } from '../controls/Controls';
import { Storage } from '../storage/Storage';
import { GameOverUI } from '../ui/GameOver';
import { HUD } from '../ui/HUD';
import { MenuUI } from '../ui/Menu';
import { PauseUI } from '../ui/Pause';
import { AudioManager } from './Audio';
import { GameCamera } from './Camera';
import { Car } from './Car';
import { CollisionDetector } from './Collision';
import { EnemyManager } from './Enemy';
import { Environment } from './Environment';
import { LevelManager } from './LevelManager';
import { ObstacleManager } from './Obstacle';
import { Road } from './Road';
import { ScoreManager } from './Score';
import { GAME_CONFIG, GameState, getBiomeForLevel } from './types';
import { WeaponManager } from './Weapon';
import { WorldUI } from './WorldUI';

/**
 * Main game coordinator managing Three.js rendering, game states, loop lifecycle,
 * combat, speed boost, flight & Spacebar drop-down, alien effects, dynamic biomes, and 3D WorldUI.
 */
export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly gameCamera: GameCamera;
  private readonly road: Road;
  private readonly environment: Environment;
  private readonly car: Car;
  private readonly obstacles: ObstacleManager;
  private readonly enemies: EnemyManager;
  private readonly weapons: WeaponManager;
  private readonly worldUI: WorldUI;
  private readonly scoreManager: ScoreManager;
  private readonly levelManager: LevelManager;
  private readonly controls: Controls;
  private readonly audio: AudioManager;

  private readonly menuUI: MenuUI;
  private readonly hud: HUD;
  private readonly pauseUI: PauseUI;
  private readonly gameOverUI: GameOverUI;

  private state: GameState = GameState.MENU;
  private baseRunSpeed: number = GAME_CONFIG.baseSpeed;
  private currentEffectiveSpeed: number = GAME_CONFIG.baseSpeed;
  private totalDistance = 0;
  private menuElapsed = 0;

  private rafId: number | null = null;
  private lastTimestamp = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x9fd8e8, 55, 185);

    this.setupLights();

    const savedVehicleId = this.getValidSelectedVehicleId();
    const savedCameraAngle = Storage.getCameraAngle();
    this.gameCamera = new GameCamera(
      window.innerWidth / Math.max(1, window.innerHeight),
      savedCameraAngle
    );
    this.road = new Road(this.scene);
    this.environment = new Environment(this.scene);
    this.car = new Car(this.scene, savedVehicleId);
    this.obstacles = new ObstacleManager(this.scene);
    this.enemies = new EnemyManager(this.scene);
    this.weapons = new WeaponManager(this.scene);
    this.worldUI = new WorldUI(this.scene);
    this.audio = new AudioManager();

    this.hud = new HUD({
      onPause: () => {
        this.audio.playClick();
        this.pause();
      },
      onToggleMute: () => this.toggleMute(),
      onCycleCamera: () => this.cycleCameraAngle(),
      onSpaceAction: () => this.handleSpaceAction(),
      onFireChange: (active) => this.controls.setButtonFire(active),
      onBoostChange: (active) => this.controls.setButtonBoost(active),
    });

    this.menuUI = new MenuUI({
      onPlay: () => {
        this.audio.playClick();
        this.startNewGame();
      },
      onToggleMute: () => this.toggleMute(),
      onSelectVehicle: (vehicleId) => {
        this.audio.playClick();
        this.car.setVehicle(vehicleId);
        const unlocked = new Set(Storage.getUnlockedVehicleIds());
        if (unlocked.has(vehicleId)) {
          Storage.setSelectedVehicleId(vehicleId);
        }
      },
    });

    this.pauseUI = new PauseUI({
      onResume: () => {
        this.audio.playClick();
        this.resume();
      },
      onRestart: () => {
        this.audio.playClick();
        this.startNewGame();
      },
      onMainMenu: () => {
        this.audio.playClick();
        this.returnToMenu();
      },
    });

    this.gameOverUI = new GameOverUI({
      onRestart: () => {
        this.audio.playClick();
        this.startNewGame();
      },
      onMainMenu: () => {
        this.audio.playClick();
        this.returnToMenu();
      },
    });

    this.scoreManager = new ScoreManager({
      onScoreChange: (score, best) => this.hud.updateScores(score, best),
      onBonusAwarded: (bonus) => {
        this.hud.showBonus(bonus);
        this.audio.playBonus();
      },
    });

    this.levelManager = new LevelManager({
      onTimerUpdate: (level, timeRemaining, duration) => {
        this.hud.updateLevelTimer(level, timeRemaining, duration);
      },
      onLevelComplete: (info) => {
        this.scoreManager.addLevelBonus();
        this.hud.showLevelUnlock(info.completedLevel, info.newLevel, info.unlockedVehicle);
        this.worldUI.showLevelSign(info.newLevel, getBiomeForLevel(info.newLevel));
        this.worldUI.spawnScorePopup(50, this.car.getX(), this.car.getY() + 0.6, 0);
        this.audio.playUnlock();
      },
    });

    this.controls = new Controls(this.canvas, {
      onTogglePause: () => this.handleEscape(),
      onSpaceAction: () => this.handleSpaceAction(),
      onJumpUp: () => this.handleJumpUp(),
      onDropDown: () => this.handleDropDown(),
      onCycleCamera: () => this.cycleCameraAngle(),
    });

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.returnToMenu();
  }

  public startNewGame(): void {
    this.stopLoop();
    this.blurActiveButton();

    const activeId = this.getValidSelectedVehicleId();
    this.car.setVehicle(activeId);
    this.resetWorld();

    this.state = GameState.PLAYING;
    this.menuUI.hide();
    this.pauseUI.hide();
    this.gameOverUI.hide();
    this.hud.show(0, this.scoreManager.getBestScore(), this.audio.isMuted());
    this.hud.updateSpeed(this.currentEffectiveSpeed);
    this.hud.updateLevelTimer(
      this.levelManager.getLevel(),
      this.levelManager.getTimeRemaining(),
      this.levelManager.getLevelDuration()
    );
    this.worldUI.showLevelSign(1, 'forest');

    this.audio.startDriving();
    this.startLoop();
  }

  public pause(): void {
    if (this.state !== GameState.PLAYING) return;
    this.state = GameState.PAUSED;
    this.stopLoop();
    this.controls.reset();
    this.audio.stopDriving();
    this.pauseUI.show();
  }

  public resume(): void {
    if (this.state !== GameState.PAUSED) return;
    this.blurActiveButton();
    this.state = GameState.PLAYING;
    this.controls.reset();
    this.pauseUI.hide();
    this.audio.startDriving();
    this.startLoop();
  }

  public returnToMenu(): void {
    this.stopLoop();
    const activeId = this.getValidSelectedVehicleId();
    this.car.setVehicle(activeId);
    this.resetWorld();
    this.audio.stopDriving();

    this.state = GameState.MENU;
    this.menuElapsed = 0;
    this.hud.hide();
    this.pauseUI.hide();
    this.gameOverUI.hide();
    this.menuUI.show(
      Storage.getBestScore(),
      this.audio.isMuted(),
      Storage.getUnlockedVehicleIds(),
      activeId
    );

    this.startLoop();
  }

  public dispose(): void {
    this.stopLoop();
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.controls.dispose();
    this.audio.dispose();
    this.car.dispose();
    this.road.dispose();
    this.environment.dispose();
    this.obstacles.dispose();
    this.enemies.dispose();
    this.weapons.dispose();
    this.worldUI.dispose();
    this.renderer.dispose();
  }

  private getValidSelectedVehicleId(): string {
    const unlocked = new Set(Storage.getUnlockedVehicleIds());
    const saved = Storage.getSelectedVehicleId();
    return unlocked.has(saved) ? saved : 'cruiser';
  }

  private blurActiveButton(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  }

  private setupLights(): void {
    const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x3b6e38, 0.95);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff6e0, 1.15);
    dirLight.position.set(25, 45, 20);
    this.scene.add(dirLight);
  }

  private resetWorld(): void {
    this.baseRunSpeed = GAME_CONFIG.baseSpeed + this.car.getVehicle().topSpeedBonus * 0.4;
    this.currentEffectiveSpeed = this.baseRunSpeed;
    this.totalDistance = 0;
    this.controls.reset();
    this.car.reset();
    this.road.reset();
    this.environment.reset();
    this.obstacles.reset();
    this.enemies.reset();
    this.weapons.reset();
    this.worldUI.reset();
    this.scoreManager.reset();
    this.levelManager.reset();
    this.gameCamera.reset();
  }

  private handleSpaceAction(): void {
    if (this.state !== GameState.PLAYING) return;
    const action = this.car.handleSpaceAction();
    if (action === 'jump') {
      this.audio.playJump();
    } else if (action === 'drop') {
      this.audio.playDrop();
    }
  }

  private handleJumpUp(): void {
    if (this.state !== GameState.PLAYING) return;
    if (this.car.jumpUp()) {
      this.audio.playJump();
    }
  }

  private handleDropDown(): void {
    if (this.state !== GameState.PLAYING) return;
    if (this.car.slamDown()) {
      this.audio.playDrop();
    }
  }

  private handleEscape(): void {
    if (this.state === GameState.PLAYING) {
      this.audio.playClick();
      this.pause();
    } else if (this.state === GameState.PAUSED) {
      this.audio.playClick();
      this.resume();
    }
  }

  private cycleCameraAngle(): void {
    if (this.state !== GameState.PLAYING) return;
    this.blurActiveButton();
    const angle = this.gameCamera.cycleAngle();
    Storage.setCameraAngle(angle);
    this.hud.showCameraAngle(angle);
    this.audio.playClick();
  }

  private toggleMute(): void {
    const muted = this.audio.toggleMute();
    this.hud.setMuted(muted);
    this.menuUI.setMuted(muted);
    if (!muted) {
      this.audio.playClick();
    }
  }

  private triggerGameOver(): void {
    this.state = GameState.GAME_OVER;
    this.stopLoop();
    this.controls.reset();
    this.audio.stopDriving();
    this.audio.playCrash();

    this.hud.hide();
    this.gameOverUI.show(
      this.scoreManager.getScore(),
      this.scoreManager.getBestScore(),
      this.levelManager.getLevel(),
      this.scoreManager.hasNewBest(),
      this.levelManager.getUnlockedThisRun()
    );
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly tick = (now: number): void => {
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (this.state === GameState.MENU) {
      this.menuElapsed += dt;
      const cruiseSpeed = 14;
      const distanceDelta = cruiseSpeed * dt;
      this.road.update(distanceDelta);
      this.environment.update(distanceDelta, 0);
      this.car.update(0, cruiseSpeed, dt, false, false);
      this.worldUI.update(distanceDelta, 0, 0, 0, false, false, dt);
      this.gameCamera.updateMenuShowcase(this.menuElapsed, dt);
      this.renderer.render(this.scene, this.gameCamera.camera);
      this.rafId = window.requestAnimationFrame(this.tick);
      return;
    }

    if (this.state !== GameState.PLAYING) {
      this.rafId = null;
      return;
    }

    const vehicleTopCap = GAME_CONFIG.maxSpeed + this.car.getVehicle().topSpeedBonus;
    const levelPaceBoost = (this.levelManager.getLevel() - 1) * 4.5;
    const targetMinSpeed = Math.min(
      vehicleTopCap,
      GAME_CONFIG.baseSpeed + this.car.getVehicle().topSpeedBonus * 0.4 + levelPaceBoost
    );

    this.baseRunSpeed = Math.min(
      vehicleTopCap,
      Math.max(targetMinSpeed, this.baseRunSpeed + GAME_CONFIG.speedRampPerSecond * dt)
    );

    const boosting = this.controls.isBoosting();
    const boostBonus = boosting ? GAME_CONFIG.boostSpeedDelta : 0;
    const targetSpeed = (this.baseRunSpeed + boostBonus) * this.car.getSpeedMultiplier();
    this.currentEffectiveSpeed += (targetSpeed - this.currentEffectiveSpeed) * Math.min(1, 8 * dt);

    const distanceDelta = this.currentEffectiveSpeed * dt;
    this.totalDistance += distanceDelta;

    this.levelManager.update(dt);
    const currentBiome = getBiomeForLevel(this.levelManager.getLevel());

    const steerInput = this.controls.getSteerInput();
    const { landed, enteredFlight } = this.car.update(
      steerInput,
      this.currentEffectiveSpeed,
      dt,
      true,
      boosting
    );
    if (landed) {
      this.audio.playLand();
    }
    if (enteredFlight) {
      this.audio.playFlightEngage();
    }

    const speedRatio = Math.max(
      0,
      Math.min(
        1,
        (this.currentEffectiveSpeed - GAME_CONFIG.baseSpeed) /
          (GAME_CONFIG.maxSpeed - GAME_CONFIG.baseSpeed)
      )
    );

    this.hud.updateSpeed(this.currentEffectiveSpeed);
    this.hud.setFlightMode(this.car.isFlying());
    this.hud.setAirborne(this.car.isAirborne());
    this.hud.setAlienEffect(this.car.getActiveEffect());

    const highSpeedMode =
      this.car.isFlying() ||
      boosting ||
      this.currentEffectiveSpeed >= GAME_CONFIG.flightSpeedThreshold;

    if (this.controls.isFiring() && this.weapons.canFire()) {
      const firedColor = this.weapons.fire(
        this.car.getMuzzleOffsets(),
        highSpeedMode,
        speedRatio
      );
      if (firedColor !== null) {
        this.car.triggerMuzzleFlash(firedColor);
        this.audio.playLaser();
      }
    }

    this.road.updateBiome(currentBiome, dt);
    this.environment.setBiome(currentBiome, dt);
    this.road.update(distanceDelta);
    this.environment.update(distanceDelta, speedRatio);

    this.obstacles.update(distanceDelta, this.totalDistance, this.currentEffectiveSpeed, () => {
      this.scoreManager.addObstacleBonus();
      this.worldUI.spawnScorePopup(10, this.car.getX(), this.car.getY(), 0.2);
    });
    this.enemies.update(distanceDelta, this.totalDistance, this.car.isFlying(), dt);

    this.weapons.update(
      dt,
      this.currentEffectiveSpeed,
      this.enemies.getActiveEnemies(),
      (enemy, boltColorHex) => {
        const destroyed = this.enemies.applyDamage(enemy, 1);
        if (destroyed) {
          const ex = enemy.group.position.x;
          const ey = enemy.group.position.y + 0.65;
          const ez = enemy.group.position.z;
          this.weapons.spawnExplosion(ex, ey, ez, boltColorHex);
          this.audio.playExplosion();
          if (enemy.isAlien) {
            this.scoreManager.addAlienBonus();
            this.worldUI.spawnScorePopup(40, ex, ey, ez);
          } else {
            this.scoreManager.addEnemyBonus();
            this.worldUI.spawnScorePopup(25, ex, ey, ez);
          }
        }
      }
    );

    this.worldUI.update(
      distanceDelta,
      this.car.getX(),
      this.car.getY(),
      speedRatio,
      boosting,
      this.gameCamera.getAngle() !== 'cockpit',
      dt
    );

    this.scoreManager.addDistance(distanceDelta);
    this.gameCamera.update(this.car.getX(), this.car.getY(), speedRatio, dt);
    this.audio.updateEngine(speedRatio);

    const hitObstacle = CollisionDetector.check(
      this.car.getBoundingBox(),
      this.obstacles.getActiveObstacles()
    );
    const hitEnemy = CollisionDetector.check(
      this.car.getBoundingBox(),
      this.enemies.getActiveEnemies()
    );

    if (hitEnemy && hitEnemy.isAlien && hitEnemy.alienEffect) {
      this.car.applyAlienEffect(hitEnemy.alienEffect);
      this.weapons.spawnExplosion(
        hitEnemy.group.position.x,
        hitEnemy.group.position.y + 0.7,
        hitEnemy.group.position.z,
        0xe879f9
      );
      this.enemies.deactivateEnemy(hitEnemy);
      this.audio.playAlienEffect();
    }

    this.renderer.render(this.scene, this.gameCamera.camera);

    if (hitObstacle || (hitEnemy && !hitEnemy.isAlien)) {
      this.triggerGameOver();
      return;
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private readonly handleResize = (): void => {
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.gameCamera.resize(width, height);

    if (this.state === GameState.PAUSED || this.state === GameState.GAME_OVER) {
      this.renderer.render(this.scene, this.gameCamera.camera);
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden && this.state === GameState.PLAYING) {
      this.pause();
    }
  };
}
