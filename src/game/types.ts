export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type MatchTargetGames = 3 | 4 | 6;

export type CameraPreset = 'broadcast' | 'low' | 'overhead';

export type Participant = 'player' | 'ai';

export type RallyPhase =
  | 'PLAYER_SERVE'
  | 'AI_SERVE'
  | 'RALLY'
  | 'POINT_ENDED';

export interface ScoreState {
  playerPoints: number;
  aiPoints: number;
  playerGames: number;
  aiGames: number;
  server: Participant;
  winner: Participant | null;
  lastCallout: string;
}

export interface MatchStats {
  playerTotalPoints: number;
  aiTotalPoints: number;
  sweetHits: number;
  aces: number;
  longestRally: number;
  currentRally: number;
}

export interface HudSnapshot {
  score: ScoreState;
  phase: RallyPhase;
  stats: MatchStats;
  calloutText: string;
  calloutAccent: 'lime' | 'white' | 'amber' | 'rose';
  calloutVisible: boolean;
  inHitWindow: boolean;
}
