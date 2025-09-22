# SmartAssistant 設計文檔

## 📋 專案概述

SmartAssistant 是 WebASRCore 的高階封裝層，提供簡潔的智慧語音助手 API。它將複雜的底層服務（VAD、喚醒詞、語音識別、TTS）整合成易用的統一介面。

### 核心原則
- **MVP 原則**：最小可行產品，不過度設計
- **組合模式**：重用現有服務，不改動底層
- **事件驅動**：基於現有 EventBus 架構
- **無狀態設計**：狀態集中管理，服務保持無狀態

## 🏗️ 系統架構

### 層級結構

```
┌─────────────────────────────────────────┐
│          Application Layer              │
│     (使用 SmartAssistant API)           │
└─────────────────────────────────────────┘
                    ↕
┌─────────────────────────────────────────┐
│         SmartAssistant Layer            │ ← 新增層
│  - SmartAssistant (主類)                │
│  - AssistantStateManager (狀態管理)      │
└─────────────────────────────────────────┘
                    ↕
┌─────────────────────────────────────────┐
│      Event System (EventBus)            │ ← 現有
│  - 全域事件總線                          │
│  - BusEnabledEventEmitter               │
└─────────────────────────────────────────┘
                    ↕
┌─────────────────────────────────────────┐
│        Service Layer (現有)             │
│  - VadService                           │
│  - WakewordService                      │
│  - SpeechService (STT/TTS)              │
│  - WhisperService                       │
│  - TimerService                         │
│  - AudioCapture                         │
└─────────────────────────────────────────┘
```

### 類別關係圖

```mermaid
classDiagram
    class SmartAssistant {
        -stateManager: AssistantStateManager
        -services: Map<string, Service>
        -config: AssistantConfig
        +constructor(options)
        +start(): Promise<void>
        +stop(): Promise<void>
        +wakeUp(): void
        +sleep(): void
        +processCommand(text): Promise<void>
        +on(event, handler): void
        +off(event, handler): void
        +destroy(): Promise<void>
    }

    class AssistantStateManager {
        -currentState: AssistantState
        -stateHistory: StateHistory[]
        -transitions: Map<string, StateTransition>
        +transition(to): boolean
        +canTransition(to): boolean
        +getState(): AssistantState
        +reset(): void
    }

    class BusEnabledEventEmitter {
        <<existing>>
        +on(event, handler): void
        +off(event, handler): void
        +emit(event, data): void
    }

    SmartAssistant --|> BusEnabledEventEmitter
    SmartAssistant --> AssistantStateManager
    SmartAssistant --> VadService
    SmartAssistant --> WakewordService
    SmartAssistant --> SpeechService
```

## 🔄 狀態管理

### 狀態定義

```typescript
enum AssistantState {
  UNINITIALIZED = 'uninitialized',
  INITIALIZING = 'initializing',
  IDLE = 'idle',           // 等待喚醒詞
  LISTENING = 'listening', // 聆聽用戶語音
  PROCESSING = 'processing', // 處理指令
  RESPONDING = 'responding', // TTS 回應
  ERROR = 'error'
}
```

### 狀態轉換規則

```mermaid
stateDiagram-v2
    [*] --> UNINITIALIZED
    UNINITIALIZED --> INITIALIZING: start()
    INITIALIZING --> IDLE: services ready
    INITIALIZING --> ERROR: init failed

    IDLE --> LISTENING: wakeword detected
    LISTENING --> PROCESSING: speech end + transcript
    LISTENING --> IDLE: timeout / sleep command

    PROCESSING --> RESPONDING: command processed
    PROCESSING --> LISTENING: no response needed
    PROCESSING --> ERROR: processing failed

    RESPONDING --> LISTENING: TTS complete (continue)
    RESPONDING --> IDLE: TTS complete (end session)

    ERROR --> IDLE: error recovered
    ERROR --> UNINITIALIZED: fatal error
```

## 📦 檔案結構

```
src/
├── assistant/
│   ├── SmartAssistant.ts        # 主類別
│   ├── AssistantStateManager.ts # 狀態管理器
│   ├── types.ts                 # TypeScript 類型定義
│   ├── constants.ts             # 常量定義
│   └── index.ts                 # 模組導出
│
├── types/
│   └── events.ts                # 擴展事件枚舉
│
└── index.ts                     # 更新主導出
```

