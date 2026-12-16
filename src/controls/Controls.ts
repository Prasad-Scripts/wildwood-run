export interface ControlsCallbacks {
  onTogglePause: () => void;
  onSpaceAction: () => void;
  onJumpUp: () => void;
  onDropDown: () => void;
  onCycleCamera: () => void;
}

/**
 * Handles desktop keyboard:
 * - A/D or Left/Right: Steer
 * - Space: Jump when grounded / Fast-drop to road when in the air
 * - W/ArrowUp: Jump or air-boost up
 * - S/ArrowDown: Fast-drop down to road
 * - F/J/Enter or Left Click: Fire twin/quad blasters
 * - Shift/E: Speed boost
 * - ESC: Pause/Resume
 * Plus mobile touch steering + swipe-up jump / swipe-down drop.
 */
export class Controls {
  private readonly touchTarget: HTMLElement;
  private readonly callbacks: ControlsCallbacks;
  private readonly touchStartY = new Map<number, number>();
  private readonly swipeTriggered = new Set<number>();

  private keyLeft = false;
  private keyRight = false;
  private keyFire = false;
  private keyBoost = false;
  private mouseFire = false;
  private buttonFire = false;
  private buttonBoost = false;
  private touchLeft = false;
  private touchRight = false;

  constructor(touchTarget: HTMLElement, callbacks: ControlsCallbacks) {
    this.touchTarget = touchTarget;
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mouseup', this.handleMouseUp);

    this.touchTarget.addEventListener('mousedown', this.handleMouseDown);
    this.touchTarget.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    this.touchTarget.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.touchTarget.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    this.touchTarget.addEventListener('touchcancel', this.handleTouchEnd, { passive: false });
  }

  public getSteerInput(): number {
    const left = this.keyLeft || this.touchLeft;
    const right = this.keyRight || this.touchRight;
    if (left === right) return 0;
    return left ? -1 : 1;
  }

  public isFiring(): boolean {
    return this.keyFire || this.mouseFire || this.buttonFire;
  }

  public isBoosting(): boolean {
    return this.keyBoost || this.buttonBoost;
  }

  public setButtonFire(active: boolean): void {
    this.buttonFire = active;
  }

  public setButtonBoost(active: boolean): void {
    this.buttonBoost = active;
  }

  public reset(): void {
    this.keyLeft = false;
    this.keyRight = false;
    this.keyFire = false;
    this.keyBoost = false;
    this.mouseFire = false;
    this.buttonFire = false;
    this.buttonBoost = false;
    this.touchLeft = false;
    this.touchRight = false;
    this.touchStartY.clear();
    this.swipeTriggered.clear();
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mouseup', this.handleMouseUp);

    this.touchTarget.removeEventListener('mousedown', this.handleMouseDown);
    this.touchTarget.removeEventListener('touchstart', this.handleTouchStart);
    this.touchTarget.removeEventListener('touchmove', this.handleTouchMove);
    this.touchTarget.removeEventListener('touchend', this.handleTouchEnd);
    this.touchTarget.removeEventListener('touchcancel', this.handleTouchEnd);
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA' || key === 'a') {
      this.keyLeft = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || key === 'd') {
      this.keyRight = true;
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE' || key === 'e') {
      this.keyBoost = true;
    } else if (
      e.code === 'KeyF' ||
      e.code === 'KeyJ' ||
      e.code === 'Enter' ||
      key === 'f' ||
      key === 'j'
    ) {
      this.keyFire = true;
    } else if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.callbacks.onSpaceAction();
    } else if ((e.code === 'ArrowUp' || e.code === 'KeyW' || key === 'w') && !e.repeat) {
      if (e.code === 'ArrowUp') e.preventDefault();
      this.callbacks.onJumpUp();
    } else if ((e.code === 'ArrowDown' || e.code === 'KeyS' || key === 's') && !e.repeat) {
      if (e.code === 'ArrowDown') e.preventDefault();
      this.callbacks.onDropDown();
    } else if ((e.code === 'KeyC' || e.code === 'KeyV' || key === 'c' || key === 'v') && !e.repeat) {
      this.callbacks.onCycleCamera();
    } else if (e.code === 'Escape' && !e.repeat) {
      this.callbacks.onTogglePause();
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA' || key === 'a') {
      this.keyLeft = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || key === 'd') {
      this.keyRight = false;
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE' || key === 'e') {
      this.keyBoost = false;
    } else if (
      e.code === 'KeyF' ||
      e.code === 'KeyJ' ||
      e.code === 'Enter' ||
      key === 'f' ||
      key === 'j'
    ) {
      this.keyFire = false;
    }
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseFire = true;
    }
  };

  private readonly handleMouseUp = (): void => {
    this.mouseFire = false;
  };

  private readonly handleBlur = (): void => {
    this.reset();
  };

  private readonly handleTouchStart = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      this.touchStartY.set(t.identifier, t.clientY);
      this.swipeTriggered.delete(t.identifier);
    }
    this.updateTouchSteer(e.touches);
  };

  private readonly handleTouchMove = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const startY = this.touchStartY.get(t.identifier);
      if (startY !== undefined && !this.swipeTriggered.has(t.identifier)) {
        const dy = startY - t.clientY;
        if (dy > 36) {
          this.swipeTriggered.add(t.identifier);
          this.callbacks.onJumpUp();
        } else if (dy < -36) {
          this.swipeTriggered.add(t.identifier);
          this.callbacks.onDropDown();
        }
      }
    }
    this.updateTouchSteer(e.touches);
  };

  private readonly handleTouchEnd = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const id = e.changedTouches[i].identifier;
      this.touchStartY.delete(id);
      this.swipeTriggered.delete(id);
    }
    this.updateTouchSteer(e.touches);
  };

  private updateTouchSteer(touches: TouchList): void {
    let left = false;
    let right = false;
    const midX = window.innerWidth * 0.5;

    for (let i = 0; i < touches.length; i++) {
      if (touches[i].clientX < midX) {
        left = true;
      } else {
        right = true;
      }
    }

    this.touchLeft = left;
    this.touchRight = right;
  }
}
