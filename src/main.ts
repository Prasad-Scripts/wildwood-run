import './styles/style.css';
import { Game } from './game/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;

if (canvas) {
  const game = new Game(canvas);
  window.addEventListener('beforeunload', () => {
    game.dispose();
  });
}