## 🔌 API 設計

### 初始化 API

```typescript
// 方式 1: 工廠函數（推薦）
const assistant = await WebASRCore.createAssistant({
  wakeword: 'hey-jarvis',
  language: 'zh-TW',
  vad: {
    threshold: 0.5,
    debounceTime: 1000
  },
  tts: {
    voice: 'zh-TW-HsiaoChenNeural',
    rate: 1.2,
    pitch: 1.0
  }
});

// 方式 2: 類別建構（進階）
const assistant = new SmartAssistant(options);
await assistant.initialize();
```

### 事件 API

```typescript
// 使用現有事件枚舉（類型安全）
import { AssistantEvents } from 'webasrcore';

assistant.on(AssistantEvents.READY, () => {
  console.log('助手已就緒');
});

assistant.on(AssistantEvents.WAKEWORD, (data) => {
  console.log('喚醒詞觸發:', data.word);
});

assistant.on(AssistantEvents.TRANSCRIPT, (data) => {
  console.log('識別結果:', data.text, data.isFinal);
});

assistant.on(AssistantEvents.COMMAND, (data) => {
  console.log('處理指令:', data.command);
});

assistant.on(AssistantEvents.RESPONSE, (data) => {
  console.log('助手回應:', data.text);
});

assistant.on(AssistantEvents.STATE_CHANGE, (data) => {
  console.log('狀態變更:', data.from, '->', data.to);
});

assistant.on(AssistantEvents.ERROR, (data) => {
  console.error('錯誤:', data.message);
  console.log('建議:', data.solution);
});
```

### 控制 API

```typescript
// 生命週期控制
await assistant.start();    // 開始服務
await assistant.stop();     // 停止服務
await assistant.destroy();  // 清理資源

// 狀態控制
assistant.wakeUp();         // 手動喚醒
assistant.sleep();          // 返回待機

// 指令處理
await assistant.processCommand('現在幾點');

// 配置更新
assistant.updateConfig({
  vad: { threshold: 0.6 },
  tts: { rate: 1.5 }
});

// 狀態查詢
const state = assistant.getState();
const isListening = assistant.isListening();
```

## 🛠️ 實作計劃

### 第一階段：核心架構（當前）
1. ✅ 設計文檔撰寫
2. ⏳ SmartAssistant 主類實作
3. ⏳ AssistantStateManager 實作
4. ⏳ 基礎事件整合

### 第二階段：功能整合
1. ⏳ 服務初始化流程
2. ⏳ 事件監聽與轉發
3. ⏳ 狀態轉換邏輯
4. ⏳ 錯誤處理機制

### 第三階段：增強功能
1. ⏳ 指令處理器接口
2. ⏳ 自定義回應邏輯
3. ⏳ 進階配置選項
4. ⏳ 效能優化

### 第四階段：測試與文檔
1. ⏳ 單元測試
2. ⏳ 整合測試
3. ⏳ 使用文檔
4. ⏳ 範例程式

## 💡 關鍵設計決策

### 1. 為什麼繼承 BusEnabledEventEmitter？
- 自動整合 EventBus 系統
- 支援本地事件和全域事件
- 避免重複造輪子

### 2. 為什麼使用狀態管理器？
- 集中管理複雜狀態轉換
- 確保狀態一致性
- 便於除錯和追蹤

### 3. 如何處理服務協調？
- 利用 EventBus 進行服務間通訊
- 保持服務獨立性
- 透過事件驅動協調

### 4. 錯誤處理策略
- 提供解決方案建議
- 自動恢復機制
- 優雅降級策略

## 📊 事件流程圖

```mermaid
sequenceDiagram
    participant User
    participant App
    participant SmartAssistant
    participant EventBus
    participant Services

    User->>App: 初始化助手
    App->>SmartAssistant: createAssistant()
    SmartAssistant->>Services: 初始化各服務
    Services->>EventBus: 註冊事件
    EventBus->>SmartAssistant: 服務就緒
    SmartAssistant->>App: 返回實例

    loop 語音交互
        Services->>EventBus: 喚醒詞檢測
        EventBus->>SmartAssistant: WAKEWORD_DETECTED
        SmartAssistant->>SmartAssistant: 狀態: IDLE → LISTENING

        Services->>EventBus: 語音結束
        EventBus->>SmartAssistant: SPEECH_END

        Services->>EventBus: 識別結果
        EventBus->>SmartAssistant: STT_RESULT
        SmartAssistant->>SmartAssistant: 狀態: LISTENING → PROCESSING

        SmartAssistant->>SmartAssistant: 處理指令
        SmartAssistant->>Services: TTS 回應
        SmartAssistant->>SmartAssistant: 狀態: PROCESSING → RESPONDING

        Services->>EventBus: TTS 完成
        EventBus->>SmartAssistant: TTS_END
        SmartAssistant->>SmartAssistant: 狀態: RESPONDING → IDLE
    end
```

