/**
 * SmartAssistant - 智慧語音助手核心類別
 *
 * 整合所有語音服務，提供統一的高階 API
 */

import { BusEnabledEventEmitter } from '../core/BusEnabledEventEmitter';
import { eventBus } from '../core/EventBus';
import { AssistantStateManager } from './AssistantStateManager';

// 匯入服務
import { VadService } from '../services/VadService';
import { WakewordService } from '../services/WakewordService';
import { SpeechService } from '../services/SpeechService';
import { WhisperService } from '../services/WhisperService';
import { TimerService } from '../services/TimerService';
import { AudioCapture } from '../services/audio-capture';

// 匯入事件枚舉
import {
  VadEvents,
  WakewordEvents,
  SpeechEvents,
  TimerEvents,
  WhisperEvents
} from '../types/events';

// 匯入狀態管理器事件
import { StateManagerEvents } from './AssistantStateManager';

// 匯入類型
import {
  type AssistantOptions,
  AssistantState,
  AssistantEvents,
  type CommandProcessor,
  type ErrorHandler,
  type ServiceStatus,
  type AssistantError,
  type TranscriptData,
  type WakewordData,
  type CommandData,
  type ResponseData,
  type LogData,
  type AssistantStatistics
} from './types';

import {
  DEFAULT_ASSISTANT_CONFIG,
  AUDIO_CONSTANTS,
  ERROR_CODES,
  ERROR_SOLUTIONS,
  DEFAULT_RESPONSES,
  LOG_LEVELS
} from './constants';

/**
 * SmartAssistant 主類別
 *
 * 提供簡潔的 API 來創建和管理語音助手
 */
export class SmartAssistant extends BusEnabledEventEmitter<Record<string, any>> {
  // 狀態管理
  private stateManager: AssistantStateManager;

  // 服務實例
  private vadService?: VadService;
  private wakewordService?: WakewordService;
  private speechService?: SpeechService;
  private whisperService?: WhisperService;
  private timerService?: TimerService;
  private audioCapture?: AudioCapture;

  // 配置
  private config: AssistantOptions;

  // 處理器
  private commandProcessor?: CommandProcessor;
  private errorHandler?: ErrorHandler;

  // 狀態標記
  private isInitialized: boolean = false;
  private isAwake: boolean = false;
  private isSpeaking: boolean = false;
  private processingAudio: boolean = false;

  // 音訊緩衝
  private vadBuffer?: Float32Array;
  private vadBufferIndex: number = 0;
  private vadState?: any;  // VadState
  private vadParams?: any; // VadParams
  private wakewordBuffer?: Float32Array;
  private wakewordBufferIndex: number = 0;
  private wakewordState?: any;  // WakewordState
  private wakewordParams?: any; // WakewordParams

  // 語音識別緩衝
  private pendingTranscript?: string;
  private collectingTranscript: boolean = false;
  private vadDetectedRecently: boolean = false;

  // 計時器
  // （已移除 inactivityTimer，只使用靜音計時器）

  // 統計數據
  private statistics: AssistantStatistics = {
    sessionDuration: 0,
    wakewordDetections: 0,
    commandsProcessed: 0,
    errorsRecovered: 0,
    averageResponseTime: 0
  };

  constructor(options: AssistantOptions = {}) {
    super({
      serviceName: 'assistant',
      enabled: true,
      forward: true
    });

    // 版本標記 - 用於確認是否載入新版本
    console.log('🚀 SmartAssistant Version: v0.8.17-stable-timer - Build time:', new Date().toISOString());

    // 合併配置
    this.config = { ...DEFAULT_ASSISTANT_CONFIG, ...options };

    // 初始化狀態管理器
    this.stateManager = new AssistantStateManager();

    // 設置處理器
    this.commandProcessor = options.commandProcessor;
    this.errorHandler = options.errorHandler;

    // 監聽狀態變更
    this.stateManager.on(StateManagerEvents.STATE_CHANGE, (data) => {
      this.emit(AssistantEvents.STATE_CHANGE, data);
      // 移除內部日誌，避免與外部監聽器重複記錄
      // this.log(`狀態變更: ${data.from} -> ${data.to}`, LOG_LEVELS.INFO);
    });

    // 如果設置了自動啟動
    if (this.config.autoStart) {
      this.start().catch(err => this.handleError(err));
    }
  }

