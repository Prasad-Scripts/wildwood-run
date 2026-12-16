export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export class PauseUI {
  private readonly root: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  constructor(callbacks: PauseCallbacks) {
    this.root = document.getElementById('pause-screen')!;
    this.resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement;
    this.restartBtn = document.getElementById('btn-pause-restart') as HTMLButtonElement;
    this.menuBtn = document.getElementById('btn-pause-menu') as HTMLButtonElement;

    this.resumeBtn.addEventListener('click', callbacks.onResume);
    this.restartBtn.addEventListener('click', callbacks.onRestart);
    this.menuBtn.addEventListener('click', callbacks.onMainMenu);
  }

  public show(): void {
    this.root.classList.remove('hidden');
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }
}
