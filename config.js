// 配置文件
const CONFIG = {
    // ==================== 应用版本与状态页配置 ====================
    // 当前应用版本（需与 CHANGELOG.md 最新版本保持一致）
    APP_VERSION: "1.4.3.a2",

    // 是否在启动时检查 GitHub 最新发行版
    UPDATE_CHECK: true,

    // GitHub Releases API（包含正式版与预发布版，取其中版本号最高者）
    UPDATE_API: "https://api.github.com/repos/WinHCD/OBS-EEW-Subtitles/releases?per_page=20",

    // 启动状态页判定等待时间（毫秒，约 3-5 秒内完成检查）
    STATUS_CHECK_DELAY: 4000,

    // 密钥到期预警阈值（天）
    KEY_EXPIRE_WARN_DAYS: 7,

    // Jian 长期 Token 有效期（天，官方约 180 天；接口未返回到期时间时用于估算）
    JIAN_TOKEN_VALID_DAYS: 180,

    // ==================== 数据源配置 ====================
    // 主数据源选择: "wolfx"、"whews" 或 "jian"
    DATA_SOURCE: "wolfx",

    // Wolfx WebSocket地址
    WOLFX_WS_ALL: "wss://ws-api.wolfx.jp/all_eew",

    // 台风实况API地址（Jian Project提供，台风信息页数据来源，与主数据源无关）
    TYPHOON_API: "https://api.sismotide.top/get/typhoon.php",

    // ---- Jian Project API 配置 ----
    // WebSocket 主机
    JIAN_WS_HOST: "wss://api.sismotide.top",

    // 换票地址
    JIAN_AUTH_HOST: "https://auth.sismotide.top",

    // Jian 长期 Token（格式: rt_xxxxxxxx，用登录密钥换取: https://auth.sismotide.top/api/refresh?key=lk_xxxxxxxx）
    JIAN_REFRESH_TOKEN: "",

    // ---- WHEWS API 配置 ----
    // WHEWS 鉴权令牌（格式: wat_xxxxxxxx，在 https://auth.beecld.com 获取）
    WHEWS_TOKEN: "",

    // WHEWS 聚合端点（包含CEA/CEA-PR/CENC/海啸/气象，除台风外）
    WHEWS_WS_ALL: "wss://api.2v8.cn/ws/all",

    // ==================== 烈度速报配置 ====================
    // 烈度速报数据源选择:
    // "auto" - 优先 NowQuake，连接失败自动切换 Jian（推荐）
    // "nowquake" - 仅使用 NowQuake
    // "jian" - 仅使用 Jian
    // 独立配置，不跟随主数据源
    INTENSITY_SOURCE: "auto",

    // NowQuake烈度速报HTTP接口 - 获取最新事件ID
    INT_HTTP_LASTID: "https://api-cencint-public.nowquake.cn/lastid",

    // NowQuake烈度速报HTTP接口 - 获取事件详情
    INT_HTTP_EVENT: "https://api-cencint-public.nowquake.cn/event/",

    // NowQuake烈度速报WebSocket接口 - 实时数据
    INT_WSS_REAL: "wss://api-cencint-public.nowquake.cn/websocket",

    // Jian烈度速报WebSocket地址（鉴权使用上方 JIAN_AUTH_HOST）
    INT_JIAN_WSS: "wss://api.sismotide.top/cenc-ir",

    // ==================== 显示参数配置 ====================
    // 滚动速度（像素/秒）
    SCROLL_SPEED: 120,

    // 无内容溢出时的翻页延迟（毫秒）
    NO_OVERFLOW_DELAY: 5000,

    // 强制显示时长（毫秒）
    FORCED_SHOW: 60000,

    // 页面切换过渡动画时长（毫秒）
    TRANSITION: 500,

    // 气象预警是否强制显示
    WEATHER_FORCED: false,

    // 最小行高（像素）
    MIN_HEIGHT: 60,

    // 高亮文本颜色
    HIGHLIGHT_COLOR: "#fff",

    // ==================== 网络请求配置 ====================
    // HTTP请求最大重试次数
    MAX_HTTP_RETRY: 10,

    // 重试延迟（毫秒）
    RETRY_DELAY: 10000,

    // HTTP请求超时（毫秒）
    HTTP_TIMEOUT: 5000,

    // WebSocket最大重连次数（0为不限制）
    MAX_WS_RECONNECT: 0,

    // 是否显示网络状态提示
    SHOW_NETWORK_STATUS: true,

    // ==================== 页面开关配置 ====================
    PAGE_ENABLED: {
        0: true, // 地震预警
        1: true, // 台网测定
        2: true, // 烈度速报
        3: true, // 海啸预警
        4: true, // 气象预警
        5: true, // 台风信息
        6: true, // 应用信息
        7: true  // 运行状态（仅启动时显示一次，之后自动禁用）
    },

    // ==================== 烈度速报筛选配置 ====================
    INTENSITY_CONFIG: {
        MAX_STATION_DISTANCE: 50, // 台站最大距离（公里）
        MIN_INTENSITY: 0.1        // 最小计测烈度
    },

    // ==================== 应用信息配置 ====================
    APP_INFO: "所有预警信息仅供参考，仅限交流学习使用，请以当地官方发布信息为准。地震不可准确预测，不要盼灾幸灾，请理性讨论。"
};

// ==================== 页面颜色配置 ====================
const PAGE_COLOR_MAP = {
    0: "#ff3838", // 地震预警 - 红色
    1: "#3399ff", // 台网测定 - 蓝色
    2: "#00e0e0", // 烈度速报 - 青色
    3: "#32CD32", // 海啸预警 - 亮绿色
    4: "#9370DB", // 气象预警 - 中紫色
    5: "#FF8C00", // 台风信息 - 橙色
    6: "#fff",    // 应用信息 - 白色
    7: "#fff"     // 运行状态 - 白色
};

// ==================== 常量定义 ====================
const ONE_DAY = 24 * 60 * 60 * 1000; // 一天的毫秒数