  /**
   * 啟動助手
   */
  async start(): Promise<void> {
    try {
      if (this.isInitialized) {
        this.log('助手已經初始化', LOG_LEVELS.WARN);
        return;
      }

      this.log('🚀 開始初始化智慧語音助手...', LOG_LEVELS.INFO);
      this.stateManager.transition(AssistantState.INITIALIZING);

      // 檢查瀏覽器支援
      await this.checkBrowserSupport();

      // 請求麥克風權限
      await this.requestMicrophonePermission();

      // 初始化所有服務
      await this.initializeServices();

      // 設置事件監聽
      this.setupEventListeners();

      this.isInitialized = true;
      this.stateManager.transition(AssistantState.IDLE, 'initialization complete');

      this.emit(AssistantEvents.INITIALIZED, { timestamp: Date.now() });
      this.emit(AssistantEvents.READY, { timestamp: Date.now() });
      this.log('✅ 智慧語音助手初始化完成！', LOG_LEVELS.SUCCESS);

      // 開始音訊擷取
      await this.startAudioCapture();

    } catch (error) {
      this.stateManager.transition(AssistantState.ERROR);
      this.handleError(error as Error, ERROR_CODES.INIT_FAILED);
      throw error;
    }
  }

  /**
   * 停止助手
   */
  async stop(): Promise<void> {
    this.log('🛑 停止智慧語音助手...', LOG_LEVELS.INFO);

    // 停止所有服務
    if (this.audioCapture) {
      await this.audioCapture.stopCapture();
    }

    if (this.speechService) {
      this.speechService.stopListening();
      this.speechService.stop();  // 使用正確的方法名稱
    }

    if (this.timerService) {
      // 停止所有計時器
      this.timerService.stopAll();
    }

    // 清除計時器
    // （已移除 inactivityTimer 相關邏輯）

    // 重置狀態
    this.isAwake = false;
    this.isSpeaking = false;
    this.pendingTranscript = undefined;
    this.collectingTranscript = false;

    this.stateManager.transition(AssistantState.UNINITIALIZED);
    this.isInitialized = false;

    this.log('✅ 助手已停止', LOG_LEVELS.SUCCESS);
  }

  /**
   * 銷毀助手並清理資源
   */
  async destroy(): Promise<void> {
    await this.stop();

    // 移除所有事件監聽
    this.removeAllListeners();

    // 清理服務
    this.vadService = undefined;
    this.wakewordService = undefined;
    this.speechService = undefined;
    this.whisperService = undefined;
    this.timerService = undefined;
    this.audioCapture = undefined;

    this.emit(AssistantEvents.DESTROYED, { timestamp: Date.now() });
    this.log('👋 智慧語音助手已銷毀', LOG_LEVELS.INFO);
  }

  /**
   * 手動喚醒助手
   */
  async wakeUp(): Promise<void> {
    if (!this.isInitialized) {
      this.log('請先初始化助手', LOG_LEVELS.WARN);
      return;
    }

    if (this.stateManager.getState() === AssistantState.IDLE) {
      this.log('🎉 助手已喚醒', LOG_LEVELS.SUCCESS);
      await this.handleWakeword({ word: 'manual', score: 1.0, timestamp: Date.now() });
    } else {
      this.log('助手已經在聆聽中', LOG_LEVELS.INFO);
    }
  }

  /**
   * 讓助手進入休眠
   */
  sleep(): void {
    if (!this.isInitialized) {
      return;
    }

    if (this.isAwake) {
      this.log('😴 助手進入休眠', LOG_LEVELS.INFO);
      this.enterIdleState();
    }
  }

  /**
   * 處理指令
   */
  async processCommand(command: string): Promise<void> {
    try {
      this.stateManager.transition(AssistantState.PROCESSING);
      this.statistics.commandsProcessed++;

      // 暫停 VAD 服務，處理指令時不需要檢測語音
      if (this.vadService) {
        this.vadService.pause();
        this.log('⏸️ 已暫停 VAD 檢測', LOG_LEVELS.DEBUG);
      }

      const startTime = Date.now();

      // 檢查內建指令
      if (this.isStopCommand(command)) {
        this.sleep();
        return;
      }

      // 使用自定義處理器或預設處理
      let response: string;
      if (this.commandProcessor) {
        const result = await this.commandProcessor(command, {
          timestamp: Date.now(),
          language: this.config.language
        });

        response = typeof result === 'string' ? result : result.text;
      } else {
        response = this.getDefaultResponse(command);
      }

      // 更新平均響應時間
      const responseTime = Date.now() - startTime;
      this.updateAverageResponseTime(responseTime);

      // 發送指令事件
      const commandData: CommandData = {
        command,
        response,
        timestamp: Date.now()
      };
      this.emit(AssistantEvents.COMMAND, commandData);

      // 播放回應
      await this.speak(response);

    } catch (error) {
      this.handleError(error as Error, ERROR_CODES.COMMAND_PROCESSING_ERROR);
    }
  }

