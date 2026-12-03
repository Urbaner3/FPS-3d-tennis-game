import React from 'react';
import {Pause, Play, RotateCcw, Volume2, VolumeX} from 'lucide-react';
import {formatTennisPoints} from '../game/scoring';
import {Difficulty, GameState, MatchTargetGames, ScoreState} from '../game/types';

interface ScoreboardProps {
  score: ScoreState;
  gameState: GameState;
  difficulty: Difficulty;
  targetGames: MatchTargetGames;
  currentRally: number;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '輕鬆',
  normal: '標準',
  hard: '挑戰',
};

const TennisBallIcon: React.FC<{active: boolean}> = ({active}) => (
  <svg
    viewBox="0 0 16 16"
    className={`w-3.5 h-3.5 shrink-0 transition-opacity duration-150 ${
      active ? 'opacity-100' : 'opacity-0'
    }`}
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6.5" fill="#BEF264" stroke="#3F6212" strokeWidth="1.2" />
    <path
      d="M3.5 4.2C5.4 6 5.4 10 3.5 11.8M12.5 4.2C10.6 6 10.6 10 12.5 11.8"
      fill="none"
      stroke="#3F6212"
      strokeWidth="1.1"
      strokeLinecap="round"
    />
  </svg>
);

export const Scoreboard: React.FC<ScoreboardProps> = ({
  score,
  gameState,
  difficulty,
  targetGames,
  currentRally,
  muted,
  onToggleMute,
  onTogglePause,
  onRestart,
}) => {
  const {playerLabel, aiLabel, isDeuce, advantageTo} = formatTennisPoints(
    score.playerPoints,
    score.aiPoints
  );

  return (
    <header className="w-full border-b border-white/10 bg-[#0A251B]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand & Match Info */}
        <div className="flex flex-col shrink-0">
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap">
            草地網球對決
          </h1>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8]">
            <span>搶 {targetGames} 局制</span>
            <span aria-hidden="true">·</span>
            <span>{DIFFICULTY_LABEL[difficulty]}難度</span>
            {currentRally > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#BEF264]">{currentRally} 拍來回</span>
              </>
            )}
          </div>
        </div>

        {/* Zone 2: Authentic Tennis Scoreboard */}
        <div
          className="flex items-stretch bg-[#071912] border border-white/12 rounded-lg overflow-hidden shrink-0"
          aria-label="比賽計分板"
        >
          <div className="grid grid-cols-[auto_1fr_auto_auto] items-center text-xs sm:text-sm">
            {/* Header row */}
            <div className="px-2.5 py-1 text-[11px] font-medium text-[#94A3B8] border-b border-white/8">
              發球
            </div>
            <div className="px-3 py-1 text-[11px] font-medium text-[#94A3B8] border-b border-white/8 min-w-[78px] sm:min-w-[100px]">
              選手
            </div>
            <div className="px-3 py-1 text-[11px] font-medium text-[#94A3B8] text-center border-b border-l border-white/8 w-12 sm:w-14">
              局數
            </div>
            <div className="px-3 py-1 text-[11px] font-medium text-[#94A3B8] text-center border-b border-l border-white/8 w-14 sm:w-16">
              分數
            </div>

            {/* AI Row */}
            <div className="px-2.5 py-1.5 flex items-center justify-center border-b border-white/8">
              <TennisBallIcon active={score.server === 'ai'} />
            </div>
            <div className="px-3 py-1.5 font-medium text-[#E2E8F0] border-b border-white/8 whitespace-nowrap">
              對手 AI
            </div>
            <div className="px-3 py-1.5 font-mono-num font-bold text-center text-[#F8FAFC] border-b border-l border-white/8">
              {score.aiGames}
            </div>
            <div
              className={`px-3 py-1.5 font-mono-num font-bold text-center border-b border-l border-white/8 ${
                advantageTo === 'ai' ? 'text-[#BEF264]' : 'text-[#F8FAFC]'
              }`}
            >
              {aiLabel}
            </div>

            {/* Player Row */}
            <div className="px-2.5 py-1.5 flex items-center justify-center">
              <TennisBallIcon active={score.server === 'player'} />
            </div>
            <div className="px-3 py-1.5 font-semibold text-[#FFFFFF] whitespace-nowrap">
              玩家
            </div>
            <div className="px-3 py-1.5 font-mono-num font-bold text-center text-[#BEF264] border-l border-white/8">
              {score.playerGames}
            </div>
            <div
              className={`px-3 py-1.5 font-mono-num font-bold text-center border-l border-white/8 ${
                advantageTo === 'player' || isDeuce ? 'text-[#BEF264]' : 'text-[#F8FAFC]'
              }`}
            >
              {playerLabel}
            </div>
          </div>

          {isDeuce && (
            <div className="hidden md:flex items-center px-3 border-l border-white/10 bg-[#0D2E22] text-xs font-semibold tracking-wide text-[#BEF264] whitespace-nowrap">
              DEUCE 平分
            </div>
          )}
        </div>

        {/* Zone 3: Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? '開啟音效' : '靜音'}
            title={muted ? '開啟音效' : '靜音'}
            className="h-10 px-3 inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0F3225] text-xs font-medium text-[#E2E8F0] hover:bg-[#164534] hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BEF264] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span className="hidden md:inline">{muted ? '靜音' : '音效'}</span>
          </button>

          {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0F3225] text-xs font-medium text-[#E2E8F0] hover:bg-[#164534] hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BEF264] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {gameState === 'PAUSED' ? (
                  <>
                    <Play className="w-4 h-4" />
                    <span>繼續</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4" />
                    <span>暫停</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                aria-label="重新開始"
                title="重新開始"
                className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#BEF264] text-[#071D15] text-xs font-semibold hover:bg-[#D9F99D] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BEF264] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">重開一局</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
