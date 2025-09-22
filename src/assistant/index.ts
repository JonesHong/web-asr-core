/**
 * SmartAssistant 模組導出
 *
 * 提供智慧語音助手的所有公開 API
 */

import { SmartAssistant } from './SmartAssistant';
import type { AssistantOptions } from './types';

// 導出類別
export { SmartAssistant } from './SmartAssistant';
export { AssistantStateManager, StateManagerEvents } from './AssistantStateManager';

// 導出類型
export * from './types';

// 導出常量
export * from './constants';

/**
 * 工廠函數：創建並初始化智慧語音助手
 *
 * @param options - 助手配置選項
 * @returns Promise<SmartAssistant> - 初始化完成的助手實例
 *
 * @example
 * ```typescript
 * const assistant = await createAssistant({
 *   wakeword: 'hey-jarvis',
 *   language: 'zh-TW'
 * });
 *
 * assistant.on('ready', () => {
 *   console.log('助手已就緒');
 * });
 *
 * assistant.on('transcript', (data) => {
 *   console.log('識別結果:', data.text);
 * });
 * ```
 */
export async function createAssistant(options?: AssistantOptions): Promise<SmartAssistant> {
  const assistant = new SmartAssistant(options);
  await assistant.start();
  return assistant;
}

/**
 * 便利函數：創建預設中文助手
 */
export async function createChineseAssistant(): Promise<SmartAssistant> {
  return createAssistant({
    wakeword: 'hey-jarvis',
    language: 'zh-TW',
    tts: {
      rate: 1.8,
      pitch: 1.0
    },
    stt: {
      language: 'zh-TW',
      continuous: true,
      interimResults: true
    }
  });
}

/**
 * 便利函數：創建預設英文助手
 */
export async function createEnglishAssistant(): Promise<SmartAssistant> {
  return createAssistant({
    wakeword: 'hey-jarvis',
    language: 'en-US',
    tts: {
      rate: 1.0,
      pitch: 1.0
    },
    stt: {
      language: 'en-US',
      continuous: true,
      interimResults: true
    }
  });
}