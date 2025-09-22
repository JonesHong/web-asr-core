/**
 * SmartAssistant 常量定義
 *
 * 定義智慧語音助手的預設值和常量
 */

import { AssistantState } from './types';

/**
 * 預設配置
 */
export const DEFAULT_ASSISTANT_CONFIG = {
  // 語言設定
  language: 'zh-TW',

  // VAD 設定
  vad: {
    threshold: 0.3,  // 降低閾值讓檢測更敏感
    debounceTime: 1000,
    contextSize: 64
  },

  // 喚醒詞設定
  wakewordConfig: {
    model: 'hey-jarvis',
    threshold: 0.6
  },

  // STT 設定
  stt: {
    language: 'zh-TW',
    continuous: true,
    interimResults: true,
    maxAlternatives: 1
  },

  // TTS 設定
  tts: {
    rate: 1.8,
    pitch: 1.0,
    volume: 1.0
  },

  // 計時器設定
  timers: {
    silenceTimeout: 1800,      // 1.8 秒
    maxListeningTime: -1,      // 無限制
    inactivityTimeout: 1800    // 1.8 秒（與靜音超時相同）
  },

  // 其他選項
  autoStart: false,
  debug: false
};

/**
 * 狀態轉換允許表
 * 定義哪些狀態可以轉換到哪些狀態
 */
export const ALLOWED_STATE_TRANSITIONS: Record<AssistantState, AssistantState[]> = {
  [AssistantState.UNINITIALIZED]: [
    AssistantState.INITIALIZING
  ],
  [AssistantState.INITIALIZING]: [
    AssistantState.IDLE,
    AssistantState.ERROR
  ],
  [AssistantState.IDLE]: [
    AssistantState.LISTENING,
    AssistantState.ERROR,
    AssistantState.UNINITIALIZED
  ],
  [AssistantState.LISTENING]: [
    AssistantState.PROCESSING,
    AssistantState.IDLE,
    AssistantState.ERROR
  ],
  [AssistantState.PROCESSING]: [
    AssistantState.RESPONDING,
    AssistantState.LISTENING,
    AssistantState.IDLE,
    AssistantState.ERROR
  ],
  [AssistantState.RESPONDING]: [
    AssistantState.LISTENING,
    AssistantState.IDLE,
    AssistantState.ERROR
  ],
  [AssistantState.ERROR]: [
    AssistantState.IDLE,
    AssistantState.UNINITIALIZED
  ]
};

/**
 * 音訊設定常量
 */
export const AUDIO_CONSTANTS = {
  SAMPLE_RATE: 16000,
  CHANNEL_COUNT: 1,
  VAD_CHUNK_SIZE: 512,       // VAD 音訊塊大小（32ms @ 16kHz）
  WAKEWORD_CHUNK_SIZE: 1280, // 喚醒詞音訊塊大小（80ms @ 16kHz）
  MAX_AUDIO_DURATION: 30000  // 最大音訊持續時間（30 秒）
};

/**
 * 錯誤碼定義
 */
export const ERROR_CODES = {
  // 初始化錯誤
  INIT_FAILED: 'INIT_FAILED',
  MIC_PERMISSION_DENIED: 'MIC_PERMISSION_DENIED',
  BROWSER_NOT_SUPPORTED: 'BROWSER_NOT_SUPPORTED',

  // 服務錯誤
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  VAD_ERROR: 'VAD_ERROR',
  WAKEWORD_ERROR: 'WAKEWORD_ERROR',
  STT_ERROR: 'STT_ERROR',
  TTS_ERROR: 'TTS_ERROR',

  // 狀態錯誤
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  STATE_TIMEOUT: 'STATE_TIMEOUT',

  // 處理錯誤
  COMMAND_PROCESSING_ERROR: 'COMMAND_PROCESSING_ERROR',
  RESPONSE_GENERATION_ERROR: 'RESPONSE_GENERATION_ERROR',

  // 資源錯誤
  MODEL_LOAD_ERROR: 'MODEL_LOAD_ERROR',
  RESOURCE_EXHAUSTED: 'RESOURCE_EXHAUSTED'
};

/**
 * 錯誤解決方案建議
 */
export const ERROR_SOLUTIONS: Record<string, string> = {
  [ERROR_CODES.INIT_FAILED]: '請重新整理頁面並再試一次',
  [ERROR_CODES.MIC_PERMISSION_DENIED]: '請允許麥克風存取權限',
  [ERROR_CODES.BROWSER_NOT_SUPPORTED]: '請使用 Chrome、Edge 或 Firefox 瀏覽器',
  [ERROR_CODES.SERVICE_UNAVAILABLE]: '服務暫時不可用，請稍後再試',
  [ERROR_CODES.VAD_ERROR]: '語音活動檢測出錯，請檢查音訊輸入',
  [ERROR_CODES.WAKEWORD_ERROR]: '喚醒詞檢測出錯，請檢查模型載入',
  [ERROR_CODES.STT_ERROR]: '語音識別服務出錯，請檢查網路連線',
  [ERROR_CODES.TTS_ERROR]: '語音合成服務出錯，請檢查音訊輸出',
  [ERROR_CODES.INVALID_STATE_TRANSITION]: '內部狀態錯誤，請重啟助手',
  [ERROR_CODES.STATE_TIMEOUT]: '操作超時，請重新嘗試',
  [ERROR_CODES.COMMAND_PROCESSING_ERROR]: '指令處理失敗，請重新說一次',
  [ERROR_CODES.RESPONSE_GENERATION_ERROR]: '生成回應失敗，請重試',
  [ERROR_CODES.MODEL_LOAD_ERROR]: '模型載入失敗，請檢查網路連線',
  [ERROR_CODES.RESOURCE_EXHAUSTED]: '系統資源不足，請關閉其他應用程式'
};

/**
 * 日誌等級
 */
export const LOG_LEVELS = {
  DEBUG: 'debug',
  INFO: 'info',
  SUCCESS: 'success',
  WARN: 'warn',
  ERROR: 'error'
} as const;

/**
 * 預設回應
 */
export const DEFAULT_RESPONSES = {
  WAKE_UP: '我在聽',
  SLEEP: '好的，有需要再叫我',
  NOT_UNDERSTOOD: '抱歉，我不太明白你的意思',
  ERROR: '抱歉，發生了錯誤',
  PROCESSING: '讓我想想...',
  TIMEOUT: '沒有聽到您說話，請再說一次'
};