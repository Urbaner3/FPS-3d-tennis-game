import {useCallback, useEffect, useState} from 'react';
import {Play, RotateCcw} from 'lucide-react';
import {tennisAudio} from './audio/soundEffects';
import {Scoreboard} from './components/Scoreboard';
import {TennisCanvas} from './components/TennisCanvas';
import {createInitialScore} from './game/scoring';
import {
  CameraPreset,
  Difficulty,
  GameState,
  HudSnapshot,
  MatchStats,
  MatchTargetGames,
  ScoreState,
} from './game/types';

const INITIAL_STATS: MatchStats = {
  playerTotalPoints: 0,
  aiTotalPoints: 0,
  sweetHits: 0,
  aces: 0,
  longestRally: 0,
  currentRally: 0,
};

const CALLOUT_COLOR: Record<HudSnapshot['calloutAccent'], string> = {
  lime: 'text-[#BEF264]',
  white: 'text-[#F8FAFC]',
  amber: 'text-[#FBBF24]',
  rose: 'text-[#FB7185]',
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [targetGames, setTargetGames] = useState<MatchTargetGames>(3);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [matchSeed, setMatchSeed] = useState(1);
  const [muted, setMuted] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    score: createInitialScore('player'),
    phase: 'PLAYER_SERVE',
    stats: INITIAL_STATS,
    calloutText: '',
    calloutAccent: 'white',
    calloutVisible: false,
    inHitWindow: false,
  });

  const [finalResult, setFinalResult] = useState<{
    score: ScoreState;
    stats: MatchStats;
  } | null>(null);

  const startNewMatch = useCallback(() => {
    setFinalResult(null);
    setMatchSeed((s) => s + 1);
    setGameState('PLAYING');
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      tennisAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleTogglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleMatchOver = useCallback((finalScore: ScoreState, finalStats: MatchStats) => {
    setFinalResult({score: finalScore, stats: finalStats});
    setGameState('GAME_OVER');
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (gameState === 'PLAYING' || gameState === 'PAUSED') {
          e.preventDefault();
          handleTogglePause();
        }
      } else if (e.code === 'Enter' || e.code === 'Space') {
        if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
          const activeTag = document.activeElement?.tagName;
          if (activeTag !== 'BUTTON') {
            e.preventDefault();
            startNewMatch();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, handleTogglePause, startNewMatch]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#071D15] text-[#F8FAFC] overflow-hidden select-none">
      <Scoreboard
        score={hud.score}
        gameState={gameState}
        difficulty={difficulty}
        targetGames={targetGames}
        currentRally={hud.stats.currentRally}
        muted={muted}
        onToggleMute={handleToggleMute}
        onTogglePause={handleTogglePause}
        onRestart={startNewMatch}
      />

      {/* Main 3D Court Viewport */}
      <main className="relative flex-1 min-h-0 px-3 sm:px-6 py-3 flex items-center justify-center">
        <TennisCanvas
          gameState={gameState}
          difficulty={difficulty}
          targetGames={targetGames}
          cameraPreset={cameraPreset}
          matchSeed={matchSeed}
          onHudUpdate={setHud}
          onMatchOver={handleMatchOver}
        />

        {/* Semantic DOM Match Callout (non-blocking) */}
        {gameState === 'PLAYING' && hud.calloutVisible && hud.calloutText && (
          <div className="pointer-events-none absolute top-7 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 rounded-lg bg-[#071D15]/85 border border-white/12">
            <span
              className={`font-display text-xl sm:text-2xl font-extrabold tracking-tight ${
                CALLOUT_COLOR[hud.calloutAccent]
              }`}
            >
              {hud.calloutText}
            </span>
          </div>
        )}

        {/* Serve Cue Banner (non-blocking bottom edge) */}
        {gameState === 'PLAYING' && hud.phase === 'PLAYER_SERVE' && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 z-10 px-4 py-1.5 rounded-lg bg-[#071D15]/90 border border-[#BEF264]/45 text-xs sm:text-sm font-medium text-[#ECFCCB] whitespace-nowrap">
            按 Space 空白鍵發球 · ← → 調整站位
          </div>
        )}

        {/* Title Menu Overlay */}
        {gameState === 'TITLE_MENU' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#04120D]/80 p-4">
            <div className="w-full max-w-[480px] bg-[#0B291E] border border-white/14 rounded-xl p-6 sm:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
              <div className="mb-6">
                <p className="text-xs font-medium text-[#BEF264] tracking-wide mb-1.5">
                  3D 草地網球單打
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-white">
                  草地網球對決
                </h2>
                <p className="mt-2 text-sm text-[#CBD5E1] leading-relaxed">
                  只需左右方向鍵與空白鍵即可上手。在立體草地球場掌握擊球時機，運用標準網球計分制擊敗對手。
                </p>
              </div>

              <div className="mb-6 py-3.5 px-4 rounded-lg bg-[#071D15] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#CBD5E1]">移動位置與控制擊球方向</span>
                  <div className="flex items-center gap-1.5 font-mono-num text-xs font-semibold text-white">
                    <kbd className="px-2 py-1 rounded bg-[#133B2C] border border-white/15">←</kbd>
                    <kbd className="px-2 py-1 rounded bg-[#133B2C] border border-white/15">→</kbd>
                  </div>
                </div>
                <div className="border-t border-white/8 pt-2.5 flex items-center justify-between text-sm">
                  <span className="text-[#CBD5E1]">發球與揮拍擊球</span>
                  <kbd className="px-2.5 py-1 rounded bg-[#133B2C] border border-white/15 font-mono-num text-xs font-semibold text-[#BEF264]">
                    Space 空白鍵
                  </kbd>
                </div>
              </div>

              <div className="space-y-4 mb-7">
                <div>
                  <span className="block text-xs font-medium text-[#94A3B8] mb-2">
                    對手難度
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#071D15] rounded-lg border border-white/10">
                    {(
                      [
                        {value: 'easy', label: '輕鬆'},
                        {value: 'normal', label: '標準'},
                        {value: 'hard', label: '挑戰'},
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setDifficulty(item.value);
                        }}
                        className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          difficulty === item.value
                            ? 'bg-[#17583E] text-white'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#94A3B8] mb-2">
                    賽制長度
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#071D15] rounded-lg border border-white/10">
                    {(
                      [
                        {value: 3, label: '搶 3 局'},
                        {value: 4, label: '搶 4 局'},
                        {value: 6, label: '搶 6 局'},
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setTargetGames(item.value);
                        }}
                        className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          targetGames === item.value
                            ? 'bg-[#17583E] text-white'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={startNewMatch}
                className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-lg bg-[#BEF264] text-[#071D15] font-display text-base font-bold hover:bg-[#D9F99D] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BEF264] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>開始比賽</span>
              </button>
            </div>
          </div>
        )}

        {/* Pause Modal */}
        {gameState === 'PAUSED' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#04120D]/80 p-4">
            <div className="w-full max-w-[360px] bg-[#0B291E] border border-white/14 rounded-xl p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)] text-center">
              <h2 className="font-display text-2xl font-bold text-white mb-1.5">比賽暫停</h2>
              <p className="text-sm text-[#94A3B8] mb-6">
                目前局數 {hud.score.playerGames} : {hud.score.aiGames}
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#BEF264] text-[#071D15] text-sm font-bold hover:bg-[#D9F99D] transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>繼續比賽</span>
                </button>
                <button
                  type="button"
                  onClick={startNewMatch}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#0F3225] text-sm font-medium text-white hover:bg-[#164534] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>重新開始</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGameState('TITLE_MENU')}
                  className="w-full h-10 text-xs font-medium text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
                >
                  返回主選單
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Game Over Modal */}
        {gameState === 'GAME_OVER' && finalResult && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#04120D]/82 p-4">
            <div className="w-full max-w-[440px] bg-[#0B291E] border border-white/14 rounded-xl p-6 sm:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
              <div className="mb-6">
                <p
                  className={`text-xs font-semibold tracking-wide mb-1 ${
                    finalResult.score.winner === 'player' ? 'text-[#BEF264]' : 'text-[#FDA4AF]'
                  }`}
                >
                  {finalResult.score.winner === 'player' ? 'MATCH VICTORY' : 'MATCH COMPLETE'}
                </p>
                <h2 className="font-display text-3xl font-extrabold text-white">
                  {finalResult.score.winner === 'player' ? '恭喜贏得比賽!' : '對手拿下這場勝利'}
                </h2>
              </div>

              <div className="flex items-center justify-between px-5 py-4 rounded-lg bg-[#071D15] border border-white/10 mb-5">
                <div>
                  <div className="text-xs text-[#94A3B8] mb-0.5">玩家</div>
                  <div className="font-mono-num text-3xl font-bold text-[#BEF264]">
                    {finalResult.score.playerGames}
                  </div>
                </div>
                <div className="text-sm font-medium text-[#64748B]">最終局數</div>
                <div className="text-right">
                  <div className="text-xs text-[#94A3B8] mb-0.5">對手 AI</div>
                  <div className="font-mono-num text-3xl font-bold text-white">
                    {finalResult.score.aiGames}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-3 py-3 border-t border-b border-white/10 mb-7 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">總得分</span>
                  <span className="font-mono-num font-semibold text-white">
                    {finalResult.stats.playerTotalPoints} / {finalResult.stats.aiTotalPoints}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">完美擊球</span>
                  <span className="font-mono-num font-semibold text-[#BEF264]">
                    {finalResult.stats.sweetHits}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">最長來回</span>
                  <span className="font-mono-num font-semibold text-white">
                    {finalResult.stats.longestRally} 拍
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">ACE 發球</span>
                  <span className="font-mono-num font-semibold text-white">
                    {finalResult.stats.aces}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={startNewMatch}
                  className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#BEF264] text-[#071D15] text-sm font-bold hover:bg-[#D9F99D] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>再來一局</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGameState('TITLE_MENU')}
                  className="h-11 px-4 rounded-lg border border-white/12 bg-[#0F3225] text-sm font-medium text-[#E2E8F0] hover:bg-[#164534] transition-colors whitespace-nowrap cursor-pointer"
                >
                  更換設定
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Controls Legend & Camera Angle Dock */}
      <footer className="w-full border-t border-white/10 bg-[#0A251B] px-4 sm:px-6 py-2">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-[#071D15] border border-white/15 font-mono-num text-[#F8FAFC]">
                ←
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-[#071D15] border border-white/15 font-mono-num text-[#F8FAFC]">
                →
              </kbd>
              <span>移動與瞄準回球</span>
            </span>
            <span aria-hidden="true" className="text-white/20">·</span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-2 py-0.5 rounded bg-[#071D15] border border-white/15 font-mono-num text-[#BEF264]">
                Space
              </kbd>
              <span>發球 / 揮拍擊球</span>
            </span>
          </div>

          <div className="flex items-center gap-4">
            {/* 3D Camera Preset Switcher */}
            <div className="flex items-center gap-1 p-0.5 bg-[#071D15] rounded-md border border-white/10">
              {(
                [
                  {value: 'broadcast', label: '轉播視角'},
                  {value: 'low', label: '低空跟拍'},
                  {value: 'overhead', label: '高空俯瞰'},
                ] as const
              ).map((cam) => (
                <button
                  key={cam.value}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setCameraPreset(cam.value);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    cameraPreset === cam.value
                      ? 'bg-[#17583E] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>

            <span className="hidden md:inline font-medium text-[#CBD5E1] whitespace-nowrap">
              {hud.inHitWindow
                ? '最佳擊球時機 — 按 Space 揮拍!'
                : hud.phase === 'PLAYER_SERVE'
                  ? '輪到玩家發球'
                  : hud.phase === 'AI_SERVE'
                    ? '對手準備發球'
                    : '來回對打中'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
