import { BALANCE } from '../content/balance';
import { WEATHER_BLIZZARD_GUSTS } from '../content/weather';
import type { DaySummary, GameState } from '../types';

export function computeTravelerTarget(day: number): number {
  return Math.min(
    BALANCE.dailyTravelerTargetCap,
    BALANCE.dailyTravelerTargetBase + (day - 1) * BALANCE.dailyTravelerTargetStep,
  );
}

export function buildDaySummary(state: GameState): DaySummary {
  const totalEarnings = state.dayStats.drinksEarnings + state.dayStats.tipsEarnings;
  return {
    day: state.day,
    weatherName: WEATHER_BLIZZARD_GUSTS.name,
    travelersTarget: state.travelersTarget,
    travelersServed: state.travelersServedToday,
    travelersExpired: state.travelersExpiredToday,
    drinksEarnings: state.dayStats.drinksEarnings,
    tipsEarnings: state.dayStats.tipsEarnings,
    totalEarnings,
    restockSpent: state.dayStats.restockSpent,
    comfortXpGained: state.dayStats.comfortXpGained,
    dayDurationSec: Math.max(1, Math.round(state.dayElapsedMs / 1000)),
    excellentCount: state.dayStats.excellentCount,
    goodCount: state.dayStats.goodCount,
    okayCount: state.dayStats.okayCount,
    poorCount: state.dayStats.poorCount,
    leaderboardSubmitted: false,
    leaderboardRank: null,
    leaderboardStatus: 'idle',
    leaderboardMessage: null,
  };
}

export function beginNextDay(state: GameState): void {
  state.day += 1;
  state.bestDay = Math.max(state.bestDay, state.day);
  state.travelersTarget = computeTravelerTarget(state.day);
  state.travelersServedToday = 0;
  state.travelersExpiredToday = 0;
  state.dayElapsedMs = 0;
  state.nextCustomerDelayMs = 800;
  state.activeCustomer = null;
  state.activeOrder = null;
  state.lastEvaluation = null;
  state.daySummary = null;
  state.needsRestock = false;
  state.boilerTempC = Math.max(state.boilerTempC, BALANCE.initialBoilerTempC);
  state.streetHeaterPct = Math.max(state.streetHeaterPct, BALANCE.initialStreetHeaterPct);
  state.dayStats = {
    drinksEarnings: 0,
    tipsEarnings: 0,
    restockSpent: 0,
    comfortXpGained: 0,
    excellentCount: 0,
    goodCount: 0,
    okayCount: 0,
    poorCount: 0,
  };
  state.phase = 'playing';
}