  /**
   * 語音合成
   */
  private async speak(text: string): Promise<void> {
    if (!this.speechService) {
      return;
    }

    this.stateManager.transition(AssistantState.RESPONDING);
    this.isSpeaking = true;

    // 停止靜音計時器，避免在回應期間觸發超時
    if (this.timerService) {
      this.timerService.stop('silenceTimer');
      this.log('⏹️ 已停止靜音計時器', LOG_LEVELS.DEBUG);
    }

    // 暫停 VAD 服務，避免在 TTS 播放時檢測
    if (this.vadService) {
      this.vadService.pause();
      this.log('⏸️ 已暫停 VAD 檢測', LOG_LEVELS.DEBUG);
    }

    const responseData: ResponseData = {
      text,
      timestamp: Date.now()
    };
    this.emit(AssistantEvents.RESPONSE, responseData);

    return new Promise((resolve) => {
      const handleEnd = () => {
        this.isSpeaking = false;
        this.speechService?.off(SpeechEvents.TTS_END, handleEnd);

        // 回應結束後，如果助手仍在喚醒狀態，應該返回聆聽狀態
        // 這確保持續的對話體驗
        if (this.isAwake) {
          // 恢復 VAD 服務
          if (this.vadService) {
            this.vadService.resume();
            this.log('▶️ 已恢復 VAD 檢測', LOG_LEVELS.DEBUG);
          }
          this.stateManager.transition(AssistantState.LISTENING);
          // 回到聆聽狀態後立即啟動靜音倒數計時
          this.startSilenceTimer();
        } else {
          // 恢復喚醒詞服務
          if (this.wakewordService) {
            this.wakewordService.resume();
            this.log('▶️ 已恢復喚醒詞檢測', LOG_LEVELS.DEBUG);
          }
          // 恢復 VAD 服務
          if (this.vadService) {
            this.vadService.resume();
            this.log('▶️ 已恢復 VAD 檢測', LOG_LEVELS.DEBUG);
          }
          this.stateManager.transition(AssistantState.IDLE);
        }

        resolve();
      };

      this.speechService!.on(SpeechEvents.TTS_END, handleEnd);
      this.speechService!.speak(text, this.config.tts);
    });
  }

  // === 私有方法 ===

