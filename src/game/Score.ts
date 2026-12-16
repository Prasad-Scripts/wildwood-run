import { Storage } from '../storage/Storage';
import { GAME_CONFIG } from './types';

export interface ScoreCallbacks {
  onScoreChange: (score: number, bestScore: number) => void;
  onBonusAwarded: (bonus: number) => void;
}

/**
 * Tracks distance travelled, obstacle avoidance, enemy/alien takedowns, level bonuses, and best score.
 */
export class ScoreManager {
  private distance = 0;
  private bonusScore = 0;
  private currentScore = 0;
  private bestScore: number;
  private isNewBest = false;
  private readonly callbacks: ScoreCallbacks;

  constructor(callbacks: ScoreCallbacks) {
    this.callbacks = callbacks;
    this.bestScore = Storage.getBestScore();
  }

  public addDistance(distanceDelta: number): void {
    this.distance += distanceDelta;
    this.recomputeScore();
  }

  public addObstacleBonus(): void {
    this.bonusScore += GAME_CONFIG.obstacleBonus;
    this.recomputeScore();
    this.callbacks.onBonusAwarded(GAME_CONFIG.obstacleBonus);
  }

  public addEnemyBonus(): void {
    this.bonusScore += GAME_CONFIG.enemyBonus;
    this.recomputeScore();
    this.callbacks.onBonusAwarded(GAME_CONFIG.enemyBonus);
  }

  public addAlienBonus(): void {
    this.bonusScore += GAME_CONFIG.alienBonus;
    this.recomputeScore();
    this.callbacks.onBonusAwarded(GAME_CONFIG.alienBonus);
  }

  public addLevelBonus(): void {
    this.bonusScore += GAME_CONFIG.levelClearBonus;
    this.recomputeScore();
    this.callbacks.onBonusAwarded(GAME_CONFIG.levelClearBonus);
  }

  public getScore(): number {
    return this.currentScore;
  }

  public getBestScore(): number {
    return this.bestScore;
  }

  public hasNewBest(): boolean {
    return this.isNewBest;
  }

  public reset(): void {
    this.distance = 0;
    this.bonusScore = 0;
    this.currentScore = 0;
    this.isNewBest = false;
    this.bestScore = Storage.getBestScore();
    this.callbacks.onScoreChange(this.currentScore, this.bestScore);
  }

  private recomputeScore(): void {
    const distancePoints = Math.floor(this.distance / GAME_CONFIG.distancePerPoint);
    const total = distancePoints + this.bonusScore;

    if (total === this.currentScore) return;
    this.currentScore = total;

    if (this.currentScore > this.bestScore) {
      this.bestScore = this.currentScore;
      this.isNewBest = true;
      Storage.setBestScore(this.bestScore);
    }

    this.callbacks.onScoreChange(this.currentScore, this.bestScore);
  }
}
