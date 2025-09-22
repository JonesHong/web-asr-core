/**
 * AssistantStateManager - 助手狀態管理器
 *
 * 負責管理 SmartAssistant 的狀態轉換和狀態歷史
 */

import { EventEmitter } from '../core/EventEmitter';
import {
  AssistantState,
  type StateTransition,
  type StateHistory,
  type StateChangeData
} from './types';
import { ALLOWED_STATE_TRANSITIONS } from './constants';

/**
 * AssistantStateManager 內部事件枚舉
 */
export enum StateManagerEvents {
  // 狀態變更事件
  STATE_CHANGE = 'state-change',

  // 各狀態的專用事件
  IDLE = 'idle',
  LISTENING = 'listening',
  PROCESSING = 'processing',
  RESPONDING = 'responding',
  ERROR_STATE = 'error-state',

  // 錯誤事件
  ERROR = 'error'
}

/**
 * 狀態管理器類
 *
 * 管理助手的狀態機，確保狀態轉換的合法性和可追蹤性
 */
export class AssistantStateManager extends EventEmitter<Record<string, any>> {
  private currentState: AssistantState = AssistantState.UNINITIALIZED;
  private stateHistory: StateHistory[] = [];
  private lastStateChangeTime: number = Date.now();
  private maxHistorySize: number = 50;

  constructor() {
    super();
    this.recordHistory(AssistantState.UNINITIALIZED, 'initial');
  }

  /**
   * 獲取當前狀態
   */
  getState(): AssistantState {
    return this.currentState;
  }

  /**
   * 檢查狀態轉換是否允許
   */
  canTransition(to: AssistantState): boolean {
    const allowedTransitions = ALLOWED_STATE_TRANSITIONS[this.currentState];
    return allowedTransitions?.includes(to) || false;
  }

  /**
   * 執行狀態轉換
   */
  transition(to: AssistantState, reason?: string): boolean {
    // 檢查是否為相同狀態
    if (this.currentState === to) {
      return true;
    }

    // 檢查轉換是否允許
    if (!this.canTransition(to)) {
      this.emit(StateManagerEvents.ERROR, {
        message: `Invalid state transition: ${this.currentState} -> ${to}`,
        code: 'INVALID_STATE_TRANSITION',
        timestamp: Date.now()
      });
      return false;
    }

    const from = this.currentState;
    const timestamp = Date.now();

    // 更新前一個狀態的持續時間
    if (this.stateHistory.length > 0) {
      const lastHistory = this.stateHistory[this.stateHistory.length - 1];
      lastHistory.duration = timestamp - this.lastStateChangeTime;
    }

    // 執行狀態轉換
    this.currentState = to;
    this.lastStateChangeTime = timestamp;

    // 記錄歷史
    this.recordHistory(to, reason);

    // 發送狀態變更事件
    const changeData: StateChangeData = {
      from,
      to,
      timestamp,
      reason
    };

    this.emit(StateManagerEvents.STATE_CHANGE, changeData);

    // 針對特定狀態發送額外事件
    this.emitStateSpecificEvent(to);

    return true;
  }

  /**
   * 記錄狀態歷史
   */
  private recordHistory(state: AssistantState, reason?: string): void {
    const historyEntry: StateHistory = {
      state,
      timestamp: Date.now(),
      reason
    };

    this.stateHistory.push(historyEntry);

    // 限制歷史記錄大小
    if (this.stateHistory.length > this.maxHistorySize) {
      this.stateHistory.shift();
    }
  }

  /**
   * 發送狀態特定事件
   */
  private emitStateSpecificEvent(state: AssistantState): void {
    switch (state) {
      case AssistantState.IDLE:
        this.emit(StateManagerEvents.IDLE, { timestamp: Date.now() });
        break;
      case AssistantState.LISTENING:
        this.emit(StateManagerEvents.LISTENING, { timestamp: Date.now() });
        break;
      case AssistantState.PROCESSING:
        this.emit(StateManagerEvents.PROCESSING, { timestamp: Date.now() });
        break;
      case AssistantState.RESPONDING:
        this.emit(StateManagerEvents.RESPONDING, { timestamp: Date.now() });
        break;
      case AssistantState.ERROR:
        this.emit(StateManagerEvents.ERROR_STATE, { timestamp: Date.now() });
        break;
    }
  }

  /**
   * 重置狀態
   */
  reset(): void {
    this.currentState = AssistantState.UNINITIALIZED;
    this.stateHistory = [];
    this.lastStateChangeTime = Date.now();
    this.recordHistory(AssistantState.UNINITIALIZED, 'reset');
  }

  /**
   * 獲取狀態歷史
   */
  getHistory(): StateHistory[] {
    return [...this.stateHistory];
  }

  /**
   * 獲取最近的狀態歷史
   */
  getRecentHistory(count: number = 10): StateHistory[] {
    return this.stateHistory.slice(-count);
  }

  /**
   * 獲取當前狀態持續時間
   */
  getCurrentStateDuration(): number {
    return Date.now() - this.lastStateChangeTime;
  }

  /**
   * 檢查是否處於特定狀態
   */
  isInState(state: AssistantState): boolean {
    return this.currentState === state;
  }

  /**
   * 檢查是否處於多個狀態之一
   */
  isInAnyState(...states: AssistantState[]): boolean {
    return states.includes(this.currentState);
  }

  /**
   * 獲取狀態統計
   */
  getStateStatistics(): Record<AssistantState, number> {
    const stats: Record<string, number> = {};

    // 初始化所有狀態計數為 0
    Object.values(AssistantState).forEach(state => {
      stats[state] = 0;
    });

    // 統計歷史記錄中的狀態
    this.stateHistory.forEach(history => {
      stats[history.state] = (stats[history.state] || 0) + 1;
    });

    return stats as Record<AssistantState, number>;
  }

  /**
   * 獲取平均狀態持續時間
   */
  getAverageStateDuration(state: AssistantState): number {
    const relevantHistory = this.stateHistory.filter(h => h.state === state && h.duration);

    if (relevantHistory.length === 0) {
      return 0;
    }

    const totalDuration = relevantHistory.reduce((sum, h) => sum + (h.duration || 0), 0);
    return totalDuration / relevantHistory.length;
  }

  /**
   * 導出狀態報告
   */
  exportReport(): {
    currentState: AssistantState;
    currentStateDuration: number;
    statistics: Record<AssistantState, number>;
    recentHistory: StateHistory[];
  } {
    return {
      currentState: this.currentState,
      currentStateDuration: this.getCurrentStateDuration(),
      statistics: this.getStateStatistics(),
      recentHistory: this.getRecentHistory()
    };
  }
}