  /**
   * 檢查瀏覽器支援
   */
  private async checkBrowserSupport(): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('瀏覽器不支援麥克風存取');
    }
  }

  /**
   * 請求麥克風權限
   */
  private async requestMicrophonePermission(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE
        }
      });
      stream.getTracks().forEach(track => track.stop());
      this.log('✅ 麥克風權限已獲得', LOG_LEVELS.SUCCESS);
    } catch (error) {
      throw new Error('麥克風權限被拒絕');
    }
  }

  /**
   * 初始化所有服務
   */
  private async initializeServices(): Promise<void> {
    // VAD 服務
    this.vadService = new VadService(this.config.vad);
    await this.vadService.initialize();

    // 喚醒詞服務
    this.wakewordService = new WakewordService(this.config.wakewordConfig);
    const wakewords = Array.isArray(this.config.wakeword)
      ? this.config.wakeword
      : [this.config.wakeword || 'hey-jarvis'];
    await this.wakewordService.initialize(wakewords);

    // Speech 服務
    this.log('🔎 正在初始化 Speech 服務...', LOG_LEVELS.INFO);
    this.speechService = new SpeechService();

    // 等待 SpeechService 就緒（SpeechService 構造函數會自動調用 initialize）
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.log('❌ Speech 服務初始化超時', LOG_LEVELS.ERROR);
        reject(new Error('Speech service initialization timeout'));
      }, 5000);

      this.speechService!.once('ready', (data: any) => {
        clearTimeout(timeout);
        this.log(`✅ Speech API 初始化成功`, LOG_LEVELS.SUCCESS);
        this.log(`TTS 支援: ${data.ttsSupported}, STT 支援: ${data.sttSupported}`, LOG_LEVELS.INFO);

        // 發送可用語音列表
        if (data.ttsSupported && data.voices) {
          this.emit(AssistantEvents.TTS_VOICES, data.voices);
        }

        resolve();
      });

      // SpeechService 的構造函數已經調用了 initialize，不需要再調用
      // 但如果 5 秒內沒有收到 ready 事件，則超時
    });

    // Timer 服務
    this.timerService = new TimerService();

    // 音訊擷取
    this.audioCapture = new AudioCapture();
  }

  /**
   * 設置事件監聽器
   */
  private setupEventListeners(): void {
    // 監聽 EventBus 上的服務事件
    eventBus.on(WakewordEvents.WAKEWORD_DETECTED, async (event) => {
      await this.handleWakeword(event.data);
    });
    eventBus.on(VadEvents.SPEECH_START, () => {
      this.handleSpeechStart();
    });
    eventBus.on(VadEvents.SPEECH_END, () => {
      this.handleSpeechEnd();
    });

    // 監聽 Speech Service 的 STT 事件
    eventBus.on(SpeechEvents.STT_RESULT, (event) => {
      this.handleTranscript(event.data);
    });

    // STT 啟動和停止事件
    eventBus.on(SpeechEvents.STT_START, (event) => {
      this.log(`🎤 開始語音識別 (語言: ${event.data?.language})`, LOG_LEVELS.INFO);
      // 不需要再轉發，因為 SpeechService 已經發射到 EventBus
    });

    eventBus.on(SpeechEvents.STT_END, () => {
      this.log('✅ STT 服務已停止', LOG_LEVELS.INFO);
      // 不需要再轉發，因為 SpeechService 已經發射到 EventBus
    });

    // TTS 事件
    eventBus.on(SpeechEvents.TTS_START, () => {
      this.log('🔊 開始播放語音', LOG_LEVELS.INFO);
      this.isSpeaking = true;
    });

    eventBus.on(SpeechEvents.TTS_END, () => {
      this.log('🔇 語音播放完成', LOG_LEVELS.INFO);
      this.isSpeaking = false;
    });

    // Speech Service 錯誤事件
    eventBus.on(SpeechEvents.ERROR, (event) => {
      const errorMessage = event.data?.error || JSON.stringify(event.data);
      this.log(`❌ ${event.data?.type?.toUpperCase() || 'Speech'} 錯誤: ${errorMessage}`, LOG_LEVELS.ERROR);

      // 如果是 STT 錯誤且在聆聽狀態，可能需要重新啟動 STT
      if (event.data?.type === 'stt' && this.isAwake && this.stateManager.getState() === AssistantState.LISTENING) {
        this.log('⚠️ STT 發生錯誤，保持聆聽狀態', LOG_LEVELS.WARN);
        // 計時器繼續運行，等待超時或使用者重新說話
      }
    });

    eventBus.on(TimerEvents.TIMEOUT, (event) => {
      console.log(`⏰ [TimerService] 收到 TIMEOUT 事件:`, event.data);
      this.handleTimeout(event.data);
    });

    // 音訊數據處理
    if (this.audioCapture) {
      this.audioCapture.onAudioData(this.processAudioData.bind(this));
    }
  }

  /**
   * 處理音訊數據
   */
  private async processAudioData(audioData: Float32Array): Promise<void> {
    if (this.processingAudio) return;
    this.processingAudio = true;

    try {
      const state = this.stateManager.getState();

      // 計算音訊音量供除錯（已關閉）
      // const maxAbs = Math.max(...audioData.map(Math.abs));
      // if (maxAbs > 0.01) {
      //   this.log(`🎵 音訊資料: 最大振幅=${maxAbs.toFixed(4)}, 長度=${audioData.length}, 狀態=${state}`, LOG_LEVELS.DEBUG);
      // }

      // 在閒置狀態處理喚醒詞
      if (state === AssistantState.IDLE && this.wakewordService) {
        await this.processWakewordAudio(audioData);
      }

      // 在聆聽狀態處理 VAD（狀態必須是 LISTENING，不只是 isAwake）
      if (state === AssistantState.LISTENING && this.vadService) {
        await this.processVadAudio(audioData);
      }
    } finally {
      this.processingAudio = false;
    }
  }

  /**
   * 處理喚醒詞音訊
   */
  private async processWakewordAudio(audioData: Float32Array): Promise<void> {
    if (!this.wakewordService) return;

    // 初始化緩衝區
    if (!this.wakewordBuffer) {
      this.wakewordBuffer = new Float32Array(AUDIO_CONSTANTS.WAKEWORD_CHUNK_SIZE);
    }

    // 填充緩衝區
    const remainingSpace = this.wakewordBuffer.length - this.wakewordBufferIndex;
    const copyLength = Math.min(audioData.length, remainingSpace);

    this.wakewordBuffer.set(
      audioData.slice(0, copyLength),
      this.wakewordBufferIndex
    );
    this.wakewordBufferIndex += copyLength;

    // 處理完整的塊
    if (this.wakewordBufferIndex >= this.wakewordBuffer.length) {
      // 獲取當前的喚醒詞模型
      const currentWakeword = Array.isArray(this.config.wakeword)
        ? this.config.wakeword[0]
        : this.config.wakeword || 'hey-jarvis';

      // 初始化狀態和參數
      if (!this.wakewordState) {
        this.wakewordState = this.wakewordService.createState(currentWakeword);
      }
      if (!this.wakewordParams) {
        this.wakewordParams = this.wakewordService.createParams(currentWakeword);
      }

      // 處理音訊
      const result = await this.wakewordService.process(
        this.wakewordState,
        this.wakewordBuffer,
        { ...this.wakewordParams, wakeword: currentWakeword }
      );
      this.wakewordState = result.state;
      this.wakewordBufferIndex = 0;
    }
  }

  /**
   * 處理 VAD 音訊
   */
  private async processVadAudio(audioData: Float32Array): Promise<void> {
    if (!this.vadService) return;

    // 初始化緩衝區
    if (!this.vadBuffer) {
      this.vadBuffer = new Float32Array(AUDIO_CONSTANTS.VAD_CHUNK_SIZE);
      this.log(`🎤 VAD 緩衝區已初始化: ${this.vadBuffer.length} 樣本`, LOG_LEVELS.DEBUG);
    }

    // 填充緩衝區
    const remainingSpace = this.vadBuffer.length - this.vadBufferIndex;
    const copyLength = Math.min(audioData.length, remainingSpace);

    this.vadBuffer.set(audioData.slice(0, copyLength), this.vadBufferIndex);
    this.vadBufferIndex += copyLength;

    // 處理完整的塊
    if (this.vadBufferIndex >= this.vadBuffer.length) {
      // VAD 需要狀態和參數
      if (!this.vadState) {
        this.vadState = this.vadService.createState();
        this.log('🎤 VAD 狀態已創建', LOG_LEVELS.DEBUG);
      }
      if (!this.vadParams) {
        this.vadParams = this.vadService.createParams();
        // 設置 VAD 閾值
        if (this.vadParams) {
          this.vadParams.threshold = this.config.vad?.threshold || 0.5;
          this.log(`🎤 VAD 參數已設置: 閾值=${this.vadParams.threshold}`, LOG_LEVELS.DEBUG);
        }
      }

      const result = await this.vadService.process(
        this.vadState,
        this.vadBuffer,
        this.vadParams
      );
      this.vadState = result.state;

      // 記錄 VAD 結果供除錯（已關閉以減少干擾）
      // this.log(`🎤 VAD 結果: 語音=${result.detected}, 分數=${result.score?.toFixed(3)}, 閾值=${this.vadParams?.threshold || 0.5}`, LOG_LEVELS.DEBUG);

      // 處理結果
      if (result.detected) {
        this.emit(AssistantEvents.VAD_SPEAKING, { probability: result.score });
        // 觸發語音開始事件（如果還沒開始）
        if (!this.collectingTranscript) {
          this.handleSpeechStart();
        }
      } else {
        this.emit(AssistantEvents.VAD_SILENCE, { probability: result.score });
        // 觸發語音結束事件（如果正在收集）
        if (this.collectingTranscript) {
          this.handleSpeechEnd();
        }
      }

      this.vadBufferIndex = 0;
    }
  }

  /**
   * 開始音訊擷取
   */
  private async startAudioCapture(): Promise<void> {
    if (!this.audioCapture) return;

    this.log('🎤 開始音訊擷取', LOG_LEVELS.DEBUG);
    await this.audioCapture.startCapture({
      sampleRate: AUDIO_CONSTANTS.SAMPLE_RATE,
      channelCount: AUDIO_CONSTANTS.CHANNEL_COUNT,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    });
    this.log('✅ 音訊擷取已開始', LOG_LEVELS.SUCCESS);
  }

  // === 事件處理器 ===

  /**
   * 處理喚醒詞檢測
   */
  private async handleWakeword(data: WakewordData): Promise<void> {
    this.log(`[handleWakeword] 開始處理喚醒詞事件`, LOG_LEVELS.INFO);

    if (this.stateManager.getState() !== AssistantState.IDLE) {
      this.log(`[handleWakeword] 狀態不是 IDLE，忽略喚醒詞`, LOG_LEVELS.WARN);
      return;
    }

    this.log(`🎯 檢測到喚醒詞 "${data.word}" (信心度: ${data.score.toFixed(2)})`, LOG_LEVELS.SUCCESS);
    this.statistics.wakewordDetections++;

    this.isAwake = true;
    this.stateManager.transition(AssistantState.LISTENING, 'wakeword detected');

    // 暫停喚醒詞服務，避免在 LISTENING 狀態下重複觸發
    if (this.wakewordService) {
      this.wakewordService.pause();
      this.log('⏸️ 已暫停喚醒詞檢測', LOG_LEVELS.DEBUG);
    }

    // 初始化 VAD 狀態以確保新的聆聽會話
    this.vadBufferIndex = 0;

    // 立即創建 VAD 狀態和參數，不要等到第一個音頻數據
    if (this.vadService) {
      this.vadState = this.vadService.createState();
      this.log('🎤 VAD 狀態已創建', LOG_LEVELS.DEBUG);

      if (!this.vadParams) {
        this.vadParams = this.vadService.createParams();
        // 設置 VAD 閾值
        if (this.vadParams) {
          this.vadParams.threshold = this.config.vad?.threshold || 0.5;
          this.log('🎤 VAD 參數已設置: 閾值=' + this.vadParams.threshold, LOG_LEVELS.DEBUG);
        }
      }
      this.log('🎤 VAD 已準備就緒', LOG_LEVELS.DEBUG);
    }

    // 清除待處理的 transcript
    this.pendingTranscript = undefined;
    this.collectingTranscript = false;

    // 開始 STT
    this.log(`[handleWakeword] 檢查 SpeechService: ${this.speechService ? '存在' : '不存在'}`, LOG_LEVELS.INFO);

    if (this.speechService) {
      this.log('🎤 正在啟動 STT 服務...', LOG_LEVELS.INFO);
      try {
        this.log(`[handleWakeword] 調用 startListening，參數: ${JSON.stringify(this.config.stt)}`, LOG_LEVELS.INFO);
        await this.speechService.startListening(this.config.stt);
        this.log('✅ STT 服務已啟動', LOG_LEVELS.SUCCESS);
      } catch (error) {
        this.log(`❌ STT 啟動失敗: ${error}`, LOG_LEVELS.ERROR);
        console.error('[handleWakeword] STT start error:', error);
      }
    } else {
      this.log('⚠️ SpeechService 不存在！', LOG_LEVELS.ERROR);
      console.error('[handleWakeword] this.speechService is undefined!');
    }

    // 在 VAD 準備好後才啟動靜音倒數計時
    // 這樣可以避免 VAD 還沒準備好就開始計時的問題
    this.startSilenceTimer();

    this.emit(AssistantEvents.WAKEWORD, data);
    this.emit(AssistantEvents.WAKE_UP, { timestamp: Date.now() });
  }

  /**
   * 處理語音開始 - VAD 檢測
   * 混用控制策略第一層：VAD 提供即時的語音活動檢測
   * 優點：低延遲，快速響應
   * 缺點：可能誤判噪音為語音
   */
  private handleSpeechStart(): void {
    if (!this.isAwake || this.isSpeaking) return;

    // 只在第一次檢測到時記錄
    if (!this.collectingTranscript) {
      this.log('🎤 檢測到語音活動', LOG_LEVELS.INFO);
      this.collectingTranscript = true;
    }

    // 檢測到語音活動，重置靜音計時器
    // VAD 作為輔助，提供即時的語音活動檢測
    if (this.timerService) {
      this.resetSilenceTimer();
      // 只在第一次記錄，避免日誌過多
      if (!this.vadDetectedRecently) {
        this.log('⏱️ 已重置靜音計時器（VAD 檢測）', LOG_LEVELS.DEBUG);
        this.vadDetectedRecently = true;
        // 500ms 後重置標記，允許再次記錄
        setTimeout(() => { this.vadDetectedRecently = false; }, 500);
      }
    }

    // 清除待處理的 transcript
    this.pendingTranscript = undefined;
  }

  /**
   * 處理語音結束
   */
  private handleSpeechEnd(): void {
    // 關閉調試日誌以減少干擾
    // this.log('[handleSpeechEnd] 調用，isAwake=' + this.isAwake + ', isSpeaking=' + this.isSpeaking, LOG_LEVELS.INFO);

    if (!this.isAwake || this.isSpeaking) return;

    // this.log('🔇 語音活動結束', LOG_LEVELS.INFO);

    // 啟動靜音計時器
    this.startSilenceTimer();
  }

  /**
   * 處理語音識別結果
   * 混用控制策略第二層：STT 確認實際語音內容
   * 優點：準確，只在有實際語音內容時才重置
   * 缺點：有延遲，串流模式下才能即時響應
   *
   * 混用邏輯：
   * 1. VAD 提供即時檢測，立即重置計時器防止誤判靜音
   * 2. STT 提供確認，當收到實際文字時再次重置計時器
   * 3. 兩者互補：VAD 處理開始階段，STT 處理持續說話階段
   */
  private handleTranscript(data: any): void {
    // TTS播放期間忽略STT結果
    if (this.isSpeaking) {
      return;
    }

    // 如果沒有喚醒，也忽略
    if (!this.isAwake) {
      return;
    }

    // 檢查資料是否有效
    if (!data || !data.transcript) {
      this.log('⚠️ 收到空的 STT 結果', LOG_LEVELS.WARN);
      return;
    }

    const transcriptData: TranscriptData = {
      text: data.transcript,
      isFinal: data.isFinal,
      confidence: data.confidence || 0,
      timestamp: Date.now()
    };

    this.emit(AssistantEvents.TRANSCRIPT, transcriptData);

    // 混用控制：STT 收到有效內容時也重置計時器
    // VAD 提供即時檢測，STT 提供確認（有實際語音內容）
    if (data.transcript && data.transcript.trim() && this.timerService) {
      this.resetSilenceTimer();
      // 使用節流避免過多日誌（與 VAD 共用節流標記）
      if (!this.vadDetectedRecently) {
        this.log('⏱️ 已重置靜音計時器（STT 確認）', LOG_LEVELS.DEBUG);
        this.vadDetectedRecently = true;
        setTimeout(() => { this.vadDetectedRecently = false; }, 500);
      }
    }

    if (data.isFinal) {
      this.log(`💬 最終識別: "${data.transcript}"`, LOG_LEVELS.SUCCESS);
      this.collectingTranscript = false;

      // 直接處理最終結果，不等待靜音計時器
      if (data.transcript && data.transcript.trim()) {
        this.log(`🚀 立即處理指令: "${data.transcript}"`, LOG_LEVELS.INFO);
        this.processCommand(data.transcript);
        // 清除 pendingTranscript 避免重複處理
        this.pendingTranscript = undefined;
      }
    } else {
      // 中間識別結果，儲存為暫時的文字
      // 如果計時器歸零時有這些文字，就應該處理而不是返回閒置
      if (data.transcript && data.transcript.trim()) {
        this.pendingTranscript = data.transcript;
      }
    }
  }

  /**
   * 處理計時器超時
   */
  private handleTimeout(data: any): void {
    if (data.id === 'silenceTimer') {
      if (this.pendingTranscript) {
        // 有待處理的文字，進入處理狀態
        const transcript = this.pendingTranscript;
        this.pendingTranscript = undefined;
        this.log(`✅ 靜音確認，檢測到待處理文字: "${transcript}"`, LOG_LEVELS.SUCCESS);
        this.log(`🔄 進入處理狀態`, LOG_LEVELS.INFO);
        // 處理指令時，保持 isAwake 狀態不變
        // 這樣在 responding 後會回到 listening
        this.processCommand(transcript);
      } else {
        // 沒有待處理的文字，返回閒置
        this.log(`⏰ 靜音超時，無待處理文字，返回閒置`, LOG_LEVELS.INFO);
        this.sleep();
      }
    }
  }

  /**
   * 啟動靜音計時器（只在初次創建時使用）
   */
  private startSilenceTimer(): void {
    if (!this.timerService || !this.isAwake) {
      return;
    }

    const timeout = this.config.timers?.silenceTimeout || DEFAULT_ASSISTANT_CONFIG.timers.silenceTimeout;

    // 檢查計時器是否已在運行
    const isActive = this.timerService.isActive('silenceTimer');
    if (!isActive) {
      console.log(`⏱️ [startSilenceTimer] 創建新的靜音倒數計時器: ${timeout}ms`);
      this.timerService.createTimer(
        'silenceTimer',
        timeout,
        100
      );
      this.timerService.start('silenceTimer');
    }
    // 如果已在運行，不做任何事（避免無限循環）
  }

  /**
   * 重置靜音計時器（VAD/STT 檢測到活動時使用）
   */
  private resetSilenceTimer(): void {
    if (!this.timerService || !this.isAwake) {
      return;
    }

    // 檢查計時器是否存在（不管是否運行中）
    const timerState = this.timerService.getTimerState('silenceTimer');
    if (timerState) {
      // 計時器存在，重置並重新啟動
      this.timerService.reset('silenceTimer');
      this.timerService.start('silenceTimer');
    } else {
      // 計時器不存在，創建新的
      this.startSilenceTimer();
    }
  }

  // 已移除無活動計時器相關方法
  // 現在只使用靜音倒數計時器

  /**
   * 進入閒置狀態
   */
  private enterIdleState(): void {
    this.isAwake = false;
    this.pendingTranscript = undefined;
    this.collectingTranscript = false;

    // 停止 STT
    if (this.speechService) {
      this.speechService.stopListening();
    }

    // 清除計時器
    if (this.timerService) {
      this.timerService.stopAll();
    }

    // 恢復喚醒詞服務，以便下次喚醒
    if (this.wakewordService) {
      this.wakewordService.resume();
      this.log('▶️ 已恢復喚醒詞檢測', LOG_LEVELS.DEBUG);
    }

    // 改變狀態到 IDLE
    this.stateManager.transition(AssistantState.IDLE, 'entering idle');

    // 重置緩衝區
    this.vadBufferIndex = 0;
    this.wakewordBufferIndex = 0;

    this.emit(AssistantEvents.SLEEP, { timestamp: Date.now() });
  }

  // === 工具方法 ===

  /**
   * 檢查是否為停止指令
   */
  private isStopCommand(command: string): boolean {
    const stopWords = ['停止', '結束', '休眠', '睡覺', '再見', '拜拜'];
    return stopWords.some(word => command.includes(word));
  }

  /**
   * 獲取預設回應
   */
  private getDefaultResponse(command: string): string {
    if (command.includes('時間')) {
      return `現在時間是 ${new Date().toLocaleTimeString('zh-TW')}`;
    }
    if (command.includes('日期')) {
      return `今天是 ${new Date().toLocaleDateString('zh-TW')}`;
    }
    if (command.includes('你好')) {
      return '你好！有什麼可以幫助你的嗎？';
    }
    return DEFAULT_RESPONSES.NOT_UNDERSTOOD;
  }

  /**
   * 更新平均響應時間
   */
  private updateAverageResponseTime(newTime: number): void {
    const count = this.statistics.commandsProcessed;
    const oldAvg = this.statistics.averageResponseTime;
    this.statistics.averageResponseTime = (oldAvg * (count - 1) + newTime) / count;
  }

  /**
   * 處理錯誤
   */
  private handleError(error: Error, code?: string): void {
    const assistantError: AssistantError = {
      ...error,
      code,
      service: 'assistant',
      recoverable: true,
      solution: code ? ERROR_SOLUTIONS[code] : '請重試',
      timestamp: Date.now()
    };

    this.emit(AssistantEvents.ERROR, assistantError);

    if (this.errorHandler) {
      this.errorHandler(assistantError);
    }

    this.log(`❌ 錯誤: ${error.message}`, LOG_LEVELS.ERROR);
  }

  /**
   * 記錄日誌
   */
  private log(message: string, level: string = LOG_LEVELS.INFO): void {
    if (!this.config.debug && level === LOG_LEVELS.DEBUG) {
      return;
    }

    const logData: LogData = {
      message,
      level: level as any,
      timestamp: Date.now(),
      service: 'assistant'
    };

    this.emit(AssistantEvents.LOG, logData);

    // 輸出到控制台
    if (this.config.debug) {
      console.log(`[SmartAssistant] ${message}`);
    }
  }

  // === 公開方法 ===

  /**
   * 獲取當前狀態
   */
  getState(): AssistantState {
    return this.stateManager.getState();
  }

  /**
   * 檢查是否在聆聽
   */
  isListening(): boolean {
    return this.stateManager.getState() === AssistantState.LISTENING;
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<AssistantOptions>): void {
    this.config = { ...this.config, ...config };
    this.log('配置已更新', LOG_LEVELS.INFO);
  }

  /**
   * 獲取統計數據
   */
  getStatistics(): AssistantStatistics {
    return {
      ...this.statistics,
      sessionDuration: Date.now() - (this.statistics.sessionDuration || Date.now())
    };
  }

  /**
   * 獲取服務狀態
   */
  getServiceStatus(): ServiceStatus {
    return {
      vad: this.vadService ? 'ready' : 'uninitialized',
      wakeword: this.wakewordService ? 'ready' : 'uninitialized',
      stt: this.speechService ? 'ready' : 'uninitialized',
      tts: this.speechService ? 'ready' : 'uninitialized',
      whisper: this.whisperService ? 'ready' : 'uninitialized'
    };
  }
}