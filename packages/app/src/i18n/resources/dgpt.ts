/** The D:GPT API key, in setup's first agent step and in the provider's settings. */
const en = {
  apiKey: {
    section: "API key",
    status: "D:GPT API key",
    unsupported: "Update this host to set its D:GPT API key here",
    loadFailed: "Could not read the API key status",
    retry: "Retry",
    badges: {
      stored: "Saved",
      env: "Environment variable",
      none: "Not set",
    },
    noModels: "No models available",
    envHint:
      "This host uses the DGPT_API_KEY environment variable. A key you save here goes in {{path}} and is used instead.",
    getKey: "Get a key that starts with sk-dgpt- from the API key page of the D:GPT portal",
    gateway: "Gateway",
    field: "API key",
    replaceField: "New API key",
    show: "Show API key",
    hide: "Hide API key",
    clearInput: "Clear",
    save: "Save & verify",
    verifying: "Verifying...",
    verifyAndContinue: "Verify & continue",
    saved: "API key verified and saved",
    removed: "Saved API key removed",
    remove: "Remove",
    removing: "Removing...",
    removeTitle: "Remove the D:GPT API key?",
    removeMessage:
      "The key is deleted from this host. D:GPT agents and the dgpt command cannot use it until you add a key again.",
    errors: {
      empty: "Enter an API key",
      offline: "Connect to this host to change its API key",
      saveFailed: "Could not save the API key",
      clearFailed: "Could not remove the API key",
    },
  },
  rowNeedsApiKey: "API key required",
};

type DgptStrings = typeof en;

const ko: DgptStrings = {
  apiKey: {
    section: "API 키",
    status: "D:GPT API 키",
    unsupported: "여기서 D:GPT API 키를 설정하려면 이 호스트를 업데이트하세요",
    loadFailed: "API 키 상태를 읽지 못했습니다",
    retry: "다시 시도",
    badges: {
      stored: "저장됨",
      env: "환경 변수",
      none: "설정 안 됨",
    },
    noModels: "사용할 수 있는 모델 없음",
    envHint:
      "이 호스트는 DGPT_API_KEY 환경 변수를 사용합니다. 여기서 저장한 키는 {{path}}에 저장되며 환경 변수보다 먼저 쓰입니다.",
    getKey: "D:GPT 포털의 API 키 관리 페이지에서 sk-dgpt-로 시작하는 키를 발급받으세요",
    gateway: "게이트웨이",
    field: "API 키",
    replaceField: "새 API 키",
    show: "API 키 보기",
    hide: "API 키 숨기기",
    clearInput: "지우기",
    save: "저장 및 확인",
    verifying: "확인 중...",
    verifyAndContinue: "확인하고 계속",
    saved: "API 키를 확인하고 저장했습니다",
    removed: "저장된 API 키를 삭제했습니다",
    remove: "삭제",
    removing: "삭제 중...",
    removeTitle: "D:GPT API 키를 삭제할까요?",
    removeMessage:
      "이 호스트에서 키를 삭제합니다. 키를 다시 추가할 때까지 D:GPT 에이전트와 dgpt 명령에서 이 키를 쓸 수 없습니다.",
    errors: {
      empty: "API 키를 입력하세요",
      offline: "API 키를 바꾸려면 이 호스트에 연결하세요",
      saveFailed: "API 키를 저장하지 못했습니다",
      clearFailed: "API 키를 삭제하지 못했습니다",
    },
  },
  rowNeedsApiKey: "API 키 필요",
};

const zhCN: DgptStrings = {
  apiKey: {
    section: "API 密钥",
    status: "D:GPT API 密钥",
    unsupported: "请更新此主机，以便在这里设置 D:GPT API 密钥",
    loadFailed: "无法读取 API 密钥状态",
    retry: "重试",
    badges: {
      stored: "已保存",
      env: "环境变量",
      none: "未设置",
    },
    noModels: "没有可用模型",
    envHint: "此主机使用 DGPT_API_KEY 环境变量。在这里保存的密钥会写入 {{path}}，并优先使用。",
    getKey: "在 D:GPT 门户的 API 密钥管理页面获取以 sk-dgpt- 开头的密钥",
    gateway: "网关",
    field: "API 密钥",
    replaceField: "新 API 密钥",
    show: "显示 API 密钥",
    hide: "隐藏 API 密钥",
    clearInput: "清除",
    save: "保存并验证",
    verifying: "正在验证...",
    verifyAndContinue: "验证并继续",
    saved: "API 密钥已验证并保存",
    removed: "已移除保存的 API 密钥",
    remove: "移除",
    removing: "正在移除...",
    removeTitle: "移除 D:GPT API 密钥？",
    removeMessage: "密钥将从此主机删除。重新添加密钥之前，D:GPT 智能体和 dgpt 命令无法使用该密钥。",
    errors: {
      empty: "请输入 API 密钥",
      offline: "请连接此主机以更改 API 密钥",
      saveFailed: "无法保存 API 密钥",
      clearFailed: "无法移除 API 密钥",
    },
  },
  rowNeedsApiKey: "需要 API 密钥",
};

/** Languages without their own copy read it in English. */
export const dgpt: Record<
  "en" | "ar" | "es" | "fr" | "ja" | "ko" | "pt-BR" | "ru" | "zh-CN",
  DgptStrings
> = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko,
  "pt-BR": en,
  ru: en,
  "zh-CN": zhCN,
};
