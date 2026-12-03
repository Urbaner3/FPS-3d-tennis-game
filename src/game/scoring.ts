import {Participant, ScoreState} from './types';

export function createInitialScore(firstServer: Participant = 'player'): ScoreState {
  return {
    playerPoints: 0,
    aiPoints: 0,
    playerGames: 0,
    aiGames: 0,
    server: firstServer,
    winner: null,
    lastCallout: '',
  };
}

export function formatTennisPoints(
  playerPoints: number,
  aiPoints: number
): {playerLabel: string; aiLabel: string; isDeuce: boolean; advantageTo: Participant | null} {
  const labels = ['0', '15', '30', '40'];

  if (playerPoints >= 3 && aiPoints >= 3) {
    if (playerPoints === aiPoints) {
      return {playerLabel: '40', aiLabel: '40', isDeuce: true, advantageTo: null};
    }
    if (playerPoints > aiPoints) {
      return {playerLabel: 'AD', aiLabel: '40', isDeuce: false, advantageTo: 'player'};
    }
    return {playerLabel: '40', aiLabel: 'AD', isDeuce: false, advantageTo: 'ai'};
  }

  return {
    playerLabel: labels[Math.min(playerPoints, 3)],
    aiLabel: labels[Math.min(aiPoints, 3)],
    isDeuce: false,
    advantageTo: null,
  };
}

export function awardPoint(
  prev: ScoreState,
  pointWinner: Participant,
  targetGames: number
): {nextScore: ScoreState; gameWonBy: Participant | null; matchWonBy: Participant | null} {
  if (prev.winner) {
    return {nextScore: prev, gameWonBy: null, matchWonBy: prev.winner};
  }

  let playerPoints = prev.playerPoints + (pointWinner === 'player' ? 1 : 0);
  let aiPoints = prev.aiPoints + (pointWinner === 'ai' ? 1 : 0);
  let playerGames = prev.playerGames;
  let aiGames = prev.aiGames;
  let server = prev.server;
  let winner: Participant | null = null;
  let gameWonBy: Participant | null = null;

  const playerWonGame = playerPoints >= 4 && playerPoints - aiPoints >= 2;
  const aiWonGame = aiPoints >= 4 && aiPoints - playerPoints >= 2;

  if (playerWonGame || aiWonGame) {
    gameWonBy = playerWonGame ? 'player' : 'ai';
    if (gameWonBy === 'player') {
      playerGames += 1;
    } else {
      aiGames += 1;
    }

    playerPoints = 0;
    aiPoints = 0;
    server = server === 'player' ? 'ai' : 'player';

    if (playerGames >= targetGames) {
      winner = 'player';
    } else if (aiGames >= targetGames) {
      winner = 'ai';
    }
  }

  const formatted = formatTennisPoints(playerPoints, aiPoints);
  let lastCallout = '';
  if (winner) {
    lastCallout = winner === 'player' ? 'MATCH WON' : 'MATCH OVER';
  } else if (gameWonBy) {
    lastCallout = gameWonBy === 'player' ? 'GAME 玩家' : 'GAME 對手';
  } else if (formatted.isDeuce) {
    lastCallout = 'DEUCE';
  } else if (formatted.advantageTo === 'player') {
    lastCallout = 'ADV 玩家';
  } else if (formatted.advantageTo === 'ai') {
    lastCallout = 'ADV 對手';
  } else {
    lastCallout = `${formatted.playerLabel} - ${formatted.aiLabel}`;
  }

  return {
    nextScore: {
      playerPoints,
      aiPoints,
      playerGames,
      aiGames,
      server,
      winner,
      lastCallout,
    },
    gameWonBy,
    matchWonBy: winner,
  };
}