## 🚀 使用範例

### 基礎使用

```typescript
import { WebASRCore } from 'webasrcore';

async function main() {
  // 創建助手實例
  const assistant = await WebASRCore.createAssistant({
    wakeword: 'hey-jarvis',
    language: 'zh-TW'
  });

  // 監聽事件
  assistant.on('ready', () => {
    console.log('助手已就緒');
  });

  assistant.on('transcript', (data) => {
    console.log(`用戶說: ${data.text}`);
  });

  assistant.on('response', (data) => {
    console.log(`助手回應: ${data.text}`);
  });

  // 開始監聽
  await assistant.start();
}

main();
```

### 進階使用

```typescript
import {
  SmartAssistant,
  AssistantEvents,
  AssistantState
} from 'webasrcore';

class MyVoiceApp {
  private assistant: SmartAssistant;

  async initialize() {
    // 自定義配置
    this.assistant = new SmartAssistant({
      wakeword: 'custom-model',
      vad: {
        threshold: 0.6,
        debounceTime: 800
      },
      tts: {
        voice: 'zh-TW-HsiaoChenNeural',
        rate: 1.5
      },
      // 自定義指令處理器
      commandProcessor: this.handleCommand.bind(this)
    });

    // 狀態變更監聽
    this.assistant.on(AssistantEvents.STATE_CHANGE, (data) => {
      this.updateUI(data.to);
    });

    // 錯誤處理
    this.assistant.on(AssistantEvents.ERROR, (data) => {
      if (data.recoverable) {
        console.warn('可恢復錯誤:', data.message);
      } else {
        console.error('嚴重錯誤:', data.message);
        this.showErrorDialog(data.solution);
      }
    });

    await this.assistant.initialize();
  }

  private async handleCommand(command: string): Promise<string> {
    // 自定義指令處理邏輯
    if (command.includes('時間')) {
      return `現在時間是 ${new Date().toLocaleTimeString('zh-TW')}`;
    }
    if (command.includes('天氣')) {
      const weather = await this.fetchWeather();
      return weather.description;
    }
    return '抱歉，我不理解這個指令';
  }

  private updateUI(state: AssistantState) {
    // 更新 UI 顯示
    document.getElementById('status').textContent = state;
  }

  private showErrorDialog(solution: string) {
    // 顯示錯誤對話框
    alert(`發生錯誤！\n建議解決方案: ${solution}`);
  }
}
```

## 📈 效能考量

### 資源管理
- 服務延遲初始化
- 按需載入模型
- 自動清理未使用資源

### 事件優化
- 事件節流（throttling）
- 批量處理
- 避免事件循環

### 記憶體管理
- 狀態歷史限制
- 音訊緩衝區管理
- 定期垃圾回收

## 🔒 安全考量

### 隱私保護
- 本地處理優先
- 不儲存語音數據
- 可選的雲端服務

### 權限管理
- 明確的權限請求
- 最小權限原則
- 權限狀態追蹤

## 📝 後續擴展

### 可能的增強功能
1. **多語言支援**：動態切換語言
2. **自定義喚醒詞**：訓練個人喚醒詞
3. **上下文理解**：維護對話上下文
4. **插件系統**：支援第三方擴展
5. **雲端同步**：可選的設定同步

### API 擴展預留
```typescript
// 未來可能的 API
assistant.setContext(context);
assistant.addPlugin(plugin);
assistant.trainWakeword(samples);
assistant.exportConfig();
assistant.importConfig(config);
```

## 📚 參考資源

- [WebASRCore 文檔](./README.md)
- [EventBus 架構](./src/core/EventBus.ts)
- [服務層文檔](./src/services/)
- [類型定義](./src/types/)

---

最後更新：2024-12-21
版本：v0.1.0-design