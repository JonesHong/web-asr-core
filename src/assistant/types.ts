/**
 * SmartAssistant 類型定義
 *
 * 定義智慧語音助手的所有類型、介面和枚舉
 */

// 這些服務選項類型實際上定義在服務文件中，不在 types 中
// 我們直接定義簡化版本，避免循環依賴

/**
 * 助手狀態枚舉
 */
export enum AssistantState {
  UNINITIALIZED = 'uninitialized',
  INITIALIZING = 'initializing',
  IDLE = 'idle',           // 等待喚醒詞
  LISTENING = 'listening', // 聆聽用戶語音
  PROCESSING = 'processing', // 處理指令
  RESPONDING = 'responding', // TTS 回應
  ERROR = 'error'
}

/**
 * 助手事件枚舉
 * 擴展現有事件系統
 */
export enum AssistantEvents {
  // 生命週期事件
  READY = 'assistant:ready',
  INITIALIZED = 'assistant:initialized',
  DESTROYED = 'assistant:destroyed',

  // 狀態事件
  STATE_CHANGE = 'assistant:state-change',

  // 交互事件
  WAKEWORD = 'assistant:wakeword',
  TRANSCRIPT = 'assistant:transcript',
  COMMAND = 'assistant:command',
  RESPONSE = 'assistant:response',

  // 控制事件
  WAKE_UP = 'assistant:wake-up',
  SLEEP = 'assistant:sleep',

  // 錯誤事件
  ERROR = 'assistant:error',

  // 調試事件
  LOG = 'assistant:log',

  // TTS 事件
  TTS_VOICES = 'assistant:tts-voices',

  // VAD 事件（SmartAssistant 內部使用）
  VAD_SPEAKING = 'assistant:vad-speaking',
  VAD_SILENCE = 'assistant:vad-silence'
}

/**
 * TTS 設定
 */
export interface TTSSettings {
  voice?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  language?: string;
}

/**
 * STT 設定
 */
export interface STTSettings {
  language?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxAlternatives?: number;
}

/**
 * 計時器設定
 */
export interface TimerSettings {
  silenceTimeout?: number;      // 靜音超時（毫秒）
  maxListeningTime?: number;    // 最大聆聽時間（毫秒，-1 表示無限）
  inactivityTimeout?: number;   // 無活動超時（毫秒）
}

/**
 * 助手配置選項
 */
export interface AssistantOptions {
  // 基本設定
  wakeword?: string | string[];  // 喚醒詞
  language?: string;             // 語言設定

  // 服務配置（簡化版本，避免循環依賴）
  vad?: {
    threshold?: number;
    debounceTime?: number;
    contextSize?: number;
  };
  wakewordConfig?: {
    model?: string;
    threshold?: number;
    thresholds?: Record<string, number>;
  };
  whisper?: {
    model?: string;
    temperature?: number;
    maxNewTokens?: number;
  };

  // 語音設定
  tts?: TTSSettings;
  stt?: STTSettings;

  // 計時器設定
  timers?: TimerSettings;

  // 進階選項
  commandProcessor?: CommandProcessor;
  errorHandler?: ErrorHandler;
  autoStart?: boolean;
  debug?: boolean;
}

/**
 * 指令處理器類型
 */
export type CommandProcessor = (
  command: string,
  context?: CommandContext
) => Promise<string | CommandResponse>;

/**
 * 指令上下文
 */
export interface CommandContext {
  confidence?: number;
  timestamp?: number;
  language?: string;
  previousCommands?: string[];
}

/**
 * 指令回應
 */
export interface CommandResponse {
  text: string;
  speak?: boolean;
  action?: string;
  data?: any;
}

/**
 * 錯誤處理器類型
 */
export type ErrorHandler = (error: AssistantError) => void;

/**
 * 助手錯誤
 */
export interface AssistantError extends Error {
  code?: string;
  service?: string;
  recoverable?: boolean;
  solution?: string;
  timestamp?: number;
}

/**
 * 狀態變更事件數據
 */
export interface StateChangeData {
  from: AssistantState;
  to: AssistantState;
  timestamp: number;
  reason?: string;
}

/**
 * 語音識別事件數據
 */
export interface TranscriptData {
  text: string;
  isFinal: boolean;
  confidence?: number;
  timestamp: number;
}

/**
 * 喚醒詞事件數據
 */
export interface WakewordData {
  word: string;
  score: number;
  timestamp: number;
}

/**
 * 指令事件數據
 */
export interface CommandData {
  command: string;
  response?: string;
  timestamp: number;
}

/**
 * 回應事件數據
 */
export interface ResponseData {
  text: string;
  duration?: number;
  timestamp: number;
}

/**
 * 日誌事件數據
 */
export interface LogData {
  message: string;
  level: 'info' | 'warn' | 'error' | 'debug' | 'success';
  timestamp: number;
  service?: string;
}

/**
 * 狀態轉換規則
 */
export interface StateTransition {
  from: AssistantState | AssistantState[];
  to: AssistantState;
  condition?: () => boolean;
  action?: () => void;
}

/**
 * 狀態歷史記錄
 */
export interface StateHistory {
  state: AssistantState;
  timestamp: number;
  duration?: number;
  reason?: string;
}

/**
 * 服務狀態
 */
export interface ServiceStatus {
  vad: 'ready' | 'active' | 'error' | 'uninitialized';
  wakeword: 'ready' | 'listening' | 'error' | 'uninitialized';
  stt: 'ready' | 'listening' | 'error' | 'uninitialized';
  tts: 'ready' | 'speaking' | 'error' | 'uninitialized';
  whisper?: 'ready' | 'processing' | 'error' | 'uninitialized';
}

/**
 * 助手統計數據
 */
export interface AssistantStatistics {
  sessionDuration: number;
  wakewordDetections: number;
  commandsProcessed: number;
  errorsRecovered: number;
  averageResponseTime: number;
}