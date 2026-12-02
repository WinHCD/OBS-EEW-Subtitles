let currentPage=0,totalPage=8,pageTurning=false;
const STATUS_PAGE=7; // 运行状态页（启动时检测到更新或异常后才参与轮播）
let statusPageShown=false; // 启动状态页是否已完成判定
let updateCheckState={ status: "idle", latest: "", url: "", error: null }; // 更新检查结果
let jianAuthInfo=null; // Jian 换票接口返回的完整信息（用于读取长期 Token 到期字段）
let timer=null,forcedTimer=null;
let isForcedShow=false,isScrolling=false;
let lastAlert="",lastMeasure="",lastIntensity="",lastTsunami="",lastWeather="",lastTyphoon="";
let curScrollingLines=[];
let measureDataCache={};
let alertStore = { lastShockTime: "", lastSource: "", lastTime: 0, lastProvince: "", lastUpdates: 0 };
let intensityWebSocket=null,intensityPingTimer=null,intensityReconnectCount=0;
let intensityHttpTimer=null,intensityHttpRetryCount=0;
let isIntensityInited=false;
let intensitySourceStopped=false; // 烈度速报数据源停止连接标记
let intensityAutoJian=false; // auto 模式下是否已切换到 Jian
let intensityWsFailCount=0; // NowQuake WebSocket 连续失败次数
let wolfxWebSocket=null,wolfxPingTimer=null,wolfxReconnectCount=0,wolfxSeenTypes={};
let isWolfxInited=false;
let typhoonUpdateTimer=null; // 台风数据定时更新定时器
let animationIds={}; // 动画ID管理
let memoryCleanupTimer=null; // 内存清理定时器
let intensityExpiryCheckTimer=null; // 烈度速报过期检查定时器
let tsunamiExpiryCheckTimer=null; // 海啸预警过期检查定时器
let typhoonExpiryCheckTimer=null; // 台风信息过期检查定时器
let currentIntensityData=null; // 当前显示的烈度速报数据
let currentTsunamiData=null; // 当前显示的海啸预警数据
let currentTyphoonData=null; // 当前显示的台风信息数据
let domCache={}; // DOM节点缓存
let isConnectingIntensityWs=false; // 烈度速报WebSocket连接锁
let isConnectingWolfxWs=false; // Wolfx WebSocket连接锁
let networkStatusDisplayed=false; // 网络状态是否已显示标记

// WHEWS数据源变量
let whewsWebSocket=null,whewsPingTimer=null,whewsReconnectCount=0;
let isConnectingWhewsWs=false;
let whewsAuthFailed=false; // 停止重连标记（4401令牌无效/4403被封禁时置true）
let whewsConnectedAt=0; // 本次连接建立时间（判断连接是否稳定，决定退避计数是否清零）
let whewsCeaSeenIds={}; // CEA预警去重缓存
let whewsCencSeenMd5={}; // CENC情报去重缓存
let whewsTsunamiSeenIds={}; // 海啸预警去重缓存
let isWhewsInited=false;

// Jian Project 数据源变量
let jianAllWebSocket=null,jianAllPingTimer=null,jianAllReconnectCount=0,jianAllConnectedAt=0;
let isConnectingJianAllWs=false;
let jianIrWebSocket=null,jianIrPingTimer=null,jianIrReconnectCount=0,jianIrConnectedAt=0;
let isConnectingJianIrWs=false;
let jianAccessToken=""; // 短期访问令牌 at_
let jianAccessExpireAt=0; // 访问令牌失效时刻（毫秒）
let jianTokenPromise=null; // 换票请求去重
let jianAuthFailed=false; // 令牌无效/账号封禁时停止重连
let jianAllSeenMd5={}; // /all 各源去重缓存
let jianIrSeenMd5={}; // /cenc-ir 去重缓存
let jianAllInitWindow=null; // /all 首连快照判定窗口
let jianIrInitWindow=null; // /cenc-ir 首连快照判定窗口
let isJianInited=false;

// 数据源连接状态追踪
let dataSourceStatus = {
    intensity: { connected: false, errorType: null, errorMessage: null }, // 烈度速报（NowQuake 或 Jian）
    wolfx: { connected: false, errorType: null, errorMessage: null }, // Wolfx数据源
    whews: { connected: false, errorType: null, errorMessage: null }, // WHEWS数据源
    jian: { connected: false, errorType: null, errorMessage: null }, // Jian Project数据源
};

// 错误类型枚举
const ERROR_TYPES = {
    NETWORK: 'network',           // 网络问题
    SERVER_ERROR: 'server_error', // 服务器内部错误
    SERVER_RESTART: 'server_restart', // 服务重启
    SERVER_UNAVAILABLE: 'server_unavailable', // 服务暂时不可用
    PROTOCOL_ERROR: 'protocol_error', // 协议错误
    CONNECTION_REFUSED: 'connection_refused', // 连接被拒绝
    NORMAL_CLOSE: 'normal_close'  // 正常关闭
};

const dom={
    wrap:document.getElementById("mainScrollWrapper"),
    contentWraps:[
        document.getElementById("alertContentWrap"),
        document.getElementById("measureContentWrap"),
        document.getElementById("intensityContentWrap"),
        document.getElementById("tsunamiContentWrap"),
        document.getElementById("weatherContentWrap"),
        document.getElementById("typhoonContentWrap"),
        document.getElementById("appInfoContentWrap"),
        document.getElementById("statusContentWrap")
    ],
    alertTag:document.getElementById("alertTag"),
    measureTag:document.getElementById("measureTag"),
    intensityTag:document.getElementById("intensityTag"),
    tsunamiTag:document.getElementById("tsunamiTag"),
    weatherTag:document.getElementById("weatherTag"),
    typhoonTag:document.getElementById("typhoonTag"),
    statusTag:document.getElementById("statusTag")
};

/**
 * 应用初始化函数
 * 负责初始化应用状态、DOM结构、网络连接等
 */
(function init() {
    // 初始化页面状态
    currentPage = 0;
    dom.wrap.style.transform = `translate3d(0, 0, 0)`;
    dom.wrap.style.webkitTransform = `translate3d(0, 0, 0)`;
    
    // 更新应用信息
    if (dom.contentWraps[6]) {
        dom.contentWraps[6].innerHTML = `
            <div class="line-item"><div class="line-text">${CONFIG.APP_INFO}</div></div>
        `;
    }
    
    // 检查初始网络状态
    if (checkNetworkStatus()) {
        console.log("✅ 网络连接正常，正在初始化WebSocket...");

        // 根据数据源配置初始化不同的WebSocket连接
        const dataSource = CONFIG.DATA_SOURCE || "wolfx";
        if (dataSource === "jian") {
            // 使用Jian Project数据源
            console.log("✅ 使用Jian Project数据源");
            initJianAllWss();  // 初始化Jian /all聚合WebSocket连接
        } else if (dataSource === "whews") {
            // 使用WHEWS数据源
            console.log("✅ 使用WHEWS数据源");
            initWhewsWss();  // 初始化WHEWS多端点WebSocket连接
        } else {
            // 使用Wolfx数据源（默认）
            console.log("✅ 使用Wolfx数据源");
            initWolfxWss();  // 初始化Wolfx WebSocket连接
        }

        // 重置烈度速报数据源状态
        intensitySourceStopped = false;
        intensityAutoJian = false;
        intensityWsFailCount = 0;

        // 根据配置选择烈度速报数据源，独立于主数据源
        const intensityMode = getIntensitySourceMode();
        if (intensityMode === "jian") {
            console.log("✅ 使用Jian烈度速报数据源");
            initJianIrWss();
        } else {
            initIntensityHttp();  // 初始化NowQuake烈度速报HTTP请求
            initIntensityWss();   // 初始化NowQuake烈度速报WebSocket连接
            console.log(intensityMode === "auto"
                ? "✅ 使用NowQuake烈度速报数据源（auto 故障转移模式）"
                : "✅ 使用NowQuake烈度速报数据源");
        }
    } else {
        console.log("❌ 网络连接异常，将在网络恢复后自动初始化");
    }
    
    startMemoryCleanup();   // 启动内存清理定时器
    startIntensityExpiryCheck(); // 启动烈度速报过期检查定时器
    startTsunamiExpiryCheck(); // 启动海啸预警过期检查定时器
    startTyphoonExpiryCheck(); // 启动台风信息过期检查定时器
    startNetworkMonitor();  // 启动网络状态监听器
    startPageLogic();       // 启动页面逻辑
    startStartupStatus();  // 启动时立即显示运行状态页
    
    console.log("✅ 预警OBS版初始化完成（包含最终烈度速报解析逻辑）");
    console.log(`✅ 烈度速报数据源: ${isJianIntensitySource() ? "Jian" : "NowQuake"}`);
    console.log("✅ 内存清理机制已启动");
    console.log("✅ 网络状态监听器已启动");
})();

// 获取并缓存DOM节点
function getCachedDOM(page, selector) {
    const cacheKey = `${page}_${selector}`;
    if (!domCache[cacheKey]) {
        const wrap = dom.contentWraps[page];
        if (wrap) {
            domCache[cacheKey] = wrap.querySelectorAll(selector);
        }
    }
    return domCache[cacheKey] || [];
}

// 清除特定页面的DOM缓存
function clearDOMCache(page) {
    Object.keys(domCache).forEach(key => {
        if (key.startsWith(`${page}_`)) {
            delete domCache[key];
        }
    });
}

/**
 * 启动页面逻辑
 * 负责处理页面滚动、动画等逻辑
 */
function startPageLogic() {
    clearTimer();

    // 取消所有仍在运行的rAF动画，防止翻页后老的动画继续修改全局变量
    Object.keys(animationIds).forEach(id => {
        cancelAnimationFrame(animationIds[id]);
        delete animationIds[id];
    });

    const wrap = dom.contentWraps[currentPage];
    if (!wrap) return;
    
    // 检查当前页面是否启用
    if (!CONFIG.PAGE_ENABLED[currentPage]) {
        // 如果当前页面已禁用，直接切换到下一个页面
        doPageTurn();
        return;
    }
    
    // 清除当前页面的DOM缓存，确保获取最新的DOM结构
    clearDOMCache(currentPage);
    
    // 使用缓存获取DOM节点
    const lineItems = getCachedDOM(currentPage, ".line-item");
    let hasScrolling = false;
    
    // 重置滚动状态
    isScrolling = false;
    curScrollingLines = [];
    
    lineItems.forEach(lineItem => {
        lineItem.classList.remove("overflow");
        const lineText = lineItem.querySelector(".line-text");
        if (!lineText) return;

        lineText.offsetWidth;
        const isOverflow = lineText.scrollWidth > lineItem.clientWidth;
        
        if (isOverflow) {
            lineItem.classList.add("overflow");
            hasScrolling = true;
            isScrolling = true;
            curScrollingLines.push(lineItem);
            startLineScroll(lineText, lineItem);
        }
    });
    
    if (!hasScrolling && !isForcedShow) {
        timer = setTimeout(doPageTurn, CONFIG.NO_OVERFLOW_DELAY);
    }
}

/**
 * 页面切换函数
 * 负责处理页面之间的切换逻辑
 */
function doPageTurn() {
    // 防重入：已经在翻页过程中就不再进
    if (pageTurning) return;
    if (isForcedShow || isScrolling || curScrollingLines.length > 0) return;
    
    // 找到下一个启用的页面
    let nextPage = currentPage;
    for (let i = 1; i <= totalPage; i++) {
        nextPage = (currentPage + i) % totalPage;
        if (CONFIG.PAGE_ENABLED[nextPage]) {
            break;
        }
    }

    pageTurning = true;
    
    dom.wrap.style.transform = `translate3d(0, ${-100*nextPage}%, 0)`;
    dom.wrap.style.webkitTransform = `translate3d(0, ${-100*nextPage}%, 0)`;
    
    const onTransEnd = () => {
        dom.wrap.removeEventListener("transitionend", onTransEnd);
        dom.wrap.removeEventListener("webkitTransitionEnd", onTransEnd);
        currentPage = nextPage;
        pageTurning = false;
        startPageLogic();
    };

    dom.wrap.removeEventListener("transitionend", onTransEnd);
    dom.wrap.removeEventListener("webkitTransitionEnd", onTransEnd);
    dom.wrap.addEventListener("transitionend", onTransEnd);
    dom.wrap.addEventListener("webkitTransitionEnd", onTransEnd);
    
    setTimeout(() => {
        dom.wrap.removeEventListener("transitionend", onTransEnd);
        dom.wrap.removeEventListener("webkitTransitionEnd", onTransEnd);
        currentPage = nextPage;
        pageTurning = false;
        startPageLogic();
    }, CONFIG.TRANSITION + 100);
}

/**
 * 启动文本滚动动画
 * 负责处理文本内容过长时的滚动显示
 * @param {HTMLElement} lineText - 要滚动的文本元素
 * @param {HTMLElement} lineItem - 文本元素的容器
 */
function startLineScroll(lineText, lineItem) {
    if (!lineText || !lineItem) return;
    
    // 清除之前的动画和事件监听器
    lineText.style.animation = "";
    lineText.style.webkitAnimation = "";
    lineText.removeEventListener('animationend', () => {});
    lineText.removeEventListener('webkitAnimationEnd', () => {});
    
    // 清除之前的动画ID
    const lineItemId = lineItem.getAttribute('data-animation-id') || `anim_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    lineItem.setAttribute('data-animation-id', lineItemId);
    
    if (animationIds[lineItemId]) {
        cancelAnimationFrame(animationIds[lineItemId]);
        delete animationIds[lineItemId];
    }
    
    // 计算容器宽度和元素宽度
    const containerWidth = lineItem.clientWidth;
    const contentWidth = lineText.scrollWidth;
    
    // 设置初始位置：容器右侧外
    let currentPosition = containerWidth;
    // 使用transform进行定位，避免重排
    lineText.style.transform = `translate3d(${currentPosition}px, 0, 0)`;
    lineText.style.webkitTransform = `translate3d(${currentPosition}px, 0, 0)`;
    lineText.style.transition = "";
    lineText.style.webkitTransition = "";
    // 添加will-change提示浏览器，优化动画性能
    lineText.style.willChange = "transform";
    
    // 强制重排，确保初始位置生效
    lineText.offsetWidth;
    
    // 计算滚动距离和持续时间（转换为毫秒）
    const totalScrollDistance = contentWidth + containerWidth;
    const scrollDuration = Math.round((totalScrollDistance / CONFIG.SCROLL_SPEED) * 1000);
    const startTime = performance.now();
    
    // 使用requestAnimationFrame实现平滑滚动
    function animate(currentTime) {
        const elapsedTime = currentTime - startTime;
        const progress = Math.min(elapsedTime / scrollDuration, 1);
        const newPosition = containerWidth - totalScrollDistance * progress;
        
        // 使用transform进行动画，避免重排
        lineText.style.transform = `translate3d(${newPosition}px, 0, 0)`;
        lineText.style.webkitTransform = `translate3d(${newPosition}px, 0, 0)`;
        
        if (progress < 1) {
            animationIds[lineItemId] = requestAnimationFrame(animate);
        } else {
            // 滚动结束
            lineText.style.transform = "";
            lineText.style.webkitTransform = "";
            lineText.style.willChange = "";

            // 清除动画ID
            if (animationIds[lineItemId]) {
                delete animationIds[lineItemId];
            }

            // 从滚动列表中移除当前行
            curScrollingLines = curScrollingLines.filter(item => item !== lineItem);

            // 全部滚动行结束时才标记 isScrolling=false 并触发翻页。
            // 必须同时满足：
            //   1) curScrollingLines 已空（确实全部结束）
            //   2) lineItem 仍属于 currentPage 的 wrap（没被翻页淘汰的旧 DOM 回调）
            //   3) 不在翻页过程中
            // 翻页后旧页面的 DOM 仍在（只是 transform 藏起来了），它的 rAF 结束回调
            // 到达时 curScrollingLines 已被 startPageLogic 清空，会误判为"可以翻页"
            if (curScrollingLines.length === 0) {
                const currentWrap = dom.contentWraps[currentPage];
                const stillOnCurrentPage = currentWrap && currentWrap.contains(lineItem);
                if (!stillOnCurrentPage || pageTurning) {
                    return;
                }
                isScrolling = false;
                if (isForcedShow) {
                    setTimeout(() => { startLineScroll(lineText, lineItem); }, 500);
                } else {
                    doPageTurn();
                }
            }
        }
    }
    
    // 开始动画
    animationIds[lineItemId] = requestAnimationFrame(animate);
}

/**
 * 添加标签闪烁效果
 * 为指定页面的标签添加闪烁动画
 * @param {number} page - 页面索引
 */
function addTagBlink(page) {
    removeAllTagBlink();
    switch (page) {
        case 0:
            dom.alertTag.classList.add("tag-blink");
            break;
        case 1:
            dom.measureTag.classList.add("tag-blink");
            break;
        case 2:
            dom.intensityTag.classList.add("tag-blink");
            break;
        case 3:
            dom.tsunamiTag.classList.add("tag-blink");
            break;
        case 5:
            dom.typhoonTag.classList.add("tag-blink");
            break;
    }
}

/**
 * 移除所有标签的闪烁效果
 * 清除所有标签的闪烁动画
 */
function removeAllTagBlink() {
    dom.alertTag.classList.remove("tag-blink");
    dom.measureTag.classList.remove("tag-blink");
    dom.intensityTag.classList.remove("tag-blink");
    dom.tsunamiTag.classList.remove("tag-blink");
    dom.weatherTag.classList.remove("tag-blink");
    dom.typhoonTag.classList.remove("tag-blink");
}

/**
 * 渲染内容函数
 * 负责在指定页面渲染内容
 * @param {number} page - 页面索引
 * @param {boolean} isDoubleLine - 是否为双行显示
 * @param {string} line1 - 第一行内容
 * @param {string} line2 - 第二行内容（可选）
 * @param {string} color - 文本颜色（可选）
 */
function renderContent(page, isDoubleLine, line1, line2 = "", color = "") {
    const wrap = dom.contentWraps[page];
    if (!wrap) return;
    
    // 检查页面是否启用
    if (!CONFIG.PAGE_ENABLED[page]) {
        // 清空禁用页面的内容
        wrap.innerHTML = "";
        clearDOMCache(page);
        return;
    }
    
    // 使用DocumentFragment批量更新DOM
    const fragment = document.createDocumentFragment();
    const highlightStyle = `style="color:${CONFIG.HIGHLIGHT_COLOR}"`;
    line1 = line1.replace(/<span class="highlight-num">/g, `<span class="highlight-num" ${highlightStyle}>`);
    line2 = line2.replace(/<span class="highlight-num">/g, `<span class="highlight-num" ${highlightStyle}>`);
    
    // 创建第一个行项目
    const lineItem1 = document.createElement("div");
    lineItem1.className = "line-item";
    const lineText1 = document.createElement("div");
    lineText1.className = "line-text";
    if (color) {
        lineText1.style.color = color;
    }
    lineText1.innerHTML = line1;
    lineItem1.appendChild(lineText1);
    fragment.appendChild(lineItem1);
    
    // 如果是双行，创建第二个行项目
    if (isDoubleLine) {
        const lineItem2 = document.createElement("div");
        lineItem2.className = "line-item";
        const lineText2 = document.createElement("div");
        lineText2.className = "line-text";
        if (color) {
            lineText2.style.color = color;
        }
        lineText2.innerHTML = line2;
        lineItem2.appendChild(lineText2);
        fragment.appendChild(lineItem2);
    }
    
    // 清空并添加新内容
    wrap.innerHTML = "";
    wrap.appendChild(fragment);

    // 清除对应页面的DOM缓存，确保下次获取的是最新的DOM结构
    clearDOMCache(page);

    // 强制重排，确保样式生效
    wrap.offsetWidth;

    if (currentPage === page) {
        startPageLogic();
    }
}

/**
 * 渲染历史数据
 * 用于渲染非实时的历史预警数据
 * @param {number} page - 页面索引
 * @param {boolean} isDoubleLine - 是否为双行显示
 * @param {string} line1 - 第一行内容
 * @param {string} line2 - 第二行内容（可选）
 * @param {string} color - 文本颜色（可选）
 */
function renderHistoryData(page, isDoubleLine, line1, line2 = "", color = "") {
    renderContent(page, isDoubleLine, line1, line2, color);
}

/**
 * 渲染实时数据
 * 用于渲染实时预警数据，会强制显示并添加闪烁效果
 * @param {number} page - 页面索引
 * @param {boolean} isDoubleLine - 是否为双行显示
 * @param {string} line1 - 第一行内容
 * @param {string} line2 - 第二行内容（可选）
 * @param {string} color - 文本颜色（可选）
 */
function renderRealTimeData(page, isDoubleLine, line1, line2 = "", color = "") {
    // 检查页面是否启用
    if (!CONFIG.PAGE_ENABLED[page]) {
        console.log(`⚠️  页面 ${page} 已禁用，跳过显示`);
        return;
    }
    
    // 立即处理数据，确保新数据能够触发强制显示
    console.log(`✅ 收到新数据，正在显示页面 ${page}`);
    
    // 清除所有定时器
    clearAllTimer();
    
    // 设置强制显示状态
    isForcedShow = true;
    isScrolling = false;
    
    // 重置动画和事件监听器
    document.querySelectorAll('.line-text').forEach(text => {
        text.style.animation = "";
        text.style.webkitAnimation = "";
    });
    
    // 立即跳转到对应页面
    const targetColor = color || PAGE_COLOR_MAP[page] || "#fff";
    dom.wrap.style.transition = `transform ${CONFIG.TRANSITION/1000}s ease-in-out`;
    dom.wrap.style.transform = `translate3d(0, ${-100*page}%, 0)`;
    
    // 渲染内容
    renderContent(page, isDoubleLine, line1, line2, targetColor);
    currentPage = page;
    
    // 添加标签闪烁效果
    addTagBlink(page);
    
    // 启动页面逻辑
    startPageLogic();
    
    // 设置强制显示定时器
    forcedTimer = setTimeout(() => {
        console.log(`✅ 强制显示时间结束，准备恢复自动翻页`);
        removeAllTagBlink();
        
        // 检查是否有滚动正在进行
        if (isScrolling || curScrollingLines.length > 0) {
            console.log(`⚠️  滚动未完成，等待滚动结束后恢复翻页`);
            // 等待滚动完成后再恢复正常翻页
            const checkScrollComplete = setInterval(() => {
                if (!isScrolling && curScrollingLines.length === 0) {
                    clearInterval(checkScrollComplete);
                    isForcedShow = false;
                    startPageLogic();
                    console.log(`✅ 滚动已完成，恢复自动翻页`);
                }
            }, 100);
        } else {
            // 没有滚动正在进行，立即恢复正常翻页
            isForcedShow = false;
            startPageLogic();
            console.log(`✅ 恢复自动翻页`);
        }
    }, CONFIG.FORCED_SHOW);
}

/**
 * 解析地震预警数据
 * 负责处理来自不同来源的地震预警数据
 * @param {Object} data - 预警数据对象
 * @param {string} source - 数据来源
 */
function parseAlertData(data, source, isInitial = false) {
    if (!data?.id || !data?.placeName || !data.magnitude) return;

    console.log(`✅ 收到地震预警数据：${data.placeName} ${data.magnitude}级`);

    const isNational = source === "cea";
    const isProvincial = source === "cea-pr";

    // 通过比较 shockTime 来判断数据的新旧（所有数据源格式统一）
    function isNewerEvent(data) {
        if (!alertStore.lastShockTime) return true;
        const t1 = (data.shockTime || "").replace(/[-: ]/g, "");
        const t2 = alertStore.lastShockTime;
        if (t1 > t2) return true;  // 新的地震事件
        if (t1 < t2) return false; // 更旧的地震事件
        return false; // 同一事件
    }

    function compareUpdates(newUpdates, oldUpdates) {
        return (parseInt(newUpdates) || 0) > (parseInt(oldUpdates) || 0);
    }

    const isEventNewer = isNewerEvent(data);
    const isEventOlder = !isEventNewer && alertStore.lastShockTime && alertStore.lastShockTime !== (data.shockTime || "").replace(/[-: ]/g, "");
    const isSameEvent = !isEventNewer && !isEventOlder;
    const isUpdatesNewer = isSameEvent && compareUpdates(data.updates, alertStore.lastUpdates);

    if (isEventOlder) {
        console.log(`⚠️  更旧的地震事件，跳过处理：${data.placeName} ${data.magnitude}级`);
        return;
    }

    if (isSameEvent && !isUpdatesNewer) {
        if (!isNational && alertStore.lastSource === "cea") {
            console.log(`⚠️  存在国家级预警数据，跳过处理省级预警数据：${data.placeName} ${data.magnitude}级`);
            return;
        }
        console.log(`⚠️  旧预警数据，跳过处理：${data.placeName} ${data.magnitude}级`);
        return;
    }
    
    // 确保不同省份的预警能够被处理
    console.log(`📊 处理预警数据：省份=${data.province || '未知'}，来源=${source}，updates=${data.updates || 1}`);
    
    // 记录处理的预警数据
    alertStore.lastShockTime = (data.shockTime || "").replace(/[-: ]/g, "");
    alertStore.lastSource = source;
    alertStore.lastUpdates = data.updates || 1;
    alertStore.lastProvince = data.province || "未知";

    let line1;
    // 显示逻辑：
    // 1. 国家级数据显示中国地震预警网
    // 2. 省级数据显示省份地震局
    if (isNational) {
        line1 = `中国地震预警网预警第${data.updates || 1}报`;
    } else if (data.province && data.province.trim() !== "" && data.province.trim() !== "中国") {
        line1 = `${data.province.trim()}地震局预警第${data.updates || 1}报`;
    } else {
        line1 = `${(data.province || "未知").trim()}地震局预警第${data.updates || 1}报`;
    }

    // Jian CEA 不提供预计最大烈度，缺失时不显示该分句
    const epiIntensityText = data.epiIntensity
        ? `，预计最大烈度<span class="highlight-num">${data.epiIntensity}</span>度`
        : "";
    const line2 = `${data.shockTime || "未知时间"} ${data.placeName} 发生<span class="highlight-num">${data.magnitude}</span>级地震，深度<span class="highlight-num">${data.depth || "未知"}</span>公里${epiIntensityText}。`;
    
    // 根据是否是初始化数据决定使用哪个渲染函数
    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 处理台网测定数据缓存
 * 负责整理和筛选台网测定数据，优先保留正式测定结果
 * @returns {Object|null} - 处理后的最新台网测定数据
 */
function handleMeasureCache() {
    const eventMap = {};
    Object.values(measureDataCache).forEach(item => {
        const { data, source } = item;
        const eventKey = data.eventId || `${data.placeName}_${data.magnitude}`;
        if (source !== "cenc") {
            eventMap[eventKey] = item;
            return;
        }
        const isCurFormal = data.infoTypeName?.includes("正式") ?? false;
        if (!eventMap[eventKey]) {
            eventMap[eventKey] = item;
            return;
        }
        const existItem = eventMap[eventKey];
        const isExistFormal = existItem.data.infoTypeName?.includes("正式") ?? false;
        if (isCurFormal && !isExistFormal) {
            eventMap[eventKey] = item;
        }
    });
    const sortedList = Object.values(eventMap).sort((a, b) => {
        const timeA = new Date(a.data.shockTime).getTime() || 0;
        const timeB = new Date(b.data.shockTime).getTime() || 0;
        return timeB - timeA;
    });
    return sortedList.length > 0 ? sortedList[0] : null;
}

/**
 * 格式化台网测定时间
 * 使用WHEWS数据源时仅显示到分钟
 * @param {string} time - 时间字符串
 * @returns {string} - 格式化后的时间
 */
function formatMeasureTime(time) {
    if (!time) return "未知时间";
    if (CONFIG.DATA_SOURCE !== "whews") return time;
    // "2026-07-29 14:09:57" → "2026-07-29 14:09"
    return time.replace(/(\d{2}:\d{2}):\d{2}/, "$1");
}

/**
 * 解析台网测定数据
 * 负责处理来自不同地震台网的测定数据
 * @param {Object} data - 台网测定数据对象
 */
function parseMeasureData(data, source, isInitial = false) {
    const sourceMap = {ningxia: "宁夏地震局地震信息", guangxi: "广西地震局地震信息", shanxi: "山西地震局地震信息", beijing: "北京地震局地震信息", shandong: "山东地震局地震信息", yunnan: "云南地震局地震信息", cenc: "中国地震台网中心"};
    const currentSource = source || parseMeasureData.source || "cenc";
    const isCencSource = currentSource === "cenc";
    if ((isCencSource && (!data?.id || !data?.placeName || !data?.magnitude || data.magnitude === 0)) || (!isCencSource && (!data?.shockTime || !data?.placeName || !data?.magnitude || data.magnitude === 0))) {
        const latestData = handleMeasureCache();
        if (latestData) {
            // 当数据验证失败时，使用历史数据渲染，不触发强制显示
            renderHistoryData(1, true, 
                latestData.source !== "cenc" ? `${sourceMap[latestData.source]}` : `中国地震台网中心${latestData.data.infoTypeName?.includes("正式") ? "正式测定" : latestData.data.infoTypeName?.includes("自动") ? "自动测定" : "测定"}`,
                `${formatMeasureTime(latestData.data.shockTime)} ${latestData.data.placeName} 发生<span class="highlight-num">${latestData.data.magnitude}</span>级地震，深度<span class="highlight-num">${latestData.data.depth || "未知"}</span>公里。`
            );
        } else {
            renderHistoryData(1, false, "暂无台网测定数据");
        }
        return;
    }
    
    console.log(`✅ 收到台网测定数据：${data.placeName} ${data.magnitude}级`);

    // 生成事件唯一标识，用于去重
    const eventKey = data.eventId || `${data.placeName}_${data.magnitude}`;
    
    // 检查是否是同一事件的相同类型数据
    const existingItem = Object.values(measureDataCache).find(item => {
        const itemEventKey = item.data.eventId || `${item.data.placeName}_${item.data.magnitude}`;
        const isSameEvent = itemEventKey === eventKey;
        const isSameType = item.data.infoTypeName === data.infoTypeName;
        return isSameEvent && isSameType;
    });
    
    // 如果是同一事件的相同类型数据，且数据没有变化，则跳过处理
    if (existingItem) {
        const existingData = existingItem.data;
        const isDataSame = 
            existingData.id === data.id &&
            existingData.magnitude === data.magnitude &&
            existingData.placeName === data.placeName &&
            existingData.shockTime === data.shockTime &&
            existingData.depth === data.depth &&
            existingData.infoTypeName === data.infoTypeName;
        
        if (isDataSame) {
            console.log(`⚠️  同一事件的相同类型数据，数据无变化，跳过处理：${data.placeName} ${data.magnitude}级`);
            return;
        }
    }
    
    // 生成唯一ID用于缓存
    const uniqueId = isCencSource ? `${data.id}_${data.magnitude}_${data.placeName}_${data.shockTime || Date.now()}_${data.infoTypeName || ""}` : `${data.eventId || ""}_${data.id || ""}_${data.shockTime}_${data.placeName}_${data.magnitude}_${data.depth || 0}`;
    lastMeasure = uniqueId;
    measureDataCache[uniqueId] = {data, source: currentSource, uniqueId};
    const latestData = handleMeasureCache();
    if (latestData) {
        // 检查latestData是否就是刚收到的数据
        const latestUniqueId = isCencSource ? `${latestData.data.id}_${latestData.data.magnitude}_${latestData.data.placeName}_${latestData.data.shockTime || Date.now()}_${latestData.data.infoTypeName || ""}` : `${latestData.data.eventId || ""}_${latestData.data.id || ""}_${latestData.data.shockTime}_${latestData.data.placeName}_${latestData.data.magnitude}_${latestData.data.depth || 0}`;
        if (latestUniqueId === uniqueId) {
            // 如果latestData就是刚收到的数据，才强制显示
            renderMeasureLatest(latestData, isInitial);
        } else {
            // 如果latestData是从缓存中获取的其他数据（如更旧的正式测定数据），则使用历史数据渲染
            renderHistoryData(1, true, 
                latestData.source !== "cenc" ? `${sourceMap[latestData.source]}` : `中国地震台网中心${latestData.data.infoTypeName?.includes("正式") ? "正式测定" : latestData.data.infoTypeName?.includes("自动") ? "自动测定" : "测定"}`,
                `${formatMeasureTime(latestData.data.shockTime)} ${latestData.data.placeName} 发生<span class="highlight-num">${latestData.data.magnitude}</span>级地震，深度<span class="highlight-num">${latestData.data.depth || "未知"}</span>公里。`
            );
        }
    } else {
        renderHistoryData(1, false, "暂无台网测定数据");
    }
}

/**
 * 渲染台网测定最新数据
 * 负责渲染处理后的最新台网测定数据
 * @param {Object} latestItem - 最新台网测定数据项
 */
function renderMeasureLatest(latestItem, isInitial = false) {
    const {data, source} = latestItem;
    const sourceMap = {ningxia: "宁夏地震局地震信息", guangxi: "广西地震局地震信息", shanxi: "山西地震局地震信息", beijing: "北京地震局地震信息", shandong: "山东地震局地震信息", yunnan: "云南地震局地震信息", cenc: "中国地震台网中心"};
    const isFormal = source === "cenc" ? (data.infoTypeName?.includes("正式") || false) : false;
    const isAuto = source === "cenc" ? (data.infoTypeName?.includes("自动") || false) : false;
    const dataType = isFormal ? "正式测定" : (isAuto ? "自动测定" : "测定");
    
    console.log(`✅ 渲染台网测定数据：${data.placeName} ${data.magnitude}级`);

    const line1 = source !== "cenc" ? `${sourceMap[source]}` : `中国地震台网中心${dataType}`;
    const line2 = `${formatMeasureTime(data.shockTime)} ${data.placeName} 发生<span class="highlight-num">${data.magnitude}</span>级地震，深度<span class="highlight-num">${data.depth || "未知"}</span>公里。`;
    
    // 根据是否是初始化数据决定使用哪个渲染函数
    if (isInitial) {
        renderHistoryData(1, true, line1, line2);
    } else {
        renderRealTimeData(1, true, line1, line2);
    }
}

/**
 * 提取Wolfx震级字段
 * 兼容 Magnitude、Magunitude、magnitude 三种字段名
 * @param {Object} data - Wolfx数据对象
 * @returns {string|number} - 震级值，无则返回空字符串
 */
function getWolfxMagnitude(data) {
    if (!data) return "";
    return data.Magnitude ?? data.Magunitude ?? data.magnitude ?? "";
}

/**
 * 解析Wolfx数据
 * 负责处理来自Wolfx的多种数据源类型（仅国内数据）
 * @param {Object} data - Wolfx数据对象
 * @param {string} type - 数据类型（sc_eew, fj_eew, cenc_eew等）
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxData(data, type, isInitial = false) {
    if (!data || !type) return;

    // 根据数据类型分发处理（仅国内数据源）
    switch (type) {
        case 'sc_eew':
            parseWolfxScEew(data, isInitial);
            break;
        case 'fj_eew':
            parseWolfxFjEew(data, isInitial);
            break;
        case 'cq_eew':
            parseWolfxCqEew(data, isInitial);
            break;
        case 'cenc_eew':
            parseWolfxCencEew(data, isInitial);
            break;
        case 'cenc_eqlist':
            parseWolfxCencEqlist(data, isInitial);
            break;
        // 日本数据源不处理
        case 'jma_eew':
        case 'jma_eqlist':
            console.log(`ℹ️ 跳过日本数据源: ${type}`);
            break;
        default:
            console.log(`⚠️ 未知的Wolfx数据类型: ${type}`);
    }
}

/**
 * 解析Wolfx JMA緊急地震速報数据
 * @param {Object} data - JMA地震预警数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxJmaEew(data, isInitial = false) {
    // 验证必要字段
    if (!data.EventID) {
        console.log('⚠️ JMA地震预警数据缺少EventID，跳过处理');
        return;
    }

    // 检查是否是训练报或取消报
    if (data.isTraining) {
        console.log('⚠️ JMA训练报，跳过处理');
        return;
    }

    if (data.isCancel) {
        console.log('📢 JMA取消报:', data.EventID);
        // TODO: 处理取消报
        return;
    }

    const magnitude = getWolfxMagnitude(data) || '?';
    console.log(`✅ 收到JMA地震预警：${data.Hypocenter || '未知'} ${magnitude}级`);

    // 构建显示文本
    const line1 = `日本气象厅紧急地震速报第${data.Serial || 1}报${data.isWarn ? '（警报）' : ''}`;
    let line2 = '';

    if (data.isAssumption) {
        // 推定震源（PLUM法）
        line2 = `${data.OriginTime || '未知时间'} 推定震源${data.Hypocenter || '未知'}，预计最大震度${data.MaxIntensity || '未知'}。`;
    } else {
        line2 = `${data.OriginTime || '未知时间'} ${data.Hypocenter || '未知'} 发生<span class="highlight-num">${magnitude}</span>级地震，深度<span class="highlight-num">${data.Depth || '?'}</span>公里，预计最大震度<span class="highlight-num">${data.MaxIntensity || '未知'}</span>。`;
    }

    // 渲染数据
    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 解析Wolfx四川地震局地震预警数据
 * @param {Object} data - 四川地震局预警数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxScEew(data, isInitial = false) {
    if (!data.EventID) {
        console.log('⚠️ 四川地震局预警数据缺少EventID，跳过处理');
        return;
    }

    const magnitude = getWolfxMagnitude(data) || '?';
    console.log(`✅ 收到四川地震局预警：${data.HypoCenter || '未知'} ${magnitude}级`);

    const line1 = `四川省地震局预警第${data.ReportNum || 1}报`;
    const line2 = `${data.OriginTime || '未知时间'} ${data.HypoCenter || '未知'} 发生<span class="highlight-num">${magnitude}</span>级地震，深度<span class="highlight-num">${data.Depth || '未知'}</span>公里，预计最大烈度<span class="highlight-num">${data.MaxIntensity || '未知'}</span>度。`;

    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 解析Wolfx福建地震局地震预警数据
 * @param {Object} data - 福建地震局预警数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxFjEew(data, isInitial = false) {
    if (!data.EventID) {
        console.log('⚠️ 福建地震局预警数据缺少EventID，跳过处理');
        return;
    }

    const magnitude = getWolfxMagnitude(data) || '?';
    console.log(`✅ 收到福建地震局预警：${data.HypoCenter || '未知'} ${magnitude}级`);

    const line1 = `福建省地震局预警第${data.ReportNum || 1}报`;
    const line2 = `${data.OriginTime || '未知时间'} ${data.HypoCenter || '未知'} 发生<span class="highlight-num">${magnitude}</span>级地震${data.isFinal ? '（最终报）' : ''}。`;

    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 解析Wolfx重庆地震局地震预警数据
 * @param {Object} data - 重庆地震局预警数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxCqEew(data, isInitial = false) {
    if (!data.EventID) {
        console.log('⚠️ 重庆地震局预警数据缺少EventID，跳过处理');
        return;
    }

    const magnitude = getWolfxMagnitude(data) || '?';
    console.log(`✅ 收到重庆地震局预警：${data.HypoCenter || '未知'} ${magnitude}级`);

    const line1 = `重庆市地震局预警第${data.ReportNum || 1}报`;
    const line2 = `${data.OriginTime || '未知时间'} ${data.HypoCenter || '未知'} 发生<span class="highlight-num">${magnitude}</span>级地震，深度<span class="highlight-num">${data.Depth || '未知'}</span>公里，预计最大烈度<span class="highlight-num">${data.MaxIntensity || '未知'}</span>度。`;

    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 解析Wolfx中国地震台网地震预警数据
 * @param {Object} data - 中国地震台网预警数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxCencEew(data, isInitial = false) {
    if (!data.EventID) {
        console.log('⚠️ 中国地震台网预警数据缺少EventID，跳过处理');
        return;
    }

    const magnitude = getWolfxMagnitude(data) || '?';
    console.log(`✅ 收到中国地震台网预警：${data.HypoCenter || '未知'} ${magnitude}级`);

    const line1 = `中国地震预警网预警第${data.ReportNum || 1}报`;
    const line2 = `${data.OriginTime || '未知时间'} ${data.HypoCenter || '未知'} 发生<span class="highlight-num">${magnitude}</span>级地震，深度<span class="highlight-num">${data.Depth || '未知'}</span>公里，预计最大烈度<span class="highlight-num">${data.MaxIntensity || '未知'}</span>度。`;

    if (isInitial) {
        renderHistoryData(0, true, line1, line2);
    } else {
        renderRealTimeData(0, true, line1, line2);
    }
}

/**
 * 解析Wolfx中国地震台网地震信息列表
 * @param {Object} data - 地震信息列表数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxCencEqlist(data, isInitial = false) {
    // 查找第一条地震信息（键名为 "No1"）
    const firstQuake = data['No1'];
    if (!firstQuake || !firstQuake.location) {
        console.log('⚠️ 中国地震台网地震信息数据无效');
        return;
    }

    const magnitude = getWolfxMagnitude(firstQuake) || '?';
    console.log(`✅ 收到中国地震台网地震信息：${firstQuake.location} ${magnitude}级`);

    const dataType = firstQuake.type === 'automatic' ? '自动测定' : '正式测定';
    const line1 = `中国地震台网中心${dataType}`;
    const line2 = `${firstQuake.time || '未知时间'} ${firstQuake.location} 发生<span class="highlight-num">${magnitude}</span>级地震，深度<span class="highlight-num">${firstQuake.depth}</span>公里。`;

    if (isInitial) {
        renderHistoryData(1, true, line1, line2);
    } else {
        renderRealTimeData(1, true, line1, line2);
    }
}

/**
 * 解析Wolfx JMA地震情報列表
 * @param {Object} data - JMA地震信息列表数据
 * @param {boolean} isInitial - 是否是初始化数据
 */
function parseWolfxJmaEqlist(data, isInitial = false) {
    // 查找第一条地震信息（键名为 "No1"）
    const firstQuake = data['No1'];
    if (!firstQuake || !firstQuake.location) {
        console.log('⚠️ JMA地震信息数据无效');
        return;
    }

    console.log(`✅ 收到JMA地震信息：${firstQuake.location} ${firstQuake.magnitude}级`);

    const line1 = `日本气象厅地震情报`;
    const line2 = `${firstQuake.time || '未知时间'} ${firstQuake.location} 发生<span class="highlight-num">${firstQuake.magnitude}</span>级地震，深度<span class="highlight-num">${firstQuake.depth}</span>公里，最大震度<span class="highlight-num">${firstQuake.shindo}</span>${firstQuake.info ? `，${firstQuake.info}` : ''}。`;

    if (isInitial) {
        renderHistoryData(1, true, line1, line2);
    } else {
        renderRealTimeData(1, true, line1, line2);
    }
}

/**
 * 获取台风数据
 * 从 Jian Project 台风接口获取当前活跃台风数据（字段名与内部格式一致，无需转换）
 * @returns {Promise<Array|null>} 台风数据数组；无活跃台风时返回空数组[]；请求失败返回null
 */
async function fetchTyphoonData() {
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), CONFIG.HTTP_TIMEOUT);
    try {
        const response = await fetch(CONFIG.TYPHOON_API, { signal: controller.signal });
        clearTimeout(timeoutTimer);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        // 接口统一返回数组格式：[ {台风数据1}, {台风数据2} ]，无活跃台风时为 []
        if (Array.isArray(data)) {
            return data;
        }
        console.error("获取台风数据失败：", data);
        return null;
    } catch (err) {
        if (err.name === "AbortError") {
            console.error("获取台风数据超时：", CONFIG.TYPHOON_API);
        } else {
            console.error("获取台风数据失败：", err);
        }
        return null;
    }
}

/**
 * 发送HTTP请求的工具函数
 * @param {string} url - 请求URL
 * @returns {Promise<Object>} - 响应数据
 */
async function intHttpGet(url) {
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), CONFIG.HTTP_TIMEOUT);
    try {
        const res = await fetch(url, { method: "GET", headers: { "Content-Type": "application/json;charset=utf-8" }, signal: controller.signal });
        clearTimeout(timeoutTimer);
        if (!res.ok) throw new Error(`HTTP${res.status}`);
        return await res.json();
    } catch (err) {
        clearTimeout(timeoutTimer);
        throw err;
    }
}

/**
 * HTTP请求重试函数
 */
function intHttpRetry() {
    if (isJianIntensitySource()) return;
    if (intensityHttpTimer) clearTimeout(intensityHttpTimer);
    intensityHttpRetryCount++;
    if (intensityHttpRetryCount >= CONFIG.MAX_HTTP_RETRY) {
        if (CONFIG.SHOW_NETWORK_STATUS) {
            renderHistoryData(2, false, "NowQuake HTTP接口连接失败");
        }
        return;
    }
    intensityHttpTimer = setTimeout(initIntensityHttp, CONFIG.RETRY_DELAY);
}

/**
 * 获取烈度速报事件数据
 * @param {string} eqId - 地震事件ID
 */
async function getIntEvent(eqId) {
    try {
        const data = await intHttpGet(`${CONFIG.INT_HTTP_EVENT}${eqId}`);
        if (isJianIntensitySource()) return;
        // HTTP链路拉取成功才视为真正连通（见initIntensityWss的onOpen说明）
        if (!dataSourceStatus['intensity'].connected) {
            markDataSourceConnected('intensity');
        }
        parseIntensityData(data, true);
        intensityHttpRetryCount = 0;
    } catch (err) {
        intHttpRetry();
    }
}

/**
 * 初始化烈度速报HTTP请求
 */
async function initIntensityHttp() {
    if (isJianIntensitySource()) return;
    if (intensityHttpTimer) clearTimeout(intensityHttpTimer);
    if (intensityHttpRetryCount >= CONFIG.MAX_HTTP_RETRY) return;
    try {
        const lastIdData = await intHttpGet(CONFIG.INT_HTTP_LASTID);
        const eqId = lastIdData.eq_id;
        if (typeof eqId !== "string" || !eqId.trim()) throw new Error("eq_id无效");
        getIntEvent(eqId);
    } catch (err) {
        intHttpRetry();
    }
}

/**
 * 关闭烈度速报WebSocket连接
 */
function closeIntWss() {
    if (intensityWebSocket) {
        try {
            intensityWebSocket.close(1000, "烈度速报WSS主动关闭");
            console.log("✅ 烈度速报WebSocket已关闭");
        } catch (err) {
            console.error("关闭烈度速报WebSocket失败：", err);
        } finally {
            intensityWebSocket = null;
        }
    }
    if (intensityPingTimer) {
        clearInterval(intensityPingTimer);
        intensityPingTimer = null;
    }
}

/**
 * 烈度速报WebSocket重连函数
 */
function intWssRetry() {
    if (intensityPingTimer) clearInterval(intensityPingTimer);
    if (intensityHttpTimer) clearTimeout(intensityHttpTimer);
    
    // 如果已停止连接，不再重连
    if (intensitySourceStopped) {
        console.log('⚠️ 烈度速报数据源已停止连接，跳过NowQuake重连');
        return;
    }
    
    intensityReconnectCount++;
    
    const maxRetry = CONFIG.MAX_WS_RECONNECT || 0;
    if (maxRetry > 0 && intensityReconnectCount >= maxRetry) {
        intensitySourceStopped = true;
        console.log(`❌ NowQuake烈度速报连接失败（重试${intensityReconnectCount}次），停止重连`);
        closeIntWss();
        if (CONFIG.SHOW_NETWORK_STATUS) {
            renderHistoryData(2, false, "NowQuake数据源连接失败");
        }
        return;
    }
    
    const delay = Math.min(3000 * Math.pow(2, intensityReconnectCount), 30000);
    setTimeout(initIntensityWss, delay);
}

/**
 * 初始化烈度速报WebSocket连接
 */
function initIntensityWss() {
    // 如果已停止连接，不再初始化
    if (intensitySourceStopped) {
        console.log('⚠️ 烈度速报数据源已停止连接，跳过NowQuake初始化');
        return;
    }
    // 当前使用 Jian（显式配置或 auto 已切换）时不再连接 NowQuake
    if (isJianIntensitySource()) {
        console.log('⚠️ 当前烈度速报使用Jian，跳过NowQuake初始化');
        return;
    }
    
    if (isConnectingIntensityWs) {
        console.log('⚠️ 烈度速报WebSocket正在连接中，跳过重复连接');
        return;
    }
    
    // 检查是否已有活跃的WebSocket连接
    if (intensityWebSocket && intensityWebSocket.readyState === 1) {
        console.log('✅ NowQuake烈度速报WebSocket已是活跃状态，跳过重新初始化');
        return;
    }
    
    isConnectingIntensityWs = true;
    closeIntWss();
    
    intensityWebSocket = createWebSocket(CONFIG.INT_WSS_REAL, {
        onOpen: (socket) => {
            isConnectingIntensityWs = false; // 释放连接锁
            // 不在此标记已连接：NowQuake的WebSocket只在有地震事件时推送，
            // 握手成功不代表可用。改为HTTP拉取成功或收到推送数据后标记
            console.log("✅ 烈度速报WebSocket连接成功");
            intensityReconnectCount = 0;
            intensityWsFailCount = 0;
            isIntensityInited = true;
            
            // 连接成功后重新初始化（通过HTTP获取最新数据）
            console.log("🔄 烈度速报WebSocket重连成功，正在重新初始化...");
            initIntensityHttp();
            
            intensityPingTimer = setInterval(() => {
                if (socket && socket.readyState === 1) {
                    try {
                        socket.send("ping");
                    } catch (err) {
                        console.error("发送烈度速报ping失败：", err);
                        clearInterval(intensityPingTimer);
                        if (socket && socket.readyState !== 3) socket.close();
                    }
                }
            }, 5000);
        },
        onMessage: (e) => {
            if (!e.data || e.data === "ping" || !e.data.startsWith("{")) return;
            try {
                const data = JSON.parse(e.data);
                if (data?.eq_id) {
                    // 收到实时推送说明烈度速报服务可用（见onOpen说明）
                    if (!dataSourceStatus['intensity'].connected) {
                        markDataSourceConnected('intensity');
                    }
                    parseIntensityData(data, false);
                }
            } catch (err) {
                console.error("❌ 烈度速报数据解析失败：", err, "原始数据：", e.data);
            }
        },
        onClose: (event) => {
            isConnectingIntensityWs = false; // 释放连接锁
            console.log(`烈度速报WebSocket关闭：${event.code} - ${event.reason}`);
            
            // 更新NowQuake数据源状态（如果不是正常关闭）
            if (event.code !== 1000) {
                intensityWsFailCount++;
                updateDataSourceStatus('intensity', event.code, intensityReconnectCount);

                // auto 模式：NowQuake 连续连接失败后切换到 Jian
                if (getIntensitySourceMode() === "auto" && intensityWsFailCount >= 5 && !intensitySourceStopped) {
                    switchIntensityToJian("NowQuake WebSocket连续连接失败");
                }
            }
            
            clearInterval(intensityPingTimer);
            intensityWebSocket = null;
            // 注意：不再在这里调用 intWssRetry()
            // 重连逻辑统一由 createWebSocket 的 reconnectCallback 处理
        },
        onError: () => {
            isConnectingIntensityWs = false; // 释放连接锁
            // 注意：不再在这里调用 intWssRetry()
            // 错误会触发 ws.close()，进而触发 onClose → createWebSocket 的 reconnectCallback
        },
        reconnectCallback: initIntensityWss,
        reconnectCount: intensityReconnectCount  // 使用当前值，不在此处递增
    });

    // createWebSocket 可能因网络离线或构造异常提前返回 null（不触发任何回调），
    // 此时必须释放连接锁，否则后续重连会被 isConnectingIntensityWs 卡死而永久不重连
    if (!intensityWebSocket) {
        isConnectingIntensityWs = false;
    }
}

/**
 * 启动台风数据定时更新
 * 每10分钟更新一次台风数据
 */
function startTyphoonUpdateTimer() {
    if (typhoonUpdateTimer) clearInterval(typhoonUpdateTimer);

    // 只在使用Wolfx、WHEWS或Jian数据源时启动定时更新
    if (CONFIG.DATA_SOURCE !== "wolfx" && CONFIG.DATA_SOURCE !== "whews" && CONFIG.DATA_SOURCE !== "jian") {
        return;
    }

    typhoonUpdateTimer = setInterval(async () => {
        if (CONFIG.PAGE_ENABLED[5] && (CONFIG.DATA_SOURCE === "wolfx" || CONFIG.DATA_SOURCE === "whews" || CONFIG.DATA_SOURCE === "jian")) {
            try {
                console.log("🌀 定时更新台风数据...");
                const typhoonData = await fetchTyphoonData();
                if (typhoonData === null) {
                    // 请求失败，保留当前已显示的台风数据
                    console.log("⚠️ 台风接口请求失败，保留当前数据");
                    return;
                }
                // 空数组表示当前无台风
                parseTyphoonData(typhoonData, CONFIG.DATA_SOURCE, false);
            } catch (err) {
                console.error("定时更新台风数据失败：", err);
            }
        }
    }, 10 * 60 * 1000); // 每10分钟更新一次

    console.log("✅ 台风数据定时更新已启动（每10分钟）");
}

/**
 * 停止台风数据定时更新
 */
function stopTyphoonUpdateTimer() {
    if (typhoonUpdateTimer) {
        clearInterval(typhoonUpdateTimer);
        typhoonUpdateTimer = null;
        console.log("⏹️ 台风数据定时更新已停止");
    }
}

/**
 * 关闭Wolfx WebSocket连接
 */
function closeWolfxWss() {
    if (wolfxWebSocket) {
        try {
            wolfxWebSocket.close(1000, "Wolfx WSS主动关闭");
            console.log("✅ Wolfx WebSocket已关闭");
        } catch (err) {
            console.error("关闭Wolfx WebSocket失败：", err);
        } finally {
            wolfxWebSocket = null;
        }
    }
    if (wolfxPingTimer) {
        clearInterval(wolfxPingTimer);
        wolfxPingTimer = null;
    }
}

/**
 * Wolfx WebSocket重连函数
 */
function wolfxWssRetry() {
    if (wolfxPingTimer) clearInterval(wolfxPingTimer);

    wolfxReconnectCount++;

    const maxRetry = CONFIG.MAX_WS_RECONNECT || 0;
    if (maxRetry > 0 && wolfxReconnectCount >= maxRetry) {
        console.log(`❌ Wolfx连接失败（重试${wolfxReconnectCount}次），停止重连`);
        closeWolfxWss();
        if (CONFIG.SHOW_NETWORK_STATUS) {
            renderHistoryData(0, false, "Wolfx数据源连接失败");
            renderHistoryData(1, false, "Wolfx数据源连接失败");
        }
        return;
    }

    const delay = Math.min(3000 * Math.pow(2, wolfxReconnectCount), 30000);
    setTimeout(initWolfxWss, delay);
}

/**
 * 初始化Wolfx WebSocket连接
 */
function initWolfxWss() {
    if (isConnectingWolfxWs) {
        console.log('⚠️ Wolfx WebSocket正在连接中，跳过重复连接');
        return;
    }

    // 检查是否已有活跃的WebSocket连接
    if (wolfxWebSocket && wolfxWebSocket.readyState === 1) {
        console.log('✅ Wolfx WebSocket已是活跃状态，跳过重新初始化');
        return;
    }

    isConnectingWolfxWs = true;
    closeWolfxWss();

    wolfxWebSocket = createWebSocket(CONFIG.WOLFX_WS_ALL, {
        onOpen: (socket) => {
            isConnectingWolfxWs = false; // 释放连接锁
            // 不在此标记已连接：握手成功不代表服务可用，若随即被断开，会把页面刷成
            // "暂无数据"又被下一个关闭事件改回错误提示。改为收到首帧后标记（见onMessage），
            // 下面的兜底定时器用于处理"服务端长时间不推送"的情况
            console.log("✅ Wolfx WebSocket连接成功");
            setTimeout(() => {
                if (socket && socket.readyState === 1) {
                    markDataSourceConnected('wolfx');
                }
            }, 5000);
            wolfxReconnectCount = 0;
            wolfxSeenTypes = {};
            isWolfxInited = true;

            // 连接成功后主动请求初始数据
            console.log("🔄 Wolfx WebSocket重连成功，正在请求数据...");

            // 使用固定间隔发送查询指令（每条间隔2秒）
            const queryCommands = [
                "query_sceew",
                "query_fjeew",
                "query_cqeew",
                "query_cenceew",
                "query_cenceqlist"
            ];

            queryCommands.forEach((cmd, index) => {
                setTimeout(() => {
                    if (socket && socket.readyState === 1) {
                        try {
                            socket.send(cmd);
                            console.log(`📤 已发送查询指令: ${cmd}`);
                        } catch (err) {
                            console.error(`发送 ${cmd} 失败：`, err);
                        }
                    }
                }, 50 + index * 2000); // 每条指令间隔2秒
            });

            // 同时获取台风数据（Jian Project 台风接口，与主数据源无关）
            setTimeout(async () => {
                if (CONFIG.PAGE_ENABLED[5] && CONFIG.DATA_SOURCE === "wolfx") {
                    try {
                        console.log("🌀 正在获取台风数据（Jian Project台风API）...");
                        const typhoonData = await fetchTyphoonData();
                        if (typhoonData) {
                            parseTyphoonData(typhoonData, "wolfx", true);
                        }
                        // 启动台风数据定时更新
                        startTyphoonUpdateTimer();
                    } catch (err) {
                        console.error("初始化台风数据失败：", err);
                    }
                }
            }, 100); // 稍微延迟以确保初始化完成

            // Wolfx心跳包：服务端每分钟发送一次，客户端回复ping（推荐）
            // 这里设置30秒发送一次ping
            wolfxPingTimer = setInterval(() => {
                if (socket && socket.readyState === 1) {
                    try {
                        socket.send("ping");
                    } catch (err) {
                        console.error("发送Wolfx ping失败：", err);
                        clearInterval(wolfxPingTimer);
                        if (socket && socket.readyState !== 3) socket.close();
                    }
                }
            }, 30000);
        },
        onMessage: (e) => {
            if (!e.data) return;

            // 尝试解析JSON
            if (e.data.startsWith("{")) {
                try {
                    const msg = JSON.parse(e.data);
                    const type = msg.type;

                    // 收到首帧才视为真正连通（见onOpen说明）
                    if (!dataSourceStatus['wolfx'].connected) {
                        markDataSourceConnected('wolfx');
                    }

                    if (!type) {
                        console.log('⚠️ Wolfx数据缺少type字段，跳过处理');
                        return;
                    }

                    // 心跳包和pong包处理
                    if (type === 'heartbeat') {
                        console.log('💓 收到Wolfx心跳包');
                        // 可选：回复ping包
                        return;
                    }

                    if (type === 'pong') {
                        console.log('💓 收到Wolfx pong包');
                        return;
                    }

                    // 首次收到该类型为初始化数据，后续为更新数据（强制显示）
                    const isInitial = !wolfxSeenTypes[type];
                    wolfxSeenTypes[type] = true;
                    parseWolfxData(msg, type, isInitial);
                } catch (err) {
                    console.error("❌ Wolfx数据解析失败：", err, "原始数据：", e.data);
                }
                return;
            }

            // 处理文本格式消息（如 "ping" 等）
            if (e.data === "ping") {
                // 服务端不会发送ping，客户端才发送ping
                return;
            }
        },
        onClose: (event) => {
            isConnectingWolfxWs = false; // 释放连接锁
            console.log(`Wolfx WebSocket关闭：${event.code} - ${event.reason}`);

            // 更新Wolfx数据源状态（如果不是正常关闭）
            if (event.code !== 1000) {
                updateDataSourceStatus('wolfx', event.code, wolfxReconnectCount);
            }

            clearInterval(wolfxPingTimer);
            wolfxWebSocket = null;
        },
        onError: () => {
            isConnectingWolfxWs = false; // 释放连接锁
        },
        reconnectCallback: initWolfxWss,
        reconnectCount: wolfxReconnectCount
    });

    // createWebSocket 可能因网络离线或构造异常提前返回 null（不触发任何回调），
    // 此时必须释放连接锁，否则后续重连会被 isConnectingWolfxWs 卡死而永久不重连
    if (!wolfxWebSocket) {
        isConnectingWolfxWs = false;
    }
}

// ==================== WHEWS API 支持 ====================

/**
 * 构建带鉴权token的WHEWS WebSocket URL
 * @param {string} baseUrl - 基础URL
 * @returns {string} - 带token的完整URL
 */
function buildWhewsUrl(baseUrl) {
    if (CONFIG.WHEWS_TOKEN) {
        return `${baseUrl}?token=${encodeURIComponent(CONFIG.WHEWS_TOKEN)}`;
    }
    console.warn('⚠️ WHEWS Token未配置，连接可能失败（关闭码4401）');
    return baseUrl;
}

// ---- 统一WHEWS WebSocket连接（ws/all聚合端点） ----

function closeAllWhewsWss() {
    if (whewsWebSocket && whewsWebSocket.readyState !== 3) {
        try { whewsWebSocket.close(1000, "客户端主动关闭"); } catch (err) {}
        whewsWebSocket = null;
    }
    clearInterval(whewsPingTimer);
    whewsPingTimer = null;
    whewsReconnectCount = 0;
    whewsAuthFailed = false;
    whewsConnectedAt = 0;
    whewsCeaSeenIds = {};
    whewsCencSeenMd5 = {};
    whewsTsunamiSeenIds = {};
    isWhewsInited = false;
}

/**
 * 处理WHEWS控制帧（hello/error）
 * CEA App二次鉴权已取消，连接仅需URL上的WAuth令牌，无需再发送auth帧
 * @param {Object} msg - 解析后的控制帧消息
 */
function handleWhewsControlFrame(msg) {
    switch (msg.type) {
        case "hello": {
            console.log('👋 收到WHEWS hello');
            break;
        }
        case "error": {
            console.warn(`⚠️ WHEWS错误帧：${msg.data && msg.data.message || JSON.stringify(msg)}`);
            break;
        }
        default:
            break;
    }
}

/**
 * 初始化WHEWS统一WebSocket连接
 * 通过msg.source字段路由到不同处理器：
 *   cea/cea-pr → handleWhewsCeaData
 *   cenc       → handleWhewsCencData
 *   tsunami    → handleWhewsTsunamiData
 *   weatheralarm → handleWhewsWeatherData
 */
function initWhewsWss() {
    if (whewsAuthFailed) {
        console.error('❌ WHEWS令牌无效或连接被封禁，已停止重连');
        return;
    }
    if (isConnectingWhewsWs) {
        console.log('⚠️ WHEWS WebSocket正在连接中，跳过重复连接');
        return;
    }
    if (whewsWebSocket && whewsWebSocket.readyState === 1) {
        console.log('✅ WHEWS WebSocket已是活跃状态');
        return;
    }

    isConnectingWhewsWs = true;
    // 清理旧连接（不重置重连计数，计数在连接成功后由onOpen重置）
    if (whewsWebSocket && whewsWebSocket.readyState !== 3) {
        try { whewsWebSocket.close(1000, "重连清理"); } catch (err) {}
        whewsWebSocket = null;
    }
    clearInterval(whewsPingTimer);
    whewsPingTimer = null;

    const baseUrl = CONFIG.WHEWS_WS_ALL;
    if (!baseUrl) {
        console.error('❌ WHEWS WS_ALL URL未配置');
        isConnectingWhewsWs = false;
        return;
    }

    const url = buildWhewsUrl(baseUrl);

    whewsWebSocket = createWebSocket(url, {
        onOpen: (socket) => {
            isConnectingWhewsWs = false;
            // 不在此标记已连接：WHEWS 的令牌鉴权发生在升级之后，服务端可能紧接着以
            // 4503/4401/4403 关闭连接。若在握手成功时就标记已连接，会把页面刷成"暂无数据"
            // 又被随即的关闭改回错误提示，出现闪烁。改为收到首帧后再标记（见 onMessage）
            console.log('✅ WHEWS WebSocket连接成功（ws/all聚合端点）');
            // 记录连接建立时间。退避计数不在此清零：仅在连接稳定存活60秒后才清零（见onClose），
            // 否则服务端"连上即断开"时每次重连都从3秒重新开始，会因高频重连触发服务端封禁
            whewsConnectedAt = Date.now();

            // 重置各类型的去重和初始状态缓存
            whewsCeaSeenIds = {};
            whewsCencSeenMd5 = {};
            whewsTsunamiSeenIds = {};

            // 3秒窗口：窗口内数据为初始化批次
            const initWindow = {};
            initWindow._start = Date.now();
            initWindow._done = false;
            setTimeout(() => { initWindow._done = true; }, 3000);
            // 将窗口引用存到各缓存对象上共用
            whewsCeaSeenIds._initWindow = initWindow;
            whewsCencSeenMd5._initWindow = initWindow;
            whewsTsunamiSeenIds._initWindow = initWindow;

            // 心跳保活
            whewsPingTimer = setInterval(() => {
                if (socket && socket.readyState === 1) {
                    try { socket.send(JSON.stringify({ type: "ping" })); } catch (err) {
                        console.error('发送WHEWS ping失败：', err);
                        clearInterval(whewsPingTimer);
                        if (socket && socket.readyState !== 3) socket.close();
                    }
                }
            }, 30000);
        },
        onMessage: (e) => {
            if (!e.data) return;
            if (!e.data.startsWith("{") && !e.data.startsWith("[")) return;

            try {
                const parsed = JSON.parse(e.data);

                // 收到首帧才视为真正连通（见 onOpen 说明），此时再清除错误提示并复位去重状态
                if (!dataSourceStatus['whews'].connected) {
                    markDataSourceConnected('whews');
                }
                
                // ws/all 首连推送是数组 [{...},{...}]，后续是单个对象
                const messages = Array.isArray(parsed) ? parsed : [parsed];
                
                for (const msg of messages) {
                    if (msg.type === "heartbeat" || msg.type === "pong") continue;

                    // 控制帧（hello/error）
                    if (msg.type && !msg.Data) {
                        handleWhewsControlFrame(msg);
                        continue;
                    }

                    if (!msg.Data) continue;

                    // 根据source字段路由到对应处理器
                    const source = msg.source || "";
                    if (source === "cea" || source === "cea-pr") {
                        handleWhewsCeaData(msg);
                    } else if (source === "cenc" || source === "beijing" || source === "yunnan" || source === "ningxia" || source === "shanxi" || source === "shandong" || source === "guangxi") {
                        handleWhewsMeasureData(msg);
                    } else if (source === "tsunami") {
                        handleWhewsTsunamiData(msg);
                    } else if (source === "weatheralarm") {
                        handleWhewsWeatherData(msg);
                    }
                }
            } catch (err) {
                console.error('❌ WHEWS数据解析失败：', err);
            }
        },
        onClose: (event) => {
            isConnectingWhewsWs = false;
            console.log(`WHEWS WebSocket关闭：${event.code} - ${event.reason}`);

            // 连接稳定存活超过60秒才清零退避计数；若连上后很快被断开，保留计数使重连按指数退避增长
            if (whewsConnectedAt && Date.now() - whewsConnectedAt >= 60000) {
                whewsReconnectCount = 0;
            }
            whewsConnectedAt = 0;

            // 令牌无效（4401）/ 被封禁（4403）：停止重连并显示明确错误
            if (event.code === 4401 || event.code === 4403) {
                const isBanned = event.code === 4403;
                const message = isBanned
                    ? 'WHEWS连接被封禁，请等待解封或联系管理员'
                    : 'WHEWS鉴权失败，请检查 WHEWS_TOKEN 是否有效（可能已过期或被吊销）';
                whewsAuthFailed = true;
                dataSourceStatus['whews'] = { connected: false, errorType: ERROR_TYPES.CONNECTION_REFUSED, errorMessage: message };
                clearInterval(whewsPingTimer);
                whewsPingTimer = null;
                whewsWebSocket = null;
                showDataSourceError('whews', ERROR_TYPES.CONNECTION_REFUSED, message);
                console.error(`❌ WHEWS连接关闭（${event.code}）：${message}，已停止重连`);
                return;
            }

            // 令牌连接数超限（4008）：保留自动重连，提示关闭多余连接
            if (event.code === 4008) {
                const message = 'WHEWS令牌连接数超限，请关闭多余连接后将自动重试';
                dataSourceStatus['whews'] = { connected: false, errorType: ERROR_TYPES.SERVER_UNAVAILABLE, errorMessage: message };
                clearInterval(whewsPingTimer);
                whewsPingTimer = null;
                whewsWebSocket = null;
                showDataSourceError('whews', ERROR_TYPES.SERVER_UNAVAILABLE, message);
                console.error(`❌ WHEWS连接关闭（4008）：${message}`);
                return;
            }

            // 非正常关闭：更新状态并立即显示错误
            if (event.code !== 1000) {
                const errType = classifyErrorByCode(event.code);
                const errMsg = getErrorMessage(errType, 'WHEWS数据源');
                updateDataSourceStatus('whews', event.code, whewsReconnectCount);
                // 连接成功后断线时whewsReconnectCount已被onOpen重置为0，
                // 这里绕过重连次数阈值，立即显示错误状态
                showDataSourceError('whews', errType, errMsg);
            }

            clearInterval(whewsPingTimer);
            whewsPingTimer = null;
            whewsWebSocket = null;
        },
        onError: () => {
            isConnectingWhewsWs = false;
        },
        reconnectCallback: initWhewsWss,
        reconnectCount: whewsReconnectCount++
    });

    // createWebSocket 可能因网络离线或构造异常提前返回 null（不触发任何回调），
    // 此时必须释放连接锁，否则后续重连会被 isConnectingWhewsWs 卡死而永久不重连
    if (!whewsWebSocket) {
        isConnectingWhewsWs = false;
    }

    // 台风数据独立于WHEWS WebSocket（走 Jian Project HTTP API），仅首次初始化一次
    // 重连时不重复获取，后续由台风定时更新器每10分钟刷新
    if (CONFIG.PAGE_ENABLED[5] && !isWhewsInited) {
        setTimeout(async () => {
            try {
                console.log("🌀 正在获取台风数据（Jian Project台风API）...");
                const typhoonData = await fetchTyphoonData();
                if (typhoonData === null) {
                    console.log("⚠️ 台风接口请求失败，跳过初始化显示");
                } else {
                    // 空数组表示当前无台风
                    parseTyphoonData(typhoonData, "whews", true);
                }
                startTyphoonUpdateTimer();
            } catch (err) {
                console.error("初始化台风数据失败：", err);
            }
        }, 100);
    }

    isWhewsInited = true;
    console.log("✅ WHEWS数据源初始化完成");
}

// ==================== Jian Project API 支持 ====================

/**
 * 获取烈度速报数据源模式
 * "auto"：优先 NowQuake，失败切换到 Jian
 * "nowquake"：仅 NowQuake
 * "jian"：仅 Jian
 */
function getIntensitySourceMode() {
    const source = CONFIG.INTENSITY_SOURCE || "auto";
    if (source === "nowquake" || source === "jian") return source;
    return "auto";
}

/**
 * 判断烈度速报当前是否实际使用 Jian
 * 烈度速报独立配置，不跟随主数据源
 */
function isJianIntensitySource() {
    return getIntensitySourceMode() === "jian" || intensityAutoJian;
}

/**
 * auto 模式下从 NowQuake 切换到 Jian
 */
function switchIntensityToJian(reason) {
    if (getIntensitySourceMode() !== "auto" || intensityAutoJian) return;

    intensityAutoJian = true;
    intensitySourceStopped = true;
    intensityWsFailCount = 0;
    if (intensityHttpTimer) {
        clearTimeout(intensityHttpTimer);
        intensityHttpTimer = null;
    }
    closeIntWss();
    console.warn(`⚠️ ${reason}，自动切换到Jian烈度速报数据源`);
    initJianIrWss();
}

/**
 * 将 Jian 毫秒时间戳格式化为北京时间字符串
 * 固定按 UTC+8 计算，避免 OBS 所在系统时区影响
 * @param {number} ms - 毫秒时间戳
 * @returns {string} - "YYYY-MM-DD HH:mm:ss"
 */
function formatJianTime(ms) {
    const ts = Number(ms);
    if (!ts) return "未知时间";
    const date = new Date(ts + 8 * 60 * 60 * 1000);
    if (isNaN(date.getTime())) return "未知时间";
    const p = n => String(n).padStart(2, "0");
    return `${date.getUTCFullYear()}-${p(date.getUTCMonth() + 1)}-${p(date.getUTCDate())} ${p(date.getUTCHours())}:${p(date.getUTCMinutes())}:${p(date.getUTCSeconds())}`;
}

/**
 * 构建 Jian WebSocket 连接地址
 * 浏览器 WebSocket 无法自定义请求头，因此通过查询参数携带访问令牌
 * @param {string} path - 业务路径，如 /all、/cenc-ir
 * @param {string} token - 访问令牌 at_
 */
function buildJianWsUrl(path, token) {
    const host = (CONFIG.JIAN_WS_HOST || "wss://api.sismotide.top").replace(/\/+$/, "");
    return `${host}${path}?key=${encodeURIComponent(token)}`;
}

/**
 * 构建 Jian 烈度速报 WebSocket 地址
 * 优先使用 INT_JIAN_WSS 完整地址；未配置时回退到 JIAN_WS_HOST + /cenc-ir
 */
function buildJianIrWsUrl(token) {
    const configured = (CONFIG.INT_JIAN_WSS || "").trim();
    if (configured) {
        const sep = configured.includes("?") ? "&" : "?";
        return `${configured}${sep}key=${encodeURIComponent(token)}`;
    }
    return buildJianWsUrl("/cenc-ir", token);
}

/**
 * 调用 Jian 鉴权接口
 * @param {string} path - 换票路径，如 /api/access
 * @param {string} credential - 长期 Token（rt_）
 */
async function requestJianAuthToken(path, credential) {
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), CONFIG.HTTP_TIMEOUT);
    try {
        const authHost = (CONFIG.JIAN_AUTH_HOST || "https://auth.sismotide.top").replace(/\/+$/, "");
        const res = await fetch(`${authHost}${path}`, {
            method: "GET",
            headers: { "Authorization": `Bearer ${credential}` },
            signal: controller.signal
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.ok !== true || !data.token) {
            const err = new Error((data && data.message) || `Jian 鉴权请求失败（HTTP ${res.status}）`);
            err.code = (data && data.code) || res.status;
            throw err;
        }
        return data;
    } finally {
        clearTimeout(timeoutTimer);
    }
}

/**
 * 获取 Jian 访问令牌
 * 使用长期 Token（rt_）换取短期访问令牌（at_），并缓存到过期前 5 分钟
 * 未配置长期 Token 时使用配置中的临时访问令牌（at_）
 * @param {boolean} force - 是否强制重新换取
 * @returns {Promise<string>} - 访问令牌
 */
async function fetchJianAccessToken(force = false) {
    const now = Date.now();
    if (!force && jianAccessToken && now < jianAccessExpireAt - 5 * 60 * 1000) {
        return jianAccessToken;
    }
    if (jianTokenPromise) return jianTokenPromise;

    const refreshToken = (CONFIG.JIAN_REFRESH_TOKEN || "").trim();

    if (!refreshToken) {
        const err = new Error("Jian 未配置长期 Token，请在 config.js 填写 JIAN_REFRESH_TOKEN");
        err.code = 4002;
        throw err;
    }

    jianTokenPromise = (async () => {
        const data = await requestJianAuthToken("/api/access", refreshToken);
        jianAuthInfo = data;
        jianAccessToken = data.token;
        const expiresSec = Number(data.expires_after_sec) || 3600;
        jianAccessExpireAt = Date.now() + expiresSec * 1000;
        console.log(`✅ Jian 访问令牌已获取（约 ${Math.round(expiresSec / 60)} 分钟后过期）`);
        return jianAccessToken;
    })();

    try {
        return await jianTokenPromise;
    } finally {
        jianTokenPromise = null;
    }
}

/**
 * 处理 Jian 换票失败
 * 令牌无效/账号封禁等不可恢复错误停止重连；网络类错误按指数退避重试
 */
function handleJianTokenError(err, source, retryFn) {
    const code = Number(err && err.code) || 0;
    const message = err && err.name === "AbortError"
        ? "Jian 换票请求超时"
        : ((err && err.message) || "Jian 换票失败");

    console.error(`❌ ${message}（code=${code}）`);

    const fatalCodes = [4002, 4005, 4006, 4201, 4202];
    const hasCredential = !!CONFIG.JIAN_REFRESH_TOKEN;
    const fatal = fatalCodes.includes(code) || !hasCredential;
    if (fatal) {
        jianAuthFailed = true;
        dataSourceStatus[source] = {
            connected: false,
            errorType: ERROR_TYPES.CONNECTION_REFUSED,
            errorMessage: message
        };
        showDataSourceError(source, ERROR_TYPES.CONNECTION_REFUSED, message);
        return;
    }

    const attempt = source === "intensity" ? jianIrReconnectCount : jianAllReconnectCount;
    const delay = Math.min(5000 * Math.pow(2, attempt), 60000);
    console.warn(`⚠️ Jian 换票失败，${delay}ms 后重试`);
    setTimeout(retryFn, delay);
}

/**
 * 从 WebSocket 关闭事件中提取 Jian 鉴权错误码
 * 服务端可能用自定义关闭码或 reason 文本携带 4xxx 错误码
 */
function parseJianCloseCode(event) {
    if (!event) return 0;

    // 实测鉴权失败时关闭码为 1008，稳定错误标识在 reason 中
    const reasonMap = {
        missing_api_key: 4001,
        invalid_token_format: 4002,
        invalid_api_key: 4003,
        expired_access_token: 4004,
        conn_limit: 4005,
        account_banned: 4006,
        invalid_refresh_token: 4201,
        expired_refresh_token: 4202
    };
    const reasonKey = String(event.reason || "").trim();
    if (reasonMap[reasonKey]) return reasonMap[reasonKey];

    const knownCodes = new Set([4001, 4002, 4003, 4004, 4005, 4006, 4201, 4202]);
    const candidates = [event.code, event.reason];
    for (const c of candidates) {
        const match = String(c || "").match(/(4[0-9]{3})/);
        if (match && knownCodes.has(Number(match[1]))) return Number(match[1]);
    }
    return 0;
}

/**
 * 处理 Jian WebSocket 鉴权类关闭
 * @returns {boolean} - 是否为鉴权类错误（已处理）
 */
function handleJianAuthClose(source, event) {
    const code = parseJianCloseCode(event);
    const reason = String((event && event.reason) || "");

    // 部分封禁关闭只给出 reason=banned，没有 4xxx 码
    if (/banned/i.test(reason)) {
        const message = "Jian IP 已被封禁，请等待解封或联系管理员";
        jianAuthFailed = true;
        dataSourceStatus[source] = {
            connected: false,
            errorType: ERROR_TYPES.CONNECTION_REFUSED,
            errorMessage: message
        };
        showDataSourceError(source, ERROR_TYPES.CONNECTION_REFUSED, message);
        console.error(`❌ ${message}，已停止重连`);
        return true;
    }

    if (!code) return false;

    const refreshableCodes = [4001, 4003, 4004];
    const fatalCodes = [4002, 4005, 4006, 4201, 4202];
    const messageMap = {
        4001: "Jian 未携带访问令牌",
        4002: "Jian 令牌格式错误",
        4003: "Jian 访问令牌无效",
        4004: "Jian 访问令牌已过期",
        4005: "Jian 令牌并发连接已满",
        4006: "Jian 账号已被封禁",
        4201: "Jian 长期 Token 无效",
        4202: "Jian 长期 Token 已过期"
    };
    const message = messageMap[code] || `Jian 鉴权失败（code ${code}）`;

    if (refreshableCodes.includes(code) && CONFIG.JIAN_REFRESH_TOKEN && !fatalCodes.includes(code)) {
        // 访问令牌过期/无效：清空缓存，下次重连自动换取新票
        jianAccessToken = "";
        jianAccessExpireAt = 0;
        console.warn(`⚠️ ${message}，正在重新获取访问令牌`);
        return true;
    }

    jianAuthFailed = true;
    dataSourceStatus[source] = {
        connected: false,
        errorType: ERROR_TYPES.CONNECTION_REFUSED,
        errorMessage: message
    };
    showDataSourceError(source, ERROR_TYPES.CONNECTION_REFUSED, message);
    console.error(`❌ ${message}，已停止重连`);
    return true;
}

/**
 * 处理 Jian 服务端错误帧
 * @param {Object} msg - 错误帧
 * @param {string} source - 数据源标识（jian 或 intensity）
 */
function handleJianErrorFrame(msg, source = "jian") {
    const code = Number(msg.code) || 0;
    const message = msg.message || "Jian 服务端返回错误";
    console.error(`❌ Jian 错误帧：${message}（code=${code}）`);

    const refreshableCodes = [4001, 4003, 4004];
    const fatalCodes = [4002, 4005, 4006, 4201, 4202];
    const noRefreshToken = !CONFIG.JIAN_REFRESH_TOKEN;
    const text = `${msg.message || ""} ${msg.error || ""}`;
    // 部分错误帧不带 code，只能按 message 识别
    const isBanned = /封禁|banned/i.test(text);
    const isConnLimit = /超过服务器连接限制|conn_limit/i.test(text);
    const isFatal = isBanned || isConnLimit || fatalCodes.includes(code) ||
        (refreshableCodes.includes(code) && noRefreshToken);

    if (isFatal) {
        jianAuthFailed = true;
        dataSourceStatus[source] = {
            connected: false,
            errorType: ERROR_TYPES.CONNECTION_REFUSED,
            errorMessage: message
        };
        showDataSourceError(source, ERROR_TYPES.CONNECTION_REFUSED, message);
        return;
    }

    // 访问令牌过期/无效：清空缓存，下次重连自动换取新票
    if (refreshableCodes.includes(code)) {
        jianAccessToken = "";
        jianAccessExpireAt = 0;
        console.warn(`⚠️ ${message}，下次重连将重新获取访问令牌`);
    }
}

/**
 * 创建 Jian 首连快照判定窗口
 * 连接后 3 秒内收到的数据视为初始化快照，不触发强制显示
 */
function createJianInitWindow() {
    const win = { done: false };
    setTimeout(() => { win.done = true; }, 3000);
    return win;
}

/**
 * 关闭 Jian /all WebSocket 连接
 */
function closeJianAllWss() {
    if (jianAllWebSocket) {
        try {
            jianAllWebSocket.close(1000, "Jian WSS主动关闭");
            console.log("✅ Jian /all WebSocket已关闭");
        } catch (err) {
            console.error("关闭Jian /all WebSocket失败：", err);
        } finally {
            jianAllWebSocket = null;
        }
    }
    if (jianAllPingTimer) {
        clearInterval(jianAllPingTimer);
        jianAllPingTimer = null;
    }
}

/**
 * 初始化 Jian /all 聚合 WebSocket 连接
 * 该连接提供预警、台网测定、海啸、气象等公开源快照与增量（不含烈度速报）
 */
function initJianAllWss() {
    if (jianAuthFailed) {
        console.log("⚠️ Jian 鉴权失败，跳过 /all 连接");
        return;
    }
    if (isConnectingJianAllWs) {
        console.log("⚠️ Jian /all WebSocket正在连接中，跳过重复连接");
        return;
    }
    if (jianAllWebSocket && jianAllWebSocket.readyState === 1) {
        console.log("✅ Jian /all WebSocket已是活跃状态，跳过重新初始化");
        return;
    }

    isConnectingJianAllWs = true;
    closeJianAllWss();

    fetchJianAccessToken().then(token => {
        if (jianAuthFailed) {
            isConnectingJianAllWs = false;
            return;
        }

        const url = buildJianWsUrl("/all", token);
        jianAllWebSocket = createWebSocket(url, {
            onOpen: (socket) => {
                isConnectingJianAllWs = false;
                jianAllConnectedAt = Date.now();
                // 重置去重缓存与初始化窗口
                jianAllSeenMd5 = {};
                jianAllInitWindow = createJianInitWindow();
                console.log("✅ Jian /all WebSocket连接成功");

                jianAllPingTimer = setInterval(() => {
                    if (socket && socket.readyState === 1) {
                        try {
                            socket.send("ping");
                        } catch (err) {
                            console.error("发送Jian ping失败：", err);
                            clearInterval(jianAllPingTimer);
                            if (socket && socket.readyState !== 3) socket.close();
                        }
                    }
                }, 30000);
            },
            onMessage: (e) => handleJianAllMessage(e),
            onClose: (event) => {
                isConnectingJianAllWs = false;
                console.log(`Jian /all WebSocket关闭：${event.code} - ${event.reason}`);

                if (jianAllConnectedAt && Date.now() - jianAllConnectedAt >= 60000) {
                    jianAllReconnectCount = 0;
                }
                jianAllConnectedAt = 0;

                if (handleJianAuthClose("jian", event)) {
                    clearInterval(jianAllPingTimer);
                    jianAllPingTimer = null;
                    jianAllWebSocket = null;
                    return;
                }

                if (event.code !== 1000) {
                    updateDataSourceStatus("jian", event.code, jianAllReconnectCount);
                }

                clearInterval(jianAllPingTimer);
                jianAllPingTimer = null;
                jianAllWebSocket = null;
            },
            onError: () => {
                isConnectingJianAllWs = false;
            },
            reconnectCallback: initJianAllWss,
            reconnectCount: jianAllReconnectCount++
        });

        if (!jianAllWebSocket) {
            isConnectingJianAllWs = false;
        }
    }).catch(err => {
        isConnectingJianAllWs = false;
        handleJianTokenError(err, "jian", initJianAllWss);
    });

    // 台风数据（Jian HTTP API）独立于 /all 推送，仅首次初始化一次
    if (CONFIG.PAGE_ENABLED[5] && !isJianInited) {
        setTimeout(async () => {
            try {
                console.log("🌀 正在获取台风数据（Jian Project台风API）...");
                const typhoonData = await fetchTyphoonData();
                if (typhoonData === null) {
                    console.log("⚠️ 台风接口请求失败，跳过初始化显示");
                } else {
                    parseTyphoonData(typhoonData, "jian", true);
                }
                startTyphoonUpdateTimer();
            } catch (err) {
                console.error("初始化台风数据失败：", err);
            }
        }, 100);
    }
    isJianInited = true;
}

/**
 * 处理 Jian /all 消息
 * 首连为 {type:"all", "source：xxx":{Data,md5}} 快照，后续为单源信封
 */
function handleJianAllMessage(e) {
    if (!e.data) return;
    if (typeof e.data === "string") {
        const text = e.data.trim();
        // 心跳探测可能收到纯文本 ping/pong
        if (!text || text === "ping" || text === "pong") return;
        if (!text.startsWith("{") && !text.startsWith("[")) return;
    }

    let parsed;
    try {
        parsed = JSON.parse(e.data);
    } catch (err) {
        console.error("❌ Jian 数据解析失败：", err, "原始数据：", e.data);
        return;
    }

    const messages = Array.isArray(parsed) ? parsed : [parsed];
    messages.forEach(msg => handleJianEnvelope(msg));
}

/**
 * 处理单条 Jian 信封消息
 */
function handleJianEnvelope(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "heartbeat" || msg.type === "pong") return;
    // 鉴权错误帧可能不带 type，仅含 {ok:false, code, error, message}
    if (msg.type === "error" || (msg.ok === false && msg.code)) {
        handleJianErrorFrame(msg, "jian");
        return;
    }

    // 首连快照：键名形如 source：cea / source:cea
    if (msg.type === "all" && !msg.Data) {
        Object.keys(msg).forEach(key => {
            const match = key.match(/^source[：:](.+)$/);
            if (!match) return;
            const item = msg[key];
            if (item && item.Data) {
                dispatchJianSource(match[1].trim(), item.Data, item.md5 || "");
            }
        });
        markDataSourceConnected("jian");
        return;
    }

    if (!msg.Data) return;
    dispatchJianSource(msg.type || "unknown", msg.Data, msg.md5 || "");
}

/**
 * 按来源分发 Jian 业务数据
 * @param {string} source - 源标识，如 cea/cenc/weather/nmefc-tsunami
 * @param {Object} data - 业务数据
 * @param {string} md5 - 服务端数据哈希
 */
function dispatchJianSource(source, data, md5) {
    if (!data) return;

    const isInitial = !(jianAllInitWindow && jianAllInitWindow.done);
    const dedupKey = `${source}_${md5 || ""}_${data.id || ""}_${data.number ?? ""}_${data.originTime ?? ""}`;
    if (jianAllSeenMd5[dedupKey]) return;
    jianAllSeenMd5[dedupKey] = true;

    // 收到任意有效业务帧即视为连通
    markDataSourceConnected("jian");

    switch (source) {
        case "cea":
        case "cea-pr":
            handleJianCeaData(data, source, isInitial);
            break;
        case "cenc":
        case "beijing":
        case "yunnan":
        case "shanxi":
        case "ningxia":
            handleJianMeasureData(data, source, isInitial);
            break;
        case "weather":
            handleJianWeatherData(data);
            break;
        case "nmefc-tsunami":
            handleJianTsunamiData(data, isInitial);
            break;
        default:
            // 其他境外源当前页面不展示
            break;
    }
}

/**
 * 处理 Jian CEA / CEA-PR 预警数据
 */
function handleJianCeaData(data, source, isInitial) {
    if (!data || !data.id || !data.placeName || !data.magnitude) return;

    console.log(`✅ 收到Jian CEA预警：${source} - ${data.placeName} ${data.magnitude}级（第${data.number || 1}报）`);

    const adaptedData = {
        id: data.id,
        eventId: data.id,
        placeName: data.placeName,
        magnitude: data.magnitude,
        shockTime: formatJianTime(data.originTime),
        depth: data.depth,
        // Jian CEA 不提供预计最大烈度，保留字段兼容
        epiIntensity: data.epiIntensity ?? data.maxIntensity ?? "",
        updates: data.number || data.updates || 1,
        source: source === "cea-pr" ? "cea-pr" : "cea",
        province: source === "cea-pr" ? (data.province || extractProvinceFromWhews(data.placeName)) : ""
    };

    parseAlertData(adaptedData, adaptedData.source, isInitial);
}

/**
 * 处理 Jian CENC 及省级台网测定数据
 */
function handleJianMeasureData(data, source, isInitial) {
    if (!data || !data.placeName || !data.magnitude) return;

    console.log(`✅ 收到Jian ${source}台网测定：${data.placeName} ${data.magnitude}级`);

    const adaptedData = {
        id: data.id || "",
        placeName: data.placeName,
        magnitude: data.magnitude,
        shockTime: formatJianTime(data.originTime),
        depth: data.depth,
        infoTypeName: data.infoTypeName || (source === "cenc" ? "测定" : ""),
        maxIntensity: data.maxIntensity || "",
        latitude: data.latitude,
        longitude: data.longitude,
        updateTime: data.updateTime || ""
    };

    parseMeasureData(adaptedData, source, isInitial);
}

/**
 * 处理 Jian 气象预警数据
 * 字段与 WHEWS 气象预警基本一致，补充生效/更新时间后复用现有渲染
 */
function handleJianWeatherData(data) {
    if (!data || !data.id) return;

    const adaptedData = {
        ...data,
        effective: data.originTime || data.effective || "",
        updateTime: data.relieveTime || data.originTime || ""
    };

    handleWhewsWeatherData({ Data: adaptedData });
}

/**
 * 处理 Jian 自然资源部海啸预警数据
 * 适配为 parseTsunamiData 期望的结构
 */
function handleJianTsunamiData(data, isInitial) {
    if (!data || !data.id) return;

    const level = data.level || "";
    const hasLevel = /红色|橙色|黄色|蓝色/.test(level);
    const description = (data.description || "").trim();
    const hasShock = data.magnitude !== undefined && data.magnitude !== null;

    const adaptedData = {
        id: data.id,
        code: data.headline || "",
        warningInfo: {
            title: `${hasLevel ? level : ""}${data.title || "海啸信息"}`,
            level: level
        },
        details: { batch: data.number || 1 },
        // 有公报正文时直接作为正文，不再拼接 shockInfo
        shockInfo: (!description && hasShock) ? {
            shockTime: formatJianTime(data.originTime),
            placeName: data.place || "未知位置",
            magnitude: data.magnitude,
            depth: data.depth,
            latitude: data.latitude,
            longitude: data.longitude
        } : null,
        timeInfo: { updateDate: formatJianTime(data.originTime) },
        forecasts: [],
        waterLevelMonitoring: [],
        description: description
    };

    parseTsunamiData(adaptedData, "jian", isInitial);
}

/**
 * 关闭 Jian /cenc-ir WebSocket 连接
 */
function closeJianIrWss() {
    if (jianIrWebSocket) {
        try {
            jianIrWebSocket.close(1000, "Jian烈度速报WSS主动关闭");
            console.log("✅ Jian /cenc-ir WebSocket已关闭");
        } catch (err) {
            console.error("关闭Jian /cenc-ir WebSocket失败：", err);
        } finally {
            jianIrWebSocket = null;
        }
    }
    if (jianIrPingTimer) {
        clearInterval(jianIrPingTimer);
        jianIrPingTimer = null;
    }
}

/**
 * 初始化 Jian /cenc-ir 烈度速报 WebSocket 连接
 */
function initJianIrWss() {
    if (jianAuthFailed) {
        console.log("⚠️ Jian 鉴权失败，跳过 /cenc-ir 连接");
        return;
    }
    if (!isJianIntensitySource()) {
        console.log("⚠️ 当前烈度速报未使用Jian，跳过 /cenc-ir 连接");
        return;
    }
    if (isConnectingJianIrWs) {
        console.log("⚠️ Jian /cenc-ir WebSocket正在连接中，跳过重复连接");
        return;
    }
    if (jianIrWebSocket && jianIrWebSocket.readyState === 1) {
        console.log("✅ Jian /cenc-ir WebSocket已是活跃状态，跳过重新初始化");
        return;
    }

    isConnectingJianIrWs = true;
    closeJianIrWss();

    fetchJianAccessToken().then(token => {
        if (jianAuthFailed) {
            isConnectingJianIrWs = false;
            return;
        }

        const url = buildJianIrWsUrl(token);
        jianIrWebSocket = createWebSocket(url, {
            onOpen: (socket) => {
                isConnectingJianIrWs = false;
                jianIrConnectedAt = Date.now();
                jianIrSeenMd5 = {};
                jianIrInitWindow = createJianInitWindow();
                console.log("✅ Jian /cenc-ir WebSocket连接成功");

                jianIrPingTimer = setInterval(() => {
                    if (socket && socket.readyState === 1) {
                        try {
                            socket.send("ping");
                        } catch (err) {
                            console.error("发送Jian烈度速报ping失败：", err);
                            clearInterval(jianIrPingTimer);
                            if (socket && socket.readyState !== 3) socket.close();
                        }
                    }
                }, 30000);
            },
            onMessage: (e) => handleJianIrMessage(e),
            onClose: (event) => {
                isConnectingJianIrWs = false;
                console.log(`Jian /cenc-ir WebSocket关闭：${event.code} - ${event.reason}`);

                if (jianIrConnectedAt && Date.now() - jianIrConnectedAt >= 60000) {
                    jianIrReconnectCount = 0;
                }
                jianIrConnectedAt = 0;

                if (handleJianAuthClose("intensity", event)) {
                    clearInterval(jianIrPingTimer);
                    jianIrPingTimer = null;
                    jianIrWebSocket = null;
                    return;
                }

                if (event.code !== 1000) {
                    updateDataSourceStatus("intensity", event.code, jianIrReconnectCount);
                }

                clearInterval(jianIrPingTimer);
                jianIrPingTimer = null;
                jianIrWebSocket = null;
            },
            onError: () => {
                isConnectingJianIrWs = false;
            },
            reconnectCallback: initJianIrWss,
            reconnectCount: jianIrReconnectCount++
        });

        if (!jianIrWebSocket) {
            isConnectingJianIrWs = false;
        }
    }).catch(err => {
        isConnectingJianIrWs = false;
        handleJianTokenError(err, "intensity", initJianIrWss);
    });
}

/**
 * 处理 Jian /cenc-ir 消息
 */
function handleJianIrMessage(e) {
    if (!e.data) return;
    if (typeof e.data === "string") {
        const text = e.data.trim();
        if (!text || text === "ping" || text === "pong") return;
        if (!text.startsWith("{")) return;
    }

    let msg;
    try {
        msg = JSON.parse(e.data);
    } catch (err) {
        console.error("❌ Jian 烈度速报解析失败：", err, "原始数据：", e.data);
        return;
    }

    if (!msg || msg.type === "heartbeat" || msg.type === "pong") return;
    // 鉴权错误帧可能不带 type，仅含 {ok:false, code, error, message}
    if (msg.type === "error" || (msg.ok === false && msg.code)) {
        handleJianErrorFrame(msg, "intensity");
        return;
    }
    if (!msg.Data) return;

    const data = msg.Data;
    const dedupKey = `${msg.md5 || ""}_${data.id || ""}_${data.version ?? ""}_${data.originTime ?? ""}`;
    if (jianIrSeenMd5[dedupKey]) return;
    jianIrSeenMd5[dedupKey] = true;

    markDataSourceConnected("intensity");
    handleJianIrData(data, !(jianIrInitWindow && jianIrInitWindow.done));
}

/**
 * 从 Jian 烈度速报的等值线或文字说明中提取推测最高烈度
 * 实际推送无 maxIntensity 字段，烈度值在 contourGeoJson 的 INT 属性中
 */
function extractJianEstimatedIntensity(data) {
    const features = data?.contourGeoJson?.features;
    if (Array.isArray(features)) {
        let max = 0;
        features.forEach(feature => {
            const value = Number(feature?.properties?.INT);
            if (Number.isFinite(value) && value > max) max = value;
        });
        if (max > 0) return max;
    }

    const match = String(data?.intensityInfoText || "").match(/最高烈度(?:为)?\s*(\d+(?:\.\d+)?)\s*度/);
    return match ? Number(match[1]) : 0;
}

/**
 * 处理 Jian 烈度速报数据
 * 适配为 parseIntensityData 期望的 NowQuake 结构
 */
function handleJianIrData(data, isInitial) {
    if (!data || !data.id || !data.placeName) return;

    console.log(`✅ 收到Jian烈度速报：${data.placeName} ${data.magnitude}级`);

    // 兼容可能存在的仪器烈度字段；当前实际推送通常不含
    const instrumentMax = Number(data.maxIntensity ?? data.intensity);

    const adaptedData = {
        eq_id: data.uniEventId || data.id,
        happen_time: formatJianTime(data.originTime),
        update_time: data.gmtPublish || formatJianTime(data.originTime),
        hypocenter: data.placeName,
        magnitude: Number(data.magnitude) || 0,
        depth: (data.depth !== undefined && data.depth !== null) ? data.depth : "未知",
        maxintensity: (Number.isFinite(instrumentMax) && instrumentMax > 0) ? instrumentMax : 0,
        estimated_intensity: extractJianEstimatedIntensity(data),
        maxforecastintensity: 0,
        info: String(data.intensityInfoText || "").replace(/^\uFEFF/, "").replace(/\r/g, ""),
        stations: []
    };

    parseIntensityData(adaptedData, isInitial);
}

// ==================== WHEWS 数据处理 ====================

/**
 * 处理WHEWS CEA/CEA-PR预警数据
 * 通过source字段区分国家级(cea)和省级(cea-pr)
 */
function handleWhewsCeaData(msg) {
    const d = msg.Data;
    if (!d || !d.id || !d.placeName || !d.magnitude) return;
    
    const source = msg.source || "cea"; // source在消息顶层，不在Data内
    const md5 = msg.md5 || "";
    
    // 去重
    const dedupKey = `${d.id}_${d.updates || 1}_${md5}`;
    if (whewsCeaSeenIds[dedupKey]) return;
    whewsCeaSeenIds[dedupKey] = true;
    
    // 连接后3秒内的数据都是初始化批次，不强制显示
    const isInitial = !(whewsCeaSeenIds._initWindow && whewsCeaSeenIds._initWindow._done);
    
    console.log(`✅ 收到WHEWS CEA预警：${source} - ${d.placeName} ${d.magnitude}级 (第${d.updates || 1}报)`);
    
    // 适配为parseAlertData期望的格式
    const adaptedData = {
        id: d.id,
        eventId: d.id,
        placeName: d.placeName,
        magnitude: d.magnitude,
        shockTime: d.shockTime,
        depth: d.depth,
        epiIntensity: d.epiIntensity,
        updates: d.updates || 1,
        // source区分国家级/省级
        source: source === "cea-pr" ? "cea-pr" : "cea",
        // 省级源：province是发布预警的省级分中心，fallback到placeName提取
        province: source === "cea-pr" ? (d.province || extractProvinceFromWhews(d.placeName)) : ""
    };
    
    parseAlertData(adaptedData, adaptedData.source, isInitial);
}

/**
 * 从WHEWS CENC情报数据中提取省份信息
 */
function extractProvinceFromWhews(placeName) {
    if (!placeName) return "";
    const provinces = ["北京","天津","上海","重庆","河北","山西","辽宁","吉林","黑龙江","江苏","浙江","安徽","福建","江西","山东","河南","湖北","湖南","广东","海南","四川","贵州","云南","陕西","甘肃","青海","台湾","内蒙古","广西","西藏","宁夏","新疆","香港","澳门"];
    for (const p of provinces) {
        if (placeName.indexOf(p) === 0 || placeName.indexOf(p) >= 0) return p;
    }
    return "";
}

/**
 * 处理WHEWS台网测定数据
 * 包含 CENC（国家台网）与各省级地震局（北京/云南/宁夏/山西/山东/广西）
 * 各局字段略有差异（省级局一般无 infoTypeName，部分缺 depth），统一适配后复用 parseMeasureData()
 */
function handleWhewsMeasureData(msg) {
    const d = msg.Data;
    const source = msg.source || "cenc";
    if (!d || !d.placeName || !d.magnitude) return;
    
    const md5 = msg.md5 || "";
    
    // md5去重（服务端对每条Data算的哈希，天然全局唯一）
    if (md5 && whewsCencSeenMd5[md5]) return;
    if (md5) whewsCencSeenMd5[md5] = true;
    
    // 连接后3秒内的数据都是初始化批次，不强制显示
    const isInitial = !(whewsCencSeenMd5._initWindow && whewsCencSeenMd5._initWindow._done);
    
    console.log(`✅ 收到WHEWS ${source}台网测定：${d.placeName} ${d.magnitude}级`);
    
    // 适配为parseMeasureData期望的格式
    const adaptedData = {
        id: d.id || "",
        placeName: d.placeName,
        magnitude: d.magnitude,
        shockTime: d.shockTime,
        depth: d.depth,
        infoTypeName: d.infoTypeName || (source === "cenc" ? "测定" : ""),
        maxIntensity: d.maxIntensity || "",
        latitude: d.latitude,
        longitude: d.longitude,
        updateTime: d.updateTime
    };
    
    parseMeasureData(adaptedData, source, isInitial);
}

/**
 * 处理WHEWS海啸预警数据（NMEFC）
 * 格式与 Fan Studio 海啸几乎一致，仅 level 在 warningInfo.level 而非嵌入 title
 * 适配后复用 parseTsunamiData() 渲染
 */
function handleWhewsTsunamiData(msg) {
    const d = msg.Data;
    
    // 连接后3秒内的数据都是初始化批次，不强制显示
    const isInitial = !(whewsTsunamiSeenIds._initWindow && whewsTsunamiSeenIds._initWindow._done);
    
    // WHEWS格式适配：将 warningInfo.level 注入 title 以便 parseTsunamiData 提取级别
    // level: 信息/解除/蓝色/黄色/橙色/红色
    if (d && d.warningInfo && d.warningInfo.level) {
        const level = d.warningInfo.level;
        if (/红色|橙色|黄色|蓝色/.test(level)) {
            d.warningInfo.title = level + d.warningInfo.title;
        }
    }
    
    parseTsunamiData(d, "whews", isInitial);
}

/**
 * 判断气象预警级别
 * 优先按颜色词识别（红色/橙色/黄色/蓝色），没有颜色词时再按级别数字
 * 级别数字需带边界，避免 “III级” 被 “I级” 误判成红色
 * @param {string} text - 标题/正文
 * @returns {string} - 红色/橙色/黄色/蓝色/默认
 */
function detectWeatherLevel(text) {
    const content = String(text || "");
    if (/红色/.test(content)) return "红色";
    if (/橙色/.test(content)) return "橙色";
    if (/黄色/.test(content)) return "黄色";
    if (/蓝色/.test(content)) return "蓝色";

    if (/Ⅰ级|\bI级/i.test(content)) return "红色";
    if (/Ⅱ级|\bII级/i.test(content)) return "橙色";
    if (/Ⅲ级|\bIII级/i.test(content)) return "黄色";
    if (/Ⅳ级|\bIV级/i.test(content)) return "蓝色";
    return "默认";
}

/**
 * 处理WHEWS气象预警数据
 * WHEWS气象预警格式可能包含：id, headline, description, effective, updateTime, level/severity
 */
function handleWhewsWeatherData(msg) {
    const d = msg.Data;
    const colorMap = {红色: "#FF0000", 橙色: "#FF7F50", 黄色: "#FFFF00", 蓝色: "#1E90FF", 默认: PAGE_COLOR_MAP[4]};
    
    if (!d || !d.id || (!d.headline && !d.title && !d.description)) {
        dom.weatherTag.style.backgroundColor = colorMap["默认"];
        renderHistoryData(4, false, "暂无气象预警数据", "", colorMap["默认"]);
        lastWeather = "";
        return;
    }
    
    const headline = d.headline || d.title || "";
    const description = d.description || d.message || d.content || "";
    const effective = d.effective || d.startTime || "";
    const updateTime = d.updateTime || d.createTime || "";
    
    // 去重
    const dedupKey = `${d.id}_${headline}_${updateTime}`;
    if (dedupKey === lastWeather) return;
    lastWeather = dedupKey;
    
    console.log(`✅ 收到气象预警：${headline}`);
    
    // 颜色判断：颜色词优先，没有颜色词时按级别数字
    const level = detectWeatherLevel(headline + (d.level || d.severity || ""));

    const targetColor = colorMap[level];
    dom.weatherTag.style.backgroundColor = targetColor;
    
    const line1 = `${headline}${effective ? `（生效时间：${effective}）` : ""}`;
    const line2 = description || "请做好相关防范措施";
    
    CONFIG.WEATHER_FORCED ? renderRealTimeData(4, true, line1, line2, targetColor) : renderHistoryData(4, true, line1, line2, targetColor);
    if (currentPage === 4) startPageLogic();
}

// 验证烈度速报数据的完整性
function validateIntensityData(data) {
    return data?.eq_id && data?.happen_time && data?.magnitude !== undefined && data?.maxintensity !== undefined;
}

// 检查数据是否过期
function isExpiredData(data) {
    // 检查烈度速报的更新时间
    if (data.update_time) {
        const updateTime = new Date(data.update_time);
        if (!isNaN(updateTime.getTime())) {
            return Date.now() - updateTime.getTime() > ONE_DAY;
        }
    }
    // 检查海啸预警的更新时间
    if (data.timeInfo && data.timeInfo.updateDate) {
        const updateTime = new Date(data.timeInfo.updateDate);
        if (!isNaN(updateTime.getTime())) {
            return Date.now() - updateTime.getTime() > ONE_DAY;
        }
    }
    return false;
}

// 提取烈度速报的基本信息
function extractIntensityInfo(data) {
    return {
        happenTime: data.happen_time || "未知时间",
        updateTime: data.update_time || "未知时间",
        hypocenter: data.hypocenter || "未知震中",
        mag: data.magnitude || 0,
        depth: (data.depth !== undefined && data.depth !== null) ? data.depth : "未知",
        maxInt: data.maxintensity !== undefined ? data.maxintensity : 0, // 计测烈度
        estimatedInt: data.estimated_intensity !== undefined ? data.estimated_intensity : 0, // 推测烈度
        maxForecastInt: data.maxforecastintensity !== undefined ? data.maxforecastintensity : 0
    };
}

// 生成信息文本
function generateInfoText(info) {
    if (typeof info !== 'string' || info.trim() === "" || info.toLowerCase() === "null") {
        return "";
    }
    let processedInfo = info.trim();
    // 替换英文标点为中文标点
    processedInfo = processedInfo
        .replace(/\./g, "。")
        .replace(/,/g, "，")
        .replace(/;/g, "；")
        .replace(/!/g, "！")
        .replace(/\?/g, "？")
        .replace(/:/g, "：")
        .replace(/\(/g, "（")
        .replace(/\)/g, "）");
    return processedInfo;
}

// 生成台站信息文本
function generateStationsText(stations) {
    if (!Array.isArray(stations) || stations.length === 0) {
        return "";
    }
    
    // 过滤有效站点：计测烈度>最小烈度 且 距离震中≤最大距离
    const validStations = stations.filter(s => 
        s.int !== undefined && 
        s.int > CONFIG.INTENSITY_CONFIG.MIN_INTENSITY && 
        s.distance <= CONFIG.INTENSITY_CONFIG.MAX_STATION_DISTANCE
    );
    
    if (validStations.length === 0) {
        return "";
    }
    
    // 按计测烈度从高到低排序
    validStations.sort((a, b) => b.int - a.int);
    
    let stationsText = " 部分台站计测烈度信息：";
    validStations.forEach((st, i) => {
        // 地区信息
        const province = st.location_name?.province || "";
        const city = st.location_name?.city || "";
        const county = st.location_name?.county || "";
        const town = st.location_name?.town || "";
        const area = [province, city, county, town].filter(Boolean).join("");
        
        // 核心字段
        const stationName = st.name || "未知站";
        const intVal = st.int.toFixed(1);
        const dist = st.distance.toFixed(1);
        const forecastInt = st.forecast_int.toFixed(1);
        const pga = st.pga.toFixed(1);
        const pgv = st.pgv.toFixed(1);

        // 通顺化拼接
        stationsText += `${stationName}（${area}）：距震中${dist}公里，计测烈度${intVal}度，预测烈度${forecastInt}度，PGA ${pga}gal，PGV ${pgv}cm/s`;
        if (i < validStations.length - 1) stationsText += "；";
    });
    
    return stationsText;
}

// 设置CSS变量，使用config.js中的颜色配置
function setCSSVariables() {
    const root = document.documentElement;
    root.style.setProperty('--color-alert', PAGE_COLOR_MAP[0]);
    root.style.setProperty('--color-measure', PAGE_COLOR_MAP[1]);
    root.style.setProperty('--color-intensity', PAGE_COLOR_MAP[2]);
    root.style.setProperty('--color-tsunami', PAGE_COLOR_MAP[3]);
    root.style.setProperty('--color-weather', PAGE_COLOR_MAP[4]);
    root.style.setProperty('--color-typhoon', PAGE_COLOR_MAP[5]);
}

// 初始化时设置CSS变量
setCSSVariables();

// ====================== 最终优化的 parseIntensityData 函数（仅改此处！） ======================
function parseIntensityData(data, isInitial = false) {
    if (!validateIntensityData(data)) return;

    console.log(`✅ 收到烈度速报数据：${data.hypocenter} ${data.magnitude}级`);

    const uniqueId = `${data.eq_id}_${data.magnitude}_${data.happen_time}_${data.update_time || Date.now()}`;
    if (uniqueId === lastIntensity) return;
    lastIntensity = uniqueId;

    if (isExpiredData(data)) {
        renderHistoryData(2, false, "暂无烈度速报数据");
        currentIntensityData = null;
        return;
    }

    // 保存当前显示的烈度速报数据
    currentIntensityData = data;

    const intensityInfo = extractIntensityInfo(data);
    const infoText = generateInfoText(data.info);
    const stationsText = generateStationsText(data.stations);

    // 构建烈度信息文本
    let intensityText = "";
    
    // 优先显示计测烈度（台站实测）- 使用"最大仪器烈度"表述
    if (intensityInfo.maxInt > 0) {
        intensityText = `最大仪器烈度<span class="highlight-num">${intensityInfo.maxInt.toFixed(1)}</span>度`;
    } 
    // 如果没有计测烈度但有推测烈度，显示推测烈度
    else if (intensityInfo.estimatedInt > 0) {
        intensityText = `推测最高烈度<span class="highlight-num">${intensityInfo.estimatedInt.toFixed(1)}</span>度`;
    }
    
    // 预测/推测烈度显示
    if (intensityInfo.maxForecastInt > 0) {
        if (intensityText) intensityText += "，";
        intensityText += `推测最大烈度<span class="highlight-num">${intensityInfo.maxForecastInt.toFixed(1)}</span>度`;
    }

    // 最终文本合并成一行在第二行显示
    const line1 = `中国地震台网中心烈度速报（更新时间：${intensityInfo.updateTime}）`;
    const line2 = `${intensityInfo.happenTime} ${intensityInfo.hypocenter} 发生<span class="highlight-num">${intensityInfo.mag.toFixed(1)}</span>级地震，震源深度<span class="highlight-num">${intensityInfo.depth}</span>公里${intensityText ? "，" + intensityText : ""}。${infoText}${stationsText}`;

    // 立即处理数据，确保新数据能够触发强制显示
    if (isInitial) {
        renderHistoryData(2, true, line1, line2);
        // 对于初始化数据，确保触发滚动检查
        if (currentPage === 2) {
            startPageLogic();
        }
    } else {
        renderRealTimeData(2, true, line1, line2);
    }
}
// ==================================================================================

/**
 * 解析海啸预警数据
 * @param {Object} data - 海啸预警数据对象
 */
function parseTsunamiData(data, source, isInitial = false) {
    if (!data?.id || !data?.warningInfo) {
        renderHistoryData(3, false, "暂无海啸预警数据", "", PAGE_COLOR_MAP[3]);
        currentTsunamiData = null;
        return;
    }
    
    console.log(`✅ 收到海啸预警数据：${data.warningInfo?.title}`);

    const uniqueId = `${data.id}_${data.code || data.id}_${data.warningInfo?.title}_${data.details?.batch || 1}_${data.timeInfo?.updateDate || Date.now()}`;
    if (uniqueId === lastTsunami) return;
    lastTsunami = uniqueId;
    
    // 检查数据是否过期
    if (isExpiredData(data)) {
        renderHistoryData(3, false, "暂无海啸预警数据", "", PAGE_COLOR_MAP[3]);
        currentTsunamiData = null;
        return;
    }
    
    // 保存当前显示的海啸预警数据
    currentTsunamiData = data;
    
    const warn = data.warningInfo;
    const batch = data.details?.batch || 1;
    const shock = data.shockInfo;
    const time = data.timeInfo;
    
    // 海啸预警颜色映射
    const colorMap = {红色: "#FF0000", 橙色: "#FF7F50", 黄色: "#FFFF00", 蓝色: "#1E90FF", 默认: PAGE_COLOR_MAP[3]};
    // 提取预警级别
    const level = warn.title?.includes("红色") ? "红色" : warn.title?.includes("橙色") ? "橙色" : warn.title?.includes("黄色") ? "黄色" : warn.title?.includes("蓝色") ? "蓝色" : "默认";
    const targetColor = colorMap[level];
    
    // 处理沿海预报数据
    const forecast = Array.isArray(data.forecasts) && data.forecasts.length > 0 ? "本次地震事件预计会对我国沿岸造成重要影响。预报信息：" + data.forecasts.map(item => `${item.province || "未知区域"}${item.forecastArea || ""} ${item.estimatedArrivalTime || "未知时间"}到达，波高<span class="highlight-num">${item.maxWaveHeight || 0}</span>厘米`).join("；") : "";
    
    // 处理地震信息
    let shockInfo = "";
    if (shock) {
        shockInfo = `${shock.shockTime || "未知时间"} ${shock.placeName || "未知位置"} 发生<span class="highlight-num">${shock.magnitude || 0}</span>级地震，震源深度<span class="highlight-num">${shock.depth || "未知"}</span>公里，震中位于 ${shock.latitude || ""}°，${shock.longitude || ""}°`;
        if (forecast) {
            shockInfo += "。" + forecast;
        } else if (data.description) {
            // Jian 等数据源直接提供公报正文，优先展示，避免误判为“不会产生海啸”
            shockInfo += "。" + data.description;
        } else {
            // 没有预警信息时添加提示
            shockInfo += "。本次地震事件预计不会产生海啸，或不会对我国沿岸造成重要影响。";
        }
    } else if (forecast) {
        shockInfo = forecast;
    } else if (data.description) {
        // 无震参但有公报正文时直接展示正文
        shockInfo = data.description;
    } else {
        // 没有地震信息和预警信息时添加提示
        shockInfo = "本次地震事件预计不会产生海啸，或不会对我国沿岸造成重要影响。";
    }
    
    // 处理监测站数据
    let monitorInfo = "";
    if (Array.isArray(data.waterLevelMonitoring) && data.waterLevelMonitoring.length > 0) {
        const topStations = data.waterLevelMonitoring.slice(0, 3); // 只显示前3个监测站
        monitorInfo = "水位监测信息：" + topStations.map(station => `${station.stationName || "未知站"}（${station.location || "未知位置"}） ${station.time || "未知时间"}观测到波高<span class="highlight-num">${station.maxWaveHeight || 0}</span>厘米`).join("；");
    }
    
    // 构建显示文本
    let line1 = `自然资源部海啸预警 <span class="highlight-num">${batch}</span> 期：${warn.title || "海啸警报"}（更新时间：${time?.updateDate || "未知"}）`;
    
    let line2 = "";
    if (shockInfo) line2 = shockInfo;
    if (monitorInfo) {
        if (line2) line2 += "。" + monitorInfo;
        else line2 = monitorInfo;
    }
    
    // 确保以句号封尾
    if (line2 && !line2.endsWith("。")) {
        line2 += "。";
    }
    
    // 确保即使只有一行数据也能正确显示
    if (!line2 && line1) {
        line2 = line1;
        line1 = ``;
    }
    
    console.log(`📊 海啸预警数据显示：`);
    console.log(`   第一行：${line1}`);
    console.log(`   第二行：${line2}`);
    console.log(`   预警级别：${level}`);
    console.log(`   字体颜色：${targetColor}`);
    
    // 根据是否是初始化数据决定使用哪个渲染函数
    if (isInitial) {
        console.log(`🔄 初始化数据，使用renderHistoryData`);
        renderHistoryData(3, true, line1, line2, targetColor);
    } else {
        console.log(`⚡ 实时数据，使用renderRealTimeData`);
        renderRealTimeData(3, true, line1, line2, targetColor);
    }
}

/**
 * 格式化台风风圈半径
 * 四象限值（如 "320|270|300|250"）按 东北/东南/西南/西北 展开显示
 * @param {number|string} value - 风圈半径
 * @returns {string} - 带单位的显示文本
 */
function formatTyphoonRadius(value) {
    const text = String(value).trim();
    if (!text.includes("|")) return `${text}公里`;
    const quadrants = ["东北", "东南", "西南", "西北"];
    return text.split("|").map((v, i) => `${quadrants[i] || ""}${v}`).join("、") + "公里";
}

/**
 * 解析台风信息数据
 * @param {Object} data - 台风信息数据对象
 */
function parseTyphoonData(data, source, isInitial = false) {
    // data 参数可能是数组（直接传入Data数组）或对象（包含Data字段）
    let typhoonData = null;
    let md5Value = "";

    if (Array.isArray(data)) {
        // 直接传入的是Data数组
        typhoonData = data;
    } else if (data && data.Data && Array.isArray(data.Data)) {
        // 传入的是包含Data字段的对象
        typhoonData = data.Data;
        md5Value = data.md5 || "";
    }

    if (!typhoonData || typhoonData.length === 0) {
        renderHistoryData(5, false, "暂无台风信息数据", "", PAGE_COLOR_MAP[5]);
        currentTyphoonData = null;
        lastTyphoon = "";
        return;
    }

    console.log(`✅ 收到台风信息数据：共${typhoonData.length}个台风`);

    // 使用 md5 作为唯一标识（台风数据可能有多个，用md5判断整体数据是否更新）
    // Wolfx HTTP数据源无md5，使用关键字段组合作为唯一标识，仅数据真正变化时才触发更新
    const uniqueId = md5Value || typhoonData.map(t =>
        `${t.id}_${t.latitude}_${t.longitude}_${t.power}_${t.pressure}_${t.moveSpeed}_${t.moveDirection}_${t.radius7}_${t.radius10}_${t.radius12}_${t.windSpeed}_${t.type}`
    ).join('|');
    if (uniqueId === lastTyphoon) return;
    lastTyphoon = uniqueId;

    // 台风强度等级颜色映射（根据type字段）
    const typeColorMap = {
        "热带低压": "#87CEEB",
        "热带风暴": "#1E90FF",
        "强热带风暴": "#FF7F50",
        "台风": "#FF8C00",
        "强台风": "#FF4500",
        "超强台风": "#FF0000",
        "默认": PAGE_COLOR_MAP[5]
    };

    // 构建台风信息文本
    let line1 = `中国气象局台风信息（更新时间：${typhoonData[0]?.updateTime || "未知时间"}）`;
    let line2 = "";

    // 处理多台风情况
    typhoonData.forEach((typhoon, index) => {
        if (!typhoon.id || !typhoon.name) return;

        // 台风基本信息
        const typhoonName = `${typhoon.name}（${typhoon.name_en || typhoon.name}）`;
        const typhoonId = typhoon.id;
        const position = `中心位于<span class="highlight-num">${typhoon.latitude || "?"}°N</span>、<span class="highlight-num">${typhoon.longitude || "?"}°E</span>`;
        const type = typhoon.type || "未知等级";
        const power = typhoon.power || "?";
        const pressure = typhoon.pressure || "?";
        const windSpeed = typhoon.windSpeed || "?";
        const moveDirection = typhoon.moveDirection || "未知方向";
        const moveSpeed = typhoon.moveSpeed || "?";

        // 风圈半径信息
        let radiusInfo = "";
        if (typhoon.radius7 && typhoon.radius7 !== "" && typhoon.radius7 !== "null") {
            radiusInfo += `七级风圈半径<span class="highlight-num">${formatTyphoonRadius(typhoon.radius7)}</span>`;
        }
        if (typhoon.radius10 && typhoon.radius10 !== "" && typhoon.radius10 !== "null") {
            if (radiusInfo) radiusInfo += "，";
            radiusInfo += `十级风圈半径<span class="highlight-num">${formatTyphoonRadius(typhoon.radius10)}</span>`;
        }
        if (typhoon.radius12 && typhoon.radius12 !== "" && typhoon.radius12 !== "null") {
            if (radiusInfo) radiusInfo += "，";
            radiusInfo += `十二级风圈半径<span class="highlight-num">${formatTyphoonRadius(typhoon.radius12)}</span>`;
        }

        // 构建台风详细信息
        let typhoonInfo = `${typhoonId}号台风${typhoonName}，${position}，中心附近最大风力<span class="highlight-num">${power}</span>级（风速<span class="highlight-num">${windSpeed}</span>米/秒），中心最低气压<span class="highlight-num">${pressure}</span>百帕，当前强度等级<span class="highlight-num">${type}</span>，移动方向${moveDirection}，移动速度<span class="highlight-num">${moveSpeed}</span>公里/小时`;
        if (radiusInfo) {
            typhoonInfo += `，${radiusInfo}`;
        }

        // 多台风用分号分隔
        if (line2) {
            line2 += "；";
        }
        line2 += typhoonInfo;
    });

    // 如果没有有效的台风数据，显示默认信息
    if (!line2) {
        line2 = "当前西太平洋及南海海域无活跃台风。";
    } else {
        // 在最后添加句号
        line2 += "。";
    }

    // 保存当前显示的台风数据
    currentTyphoonData = { Data: typhoonData, md5: md5Value };

    console.log(`📊 台风信息数据显示：`);
    console.log(`   第一行：${line1}`);
    console.log(`   第二行：${line2}`);

    // 根据是否是初始化数据决定使用哪个渲染函数
    // 台风数据使用默认颜色（橙色），不根据强度等级动态改变颜色
    const targetColor = PAGE_COLOR_MAP[5];

    if (isInitial) {
        console.log(`🔄 初始化数据，使用renderHistoryData`);
        renderHistoryData(5, true, line1, line2, targetColor);
    } else {
        console.log(`⚡ 实时数据，使用renderRealTimeData`);
        renderRealTimeData(5, true, line1, line2, targetColor);
    }
}

/**
 * 重置页面显示为默认状态
 * 用于连接恢复后清除失败提示
 */
function resetPagesToDefault() {
    if (CONFIG.PAGE_ENABLED[0]) {
        renderHistoryData(0, false, "暂无地震预警数据");
    }
    if (CONFIG.PAGE_ENABLED[1]) {
        renderHistoryData(1, false, "暂无台网测定数据");
    }
    if (CONFIG.PAGE_ENABLED[3]) {
        renderHistoryData(3, false, "暂无海啸预警数据", "", PAGE_COLOR_MAP[3]);
    }
    if (CONFIG.PAGE_ENABLED[4]) {
        // 重置气象预警标签背景色为默认颜色
        dom.weatherTag.style.backgroundColor = PAGE_COLOR_MAP[4];
        renderHistoryData(4, false, "暂无气象预警数据", "", PAGE_COLOR_MAP[4]);
    }
    if (CONFIG.PAGE_ENABLED[5]) {
        // 台风数据来自HTTP定时更新且带去重，若本地仍有缓存则直接重绘，避免停留在"暂无"
        if (currentTyphoonData) {
            lastTyphoon = "";
            parseTyphoonData(currentTyphoonData, CONFIG.DATA_SOURCE, true);
        } else {
            renderHistoryData(5, false, "暂无台风信息数据", "", PAGE_COLOR_MAP[5]);
        }
    }
}

/**
 * 重置烈度速报页面显示为默认状态
 */
function resetIntensityPageToDefault() {
    if (CONFIG.PAGE_ENABLED[2]) {
        renderHistoryData(2, false, "暂无烈度速报数据");
    }
}

/**
 * 重置所有页面的颜色为默认值
 * 包括文本颜色和标签背景色（如气象预警的weatherTag）
 */
function resetAllPageColorsToDefault() {
    // 重置气象预警标签背景色
    if (dom.weatherTag) {
        dom.weatherTag.style.backgroundColor = PAGE_COLOR_MAP[4];
    }
    
    console.log('✅ 已重置所有页面颜色为默认值');
}

// 创建WebSocket连接的通用函数
function createWebSocket(url, options) {
    const {
        onOpen,
        onMessage,
        onClose,
        onError,
        onFailed,
        reconnectCallback,
        reconnectDelay = 3000,
        maxReconnectDelay = 30000,
        maxReconnectAttempts = CONFIG.MAX_WS_RECONNECT || 0,
        reconnectCount = 0
    } = options;
    
    // 检查网络状态
    if (!checkNetworkStatus()) {
        console.warn(`⚠️  网络连接异常，暂时不连接WebSocket: ${url}`);
        if (reconnectCallback) {
            setTimeout(reconnectCallback, reconnectDelay);
        }
        return null;
    }
    
    // 检查重连次数限制（0表示不限制）
    if (maxReconnectAttempts > 0 && reconnectCount >= maxReconnectAttempts) {
        console.error(`❌ 重连次数已达上限(${maxReconnectAttempts})，停止重连: ${url}`);
        if (onFailed) {
            try {
                onFailed();
            } catch (err) {
                console.error("WebSocket onFailed回调失败：", err);
            }
        }
        return null;
    }
    
    try {
        console.log(`正在连接WebSocket: ${url} (重连次数: ${reconnectCount})...`);
        const ws = new WebSocket(url);
        
        ws.onopen = () => {
            console.log(`✅ WebSocket连接成功: ${url}`);
            if (onOpen) {
                try {
                    onOpen(ws);
                } catch (err) {
                    console.error("WebSocket onOpen回调失败：", err);
                }
            }
        };
        
        ws.onmessage = (e) => {
            if (onMessage) {
                try {
                    onMessage(e, ws);
                } catch (err) {
                    console.error("WebSocket onMessage回调失败：", err);
                }
            }
        };
        
        ws.onclose = (event) => {
            console.log(`WebSocket关闭: ${url} - ${event.code} - ${event.reason}`);
            if (onClose) {
                try {
                    onClose(event, ws);
                } catch (err) {
                    console.error("WebSocket onClose回调失败：", err);
                }
            }
            
            // 检测是否由于网络问题导致连接失败
            if (event.code === 1006 && reconnectCount >= 2) {
                checkAndShowNetworkError(url, reconnectCount);
            }
            
            // 重连逻辑
            if (reconnectCallback) {
                // 计算重连延迟（指数退避）
                const delay = Math.min(reconnectDelay * Math.pow(2, reconnectCount), maxReconnectDelay);
                console.log(`将在${delay}ms后尝试重连: ${url} (重连次数: ${reconnectCount + 1})`);
                setTimeout(reconnectCallback, delay);
            }
        };
        
        ws.onerror = (error) => {
            // 更详细的错误处理
            let errorMessage = "未知错误";
            if (error.code) {
                switch (error.code) {
                    case 1000:
                        errorMessage = "连接正常关闭";
                        break;
                    case 1001:
                        errorMessage = "端点离开";
                        break;
                    case 1002:
                        errorMessage = "协议错误";
                        break;
                    case 1003:
                        errorMessage = "不支持的数据类型";
                        break;
                    case 1004:
                        errorMessage = "保留";
                        break;
                    case 1005:
                        errorMessage = "无状态码";
                        break;
                    case 1006:
                        errorMessage = "连接异常关闭";
                        break;
                    case 1007:
                        errorMessage = "数据格式错误";
                        break;
                    case 1008:
                        errorMessage = "消息违反政策";
                        break;
                    case 1009:
                        errorMessage = "消息过大";
                        break;
                    case 1010:
                        errorMessage = "扩展协商失败";
                        break;
                    case 1011:
                        errorMessage = "服务器内部错误";
                        break;
                    case 1012:
                        errorMessage = "服务重启";
                        break;
                    case 1013:
                        errorMessage = "暂时不可用";
                        break;
                    case 1014:
                        errorMessage = "错误的网关响应";
                        break;
                    case 1015:
                        errorMessage = "TLS握手失败";
                        break;
                    default:
                        errorMessage = `错误码: ${error.code}`;
                }
            }
            
            console.error(`❌ WebSocket错误: ${url} - ${errorMessage}`, error);
            
            // 检测是否由于网络问题导致连接错误
            if (reconnectCount >= 2) {
                checkAndShowNetworkError(url, reconnectCount);
            }
            
            if (onError) {
                try {
                    onError(error, ws);
                } catch (err) {
                    console.error("WebSocket onError回调失败：", err);
                }
            }
            
            // 错误时关闭连接，触发重连
            if (ws && ws.readyState !== 3) {
                try {
                    ws.close(1001, "错误重连");
                } catch (err) {
                    console.error("WebSocket错误关闭失败：", err);
                }
            }
        };
        
        return ws;
    } catch (err) {
        console.error(`❌ WebSocket初始化失败: ${url}`, err);
        if (reconnectCallback) {
            setTimeout(reconnectCallback, reconnectDelay);
        }
        return null;
    }
}

function clearTimer(){
    if(timer){clearTimeout(timer);timer=null}
}
function clearAllTimer(){
    clearTimer();
    if(typeof intHttpTimer !== 'undefined' && intHttpTimer){clearTimeout(intHttpTimer);intHttpTimer=null}
    if(typeof forcedTimer !== 'undefined' && forcedTimer){clearTimeout(forcedTimer);forcedTimer=null}
}

/**
 * 内存清理函数
 * 负责清理缓存数据和动画ID，防止内存泄漏
 */
function clearMemory() {
    // 清理缓存数据
    if (Object.keys(measureDataCache).length > 100) {
        // 保留最新的10条数据
        const keys = Object.keys(measureDataCache).sort((a, b) => {
            const timeA = measureDataCache[a].data.shockTime ? new Date(measureDataCache[a].data.shockTime).getTime() : 0;
            const timeB = measureDataCache[b].data.shockTime ? new Date(measureDataCache[b].data.shockTime).getTime() : 0;
            return timeB - timeA;
        });
        keys.slice(10).forEach(key => delete measureDataCache[key]);
    }
    
    // 清理动画ID（只清理已完成的动画，保留正在进行中的动画）
    // 检查动画ID对应的元素是否存在，不存在则清理
    Object.keys(animationIds).forEach(id => {
        const lineItem = document.querySelector(`[data-animation-id="${id}"]`);
        if (!lineItem) {
            delete animationIds[id];
        }
    });
    
    // 清理DOM缓存中不再需要的缓存
    if (Object.keys(domCache).length > 100) {
        // 保留当前页面和相邻页面的DOM缓存，清理其他页面的缓存
        const currentPageKey = `${currentPage}_`;
        const prevPageKey = `${(currentPage - 1 + totalPage) % totalPage}_`;
        const nextPageKey = `${(currentPage + 1) % totalPage}_`;
        
        Object.keys(domCache).forEach(key => {
            if (!key.startsWith(currentPageKey) && !key.startsWith(prevPageKey) && !key.startsWith(nextPageKey)) {
                delete domCache[key];
            }
        });
    }
}

/**
 * 启动内存清理定时器
 * 每5分钟执行一次内存清理
 */
// 检查烈度速报数据是否过期的函数
function checkIntensityExpiry() {
    if (currentIntensityData && isExpiredData(currentIntensityData)) {
        console.log("⚠️  烈度速报数据已过期，清理显示");
        renderHistoryData(2, false, "暂无烈度速报数据");
        currentIntensityData = null;
    }
}

// 检查海啸预警数据是否过期的函数
function checkTsunamiExpiry() {
    if (currentTsunamiData && isExpiredData(currentTsunamiData)) {
        console.log("⚠️  海啸预警数据已过期，清理显示");
        renderHistoryData(3, false, "暂无海啸预警数据");
        currentTsunamiData = null;
    }
}

// 启动烈度速报过期检查定时器
function startIntensityExpiryCheck() {
    if (intensityExpiryCheckTimer) clearInterval(intensityExpiryCheckTimer);
    // 每10分钟检查一次是否过期
    intensityExpiryCheckTimer = setInterval(checkIntensityExpiry, 10 * 60 * 1000);
    console.log("✅ 烈度速报过期检查定时器已启动");
}

// 启动海啸预警过期检查定时器
function startTsunamiExpiryCheck() {
    if (tsunamiExpiryCheckTimer) clearInterval(tsunamiExpiryCheckTimer);
    // 每10分钟检查一次是否过期
    tsunamiExpiryCheckTimer = setInterval(checkTsunamiExpiry, 10 * 60 * 1000);
    console.log("✅ 海啸预警过期检查定时器已启动");
}

// 检查台风信息数据是否过期的函数
function checkTyphoonExpiry() {
    // 台风数据不会过期，但如果超过24小时没有更新，可能已经消散
    if (currentTyphoonData && currentTyphoonData.Data && currentTyphoonData.Data.length > 0) {
        const updateTime = currentTyphoonData.Data[0]?.updateTime;
        if (updateTime) {
            const updateDate = new Date(updateTime);
            if (!isNaN(updateDate.getTime()) && Date.now() - updateDate.getTime() > ONE_DAY) {
                console.log("⚠️  台风信息数据超过24小时未更新，可能已消散，清理显示");
                renderHistoryData(5, false, "暂无台风信息数据", "", PAGE_COLOR_MAP[5]);
                currentTyphoonData = null;
                lastTyphoon = "";
            }
        }
    }
}

// 启动台风信息过期检查定时器
function startTyphoonExpiryCheck() {
    if (typhoonExpiryCheckTimer) clearInterval(typhoonExpiryCheckTimer);
    // 每10分钟检查一次是否过期
    typhoonExpiryCheckTimer = setInterval(checkTyphoonExpiry, 10 * 60 * 1000);
    console.log("✅ 台风信息过期检查定时器已启动");
}

function startMemoryCleanup() {
    if (memoryCleanupTimer) clearInterval(memoryCleanupTimer);
    // 每5分钟清理一次内存
    memoryCleanupTimer = setInterval(clearMemory, 5 * 60 * 1000);
}

/**
 * 检查当前网络状态
 * @returns {boolean} - 当前网络状态，true表示在线，false表示离线
 */
function checkNetworkStatus() {
    return navigator.onLine;
}

/**
 * 启动网络状态监听
 * 监听网络连接和断开事件，并在网络状态变化时采取相应措施
 */
// 网络连接事件处理函数
function handleOnlineEvent() {
    console.log('✅ 网络已连接');
    
    // 隐藏网络断开状态
    hideNetworkDisconnectedStatus();

    // 网络恢复时立即重置页面显示
    if (CONFIG.SHOW_NETWORK_STATUS) {
        resetPagesToDefault();
        resetIntensityPageToDefault();
    }
    
    // 重置烈度速报失败状态（网络恢复后重新尝试）
    const intensityMode = getIntensitySourceMode();
    if (intensityMode === "auto" && intensityAutoJian) {
        // auto 模式曾切换到 Jian，网络恢复后重新优先 NowQuake
        console.log('✅ 网络恢复，烈度速报重新优先 NowQuake');
        intensityAutoJian = false;
        intensitySourceStopped = false;
        intensityReconnectCount = 0;
        intensityHttpRetryCount = 0;
        intensityWsFailCount = 0;
        closeJianIrWss();
        initIntensityHttp();
        initIntensityWss();
    } else if (intensityMode === "jian") {
        intensitySourceStopped = false;
        if (!jianIrWebSocket || jianIrWebSocket.readyState === 3) {
            console.log('正在重连Jian烈度速报WebSocket...');
            initJianIrWss();
        }
    } else {
        intensitySourceStopped = false;
        intensityReconnectCount = 0;
        intensityHttpRetryCount = 0;
        intensityWsFailCount = 0;
        if (!intensityWebSocket || intensityWebSocket.readyState === 3) {
            console.log('正在重连NowQuake烈度速报WebSocket...');
            initIntensityWss();
        }
    }
}

// 网络断开事件处理函数
function handleOfflineEvent() {
    console.log('❌ 网络已断开');
    showNetworkDisconnectedStatus();
}

/**
 * 显示网络断开状态
 * 在各页面显示网络断开提示，并标记状态已显示
 */
function showNetworkDisconnectedStatus() {
    if (!CONFIG.SHOW_NETWORK_STATUS || networkStatusDisplayed) return;

    console.log('❌ 显示网络断开状态提示');
    networkStatusDisplayed = true;

    // 重置所有页面的颜色为默认值
    resetAllPageColorsToDefault();

    // 在各页面显示网络断开提示
    if (CONFIG.PAGE_ENABLED[0]) {
        renderHistoryData(0, false, "网络已断开，正在等待恢复...");
    }
    if (CONFIG.PAGE_ENABLED[1]) {
        renderHistoryData(1, false, "网络已断开，正在等待恢复...");
    }
    if (CONFIG.PAGE_ENABLED[2]) {
        renderHistoryData(2, false, "网络已断开，正在等待恢复...");
    }
    if (CONFIG.PAGE_ENABLED[3]) {
        renderHistoryData(3, false, "网络已断开，正在等待恢复...", "", PAGE_COLOR_MAP[3]);
    }
    if (CONFIG.PAGE_ENABLED[4]) {
        renderHistoryData(4, false, "网络已断开，正在等待恢复...", "", PAGE_COLOR_MAP[4]);
    }
    if (CONFIG.PAGE_ENABLED[5]) {
        renderHistoryData(5, false, "网络已断开，正在等待恢复...", "", PAGE_COLOR_MAP[5]);
    }
}

/**
 * 隐藏网络断开状态
 * 重置页面显示，清除网络断开状态标记
 */
function hideNetworkDisconnectedStatus() {
    if (!networkStatusDisplayed) return;
    
    console.log('✅ 隐藏网络断开状态提示');
    networkStatusDisplayed = false;
    
    // 重置页面显示
    resetPagesToDefault();
    resetIntensityPageToDefault();
}

/**
 * 检测WebSocket连接失败是否由于网络问题
 * @param {string} url - WebSocket URL
 * @param {number} reconnectCount - 当前重连次数
 */
function checkAndShowNetworkError(url, reconnectCount) {
    // 如果重连次数超过2次，可能是网络问题
    if (reconnectCount >= 2 && !networkStatusDisplayed && !checkNetworkStatus()) {
        console.log(`⚠️ WebSocket连接多次失败(${reconnectCount}次)，检测到网络可能已断开: ${url}`);
        showNetworkDisconnectedStatus();
    }
}

/**
 * 根据WebSocket关闭码判断错误类型
 * @param {number} code - WebSocket关闭码
 * @returns {string} - 错误类型
 */
function classifyErrorByCode(code) {
    switch (code) {
        case 1000:
            return ERROR_TYPES.NORMAL_CLOSE;
        case 1001:
            return ERROR_TYPES.SERVER_UNAVAILABLE;
        case 1002:
            return ERROR_TYPES.PROTOCOL_ERROR;
        case 1003:
            return ERROR_TYPES.PROTOCOL_ERROR;
        case 1006:
            return ERROR_TYPES.NETWORK; // 异常关闭，通常是网络问题
        case 1008:
            return ERROR_TYPES.CONNECTION_REFUSED;
        case 1011:
            return ERROR_TYPES.SERVER_ERROR;
        case 1012:
            return ERROR_TYPES.SERVER_RESTART;
        case 1013:
            return ERROR_TYPES.SERVER_UNAVAILABLE;
        case 1014:
            return ERROR_TYPES.SERVER_ERROR;
        case 1015:
            return ERROR_TYPES.NETWORK; // TLS握手失败，通常是网络问题
        case 4401:
            return ERROR_TYPES.CONNECTION_REFUSED; // WHEWS令牌无效
        case 4503:
            return ERROR_TYPES.SERVER_UNAVAILABLE; // WHEWS鉴权服务临时不可用，稍后自动重连
        case 4008:
            return ERROR_TYPES.SERVER_UNAVAILABLE; // WHEWS令牌连接数超限，关闭多余连接后自动重试
        default:
            // 未知的关闭码也归类为网络问题（保守策略）
            return ERROR_TYPES.NETWORK;
    }
}

/**
 * 获取错误类型的用户友好描述
 * @param {string} errorType - 错误类型
 * @param {string} dataSourceName - 数据源名称
 * @returns {string} - 用户友好的错误消息
 */
function getErrorMessage(errorType, dataSourceName) {
    switch (errorType) {
        case ERROR_TYPES.NETWORK:
            return `${dataSourceName}连接异常，可能网络已断开`;
        case ERROR_TYPES.SERVER_ERROR:
            return `${dataSourceName}服务器内部错误`;
        case ERROR_TYPES.SERVER_RESTART:
            return `${dataSourceName}服务正在重启`;
        case ERROR_TYPES.SERVER_UNAVAILABLE:
            return `${dataSourceName}服务暂时不可用`;
        case ERROR_TYPES.PROTOCOL_ERROR:
            return `${dataSourceName}协议错误`;
        case ERROR_TYPES.CONNECTION_REFUSED:
            return `${dataSourceName}连接被拒绝`;
        case ERROR_TYPES.NORMAL_CLOSE:
            return `${dataSourceName}连接已正常关闭`;
        default:
            return `${dataSourceName}连接失败`;
    }
}

/**
 * 更新数据源状态并显示相应的错误信息
 * @param {string} source - 数据源标识 ('intensity', 'wolfx', 'whews')
 * @param {number} closeCode - WebSocket关闭码
 * @param {number} reconnectCount - 当前重连次数
 */
function updateDataSourceStatus(source, closeCode, reconnectCount) {
    const errorType = classifyErrorByCode(closeCode);
    
    // 获取数据源显示名称
    let dataSourceName = '';
    switch (source) {
        case 'intensity':
            dataSourceName = isJianIntensitySource() ? 'Jian烈度速报' : 'NowQuake烈度速报';
            break;
        case 'wolfx':
            dataSourceName = 'Wolfx数据源';
            break;
        case 'whews':
            dataSourceName = 'WHEWS数据源';
            break;
        case 'jian':
            dataSourceName = 'Jian数据源';
            break;
        default:
            dataSourceName = '数据源';
    }
    
    const errorMessage = getErrorMessage(errorType, dataSourceName);
    
    // 更新状态
    dataSourceStatus[source] = {
        connected: false,
        errorType: errorType,
        errorMessage: errorMessage
    };
    
    console.log(`📊 数据源状态更新 [${source}]: ${errorMessage}`);
    
    // 根据错误类型和重连次数决定是否显示错误信息
    if (reconnectCount >= 1) {
        showDataSourceError(source, errorType, errorMessage);
    }
    
    // 检查是否所有数据源都因网络问题断开
    checkAllDataSourcesNetworkIssue();
}

/**
 * 标记数据源为已连接状态
 * @param {string} source - 数据源标识
 */
function markDataSourceConnected(source) {
    const status = dataSourceStatus[source];
    if (!status) return;

    // 已处于正常连接状态时不重复处理，避免每条业务数据都打印“数据源已连接”
    if (status.connected && status.errorType === null) return;

    // 记录连接前是否处于错误状态，用于清除该数据源的错误提示
    const hadError = status.errorType !== null;
    
    dataSourceStatus[source] = {
        connected: true,
        errorType: null,
        errorMessage: null
    };
    
    console.log(`✅ 数据源已连接 [${source}]`);
    
    // 如果之前显示了该数据源的错误信息，重连成功后清除对应页面的提示
    if (hadError) {
        hideDataSourceError(source);
    }
    
    // 如果所有数据源都已连接或恢复，隐藏全局网络断开提示
    checkAndHideGlobalNetworkStatus();
}

/**
 * 显示特定数据源的错误信息
 * @param {string} source - 数据源标识
 * @param {string} errorType - 错误类型
 * @param {string} message - 错误消息
 */
function showDataSourceError(source, errorType, message) {
    if (!CONFIG.SHOW_NETWORK_STATUS) return;
    
    console.log(`⚠️ 显示数据源错误 [${source}]: ${message}`);
    
    // 重置所有页面的颜色为默认值（确保断开连接后颜色恢复正常）
    resetAllPageColorsToDefault();
    
    // 根据数据源在对应页面显示错误
    switch (source) {
        case 'intensity':
            // 烈度速报数据源影响：烈度速报页面(2)
            if (CONFIG.PAGE_ENABLED[2] && errorType !== ERROR_TYPES.NORMAL_CLOSE) {
                renderHistoryData(2, false, message);
            }
            break;
            
        case 'wolfx':
            // Wolfx数据源影响：地震预警(0)、台网测定(1)
            if (CONFIG.PAGE_ENABLED[0] && errorType !== ERROR_TYPES.NORMAL_CLOSE) {
                renderHistoryData(0, false, message);
            }
            if (CONFIG.PAGE_ENABLED[1] && errorType !== ERROR_TYPES.NORMAL_CLOSE) {
                renderHistoryData(1, false, message);
            }
            break;
            
        case 'whews':
            // WHEWS聚合端点影响：地震预警(0)、台网测定(1)、海啸预警(3)、气象预警(4)
            if (errorType !== ERROR_TYPES.NORMAL_CLOSE) {
                if (CONFIG.PAGE_ENABLED[0]) renderHistoryData(0, false, message);
                if (CONFIG.PAGE_ENABLED[1]) renderHistoryData(1, false, message);
                if (CONFIG.PAGE_ENABLED[3]) renderHistoryData(3, false, message, "", PAGE_COLOR_MAP[3]);
                if (CONFIG.PAGE_ENABLED[4]) renderHistoryData(4, false, message, "", PAGE_COLOR_MAP[4]);
            }
            break;

        case 'jian':
            // Jian /all 聚合端点影响：地震预警(0)、台网测定(1)、海啸预警(3)、气象预警(4)
            if (errorType !== ERROR_TYPES.NORMAL_CLOSE) {
                if (CONFIG.PAGE_ENABLED[0]) renderHistoryData(0, false, message);
                if (CONFIG.PAGE_ENABLED[1]) renderHistoryData(1, false, message);
                if (CONFIG.PAGE_ENABLED[3]) renderHistoryData(3, false, message, "", PAGE_COLOR_MAP[3]);
                if (CONFIG.PAGE_ENABLED[4]) renderHistoryData(4, false, message, "", PAGE_COLOR_MAP[4]);
            }
            break;
    }
}

/**
 * 隐藏特定数据源的错误信息
 * @param {string} source - 数据源标识
 */
function hideDataSourceError(source) {
    if (!CONFIG.SHOW_NETWORK_STATUS) return;
    
    console.log(`✅ 清除数据源错误显示 [${source}]`);
    
    // 服务端重连后会重新推送当前最新快照，但快照会被各页面的去重状态判为"旧数据"丢弃，
    // 导致页面一直停留在"暂无数据"。因此重连成功后同步复位该数据源对应的去重状态。
    // 重置该数据源影响页面的显示（与showDataSourceError的页面映射保持一致）
    switch (source) {
        case 'intensity':
            lastIntensity = "";
            jianIrSeenMd5 = {};
            if (CONFIG.PAGE_ENABLED[2]) {
                renderHistoryData(2, false, "暂无烈度速报数据");
            }
            break;
            
        case 'wolfx':
            alertStore = { lastShockTime: "", lastSource: "", lastTime: 0, lastProvince: "", lastUpdates: 0 };
            measureDataCache = {};
            lastMeasure = "";
            if (CONFIG.PAGE_ENABLED[0]) {
                renderHistoryData(0, false, "暂无地震预警数据");
            }
            if (CONFIG.PAGE_ENABLED[1]) {
                renderHistoryData(1, false, "暂无台网测定数据");
            }
            break;
            
        case 'whews':
            alertStore = { lastShockTime: "", lastSource: "", lastTime: 0, lastProvince: "", lastUpdates: 0 };
            measureDataCache = {};
            lastMeasure = "";
            lastTsunami = "";
            lastWeather = "";
            if (CONFIG.PAGE_ENABLED[0]) {
                renderHistoryData(0, false, "暂无地震预警数据");
            }
            if (CONFIG.PAGE_ENABLED[1]) {
                renderHistoryData(1, false, "暂无台网测定数据");
            }
            if (CONFIG.PAGE_ENABLED[3]) {
                renderHistoryData(3, false, "暂无海啸预警数据", "", PAGE_COLOR_MAP[3]);
            }
            if (CONFIG.PAGE_ENABLED[4]) {
                dom.weatherTag.style.backgroundColor = PAGE_COLOR_MAP[4];
                renderHistoryData(4, false, "暂无气象预警数据", "", PAGE_COLOR_MAP[4]);
            }
            break;

        case 'jian':
            alertStore = { lastShockTime: "", lastSource: "", lastTime: 0, lastProvince: "", lastUpdates: 0 };
            measureDataCache = {};
            lastMeasure = "";
            lastTsunami = "";
            lastWeather = "";
            jianAllSeenMd5 = {};
            if (CONFIG.PAGE_ENABLED[0]) {
                renderHistoryData(0, false, "暂无地震预警数据");
            }
            if (CONFIG.PAGE_ENABLED[1]) {
                renderHistoryData(1, false, "暂无台网测定数据");
            }
            if (CONFIG.PAGE_ENABLED[3]) {
                renderHistoryData(3, false, "暂无海啸预警数据", "", PAGE_COLOR_MAP[3]);
            }
            if (CONFIG.PAGE_ENABLED[4]) {
                dom.weatherTag.style.backgroundColor = PAGE_COLOR_MAP[4];
                renderHistoryData(4, false, "暂无气象预警数据", "", PAGE_COLOR_MAP[4]);
            }
            break;
    }
}

/**
 * 检查所有数据源是否都因网络问题断开
 * 如果是，则显示全局网络断开提示
 */
function checkAllDataSourcesNetworkIssue() {
    const sources = Object.keys(dataSourceStatus);
    const allNetworkIssue = sources.every(source => {
        const status = dataSourceStatus[source];
        // 如果数据源未连接且错误类型是网络问题，则计入
        return status.connected === true || status.errorType === ERROR_TYPES.NETWORK || status.errorType === null;
    });
    
    // 如果有至少一个数据源因非网络原因断开，不显示全局网络断开
    const hasNonNetworkError = sources.some(source => {
        const status = dataSourceStatus[source];
        return status.connected === false && 
               status.errorType !== null && 
               status.errorType !== ERROR_TYPES.NETWORK &&
               status.errorType !== ERROR_TYPES.NORMAL_CLOSE;
    });
    
    // 只有当所有活跃的数据源都因网络问题断开时，才显示全局网络断开提示
    if (allNetworkIssue && !hasNonNetworkError && !networkStatusDisplayed) {
        const disconnectedSources = sources.filter(s => 
            dataSourceStatus[s].connected === false && 
            dataSourceStatus[s].errorType === ERROR_TYPES.NETWORK
        );
        
        if (disconnectedSources.length > 0) {
            console.log(`⚠️ 多个数据源因网络问题断开: ${disconnectedSources.join(', ')}`);
            // 不立即显示全局网络断开，让各个数据源显示自己的错误信息
        }
    }
}

/**
 * 获取当前实际启用的数据源列表
 * 主数据源三选一（wolfx/whews/jian），烈度速报（intensity）始终启用
 * @returns {string[]} - 启用中的数据源标识数组
 */
function getActiveDataSources() {
    let mainSource = "wolfx";
    if (CONFIG.DATA_SOURCE === "whews") mainSource = "whews";
    if (CONFIG.DATA_SOURCE === "jian") mainSource = "jian";
    return [
        mainSource,
        "intensity"
    ];
}

/**
 * 检查并隐藏全局网络状态（如果所有启用的数据源都已恢复）
 */
function checkAndHideGlobalNetworkStatus() {
    // 只检查实际启用的数据源，未启用的数据源永远不会连接成功
    const allConnected = getActiveDataSources().every(source => {
        const status = dataSourceStatus[source];
        return !status || status.connected === true;
    });
    
    if (allConnected && networkStatusDisplayed) {
        hideNetworkDisconnectedStatus();
    }
}

function startNetworkMonitor() {
    // 监听网络连接事件
    window.addEventListener('online', handleOnlineEvent);
    
    // 监听网络断开事件
    window.addEventListener('offline', handleOfflineEvent);
    
    console.log('✅ 网络状态监听器已启动');
}

// ==================== 启动状态提示 ====================

/**
 * 启动时立即显示运行状态页，并在约 4 秒内完成更新/密钥/初始化判定
 * 状态展示完后恢复普通页面，且本次会话不再显示该页
 */
function startStartupStatus() {
    // 配置中显式设为 false 时跳过启动状态页
    if (CONFIG.PAGE_ENABLED[STATUS_PAGE] === false) return;

    CONFIG.PAGE_ENABLED[STATUS_PAGE] = true;

    clearAllTimer();
    isForcedShow = true;
    isScrolling = false;
    curScrollingLines = [];

    // 无过渡直接切到状态页，避免启动时先闪一下第一页
    dom.wrap.style.transition = "none";
    dom.wrap.style.transform = `translate3d(0, ${-100 * STATUS_PAGE}%, 0)`;
    dom.wrap.style.webkitTransform = `translate3d(0, ${-100 * STATUS_PAGE}%, 0)`;
    dom.wrap.offsetWidth;
    dom.wrap.style.transition = "";

    currentPage = STATUS_PAGE;
    renderContent(STATUS_PAGE, false, "正在检查更新与运行状态...", "", "#fff");

    const updatePromise = checkForUpdates();
    const delay = Math.max(0, Number(CONFIG.STATUS_CHECK_DELAY) || 0);
    Promise.all([updatePromise, new Promise(resolve => setTimeout(resolve, delay))])
        .then(finishStartupStatus)
        .catch(err => {
            console.warn('⚠️ 启动状态检查失败', err);
            finishStartupStatus();
        });
}

/**
 * 状态判定完成：显示检查结果，之后按普通页面规则翻页
 * 内容过长时等滚动完整播放完再翻页
 */
function finishStartupStatus() {
    if (statusPageShown) return;
    statusPageShown = true;

    // 期间已有真实预警接管页面，直接禁用状态页
    if (currentPage !== STATUS_PAGE) {
        CONFIG.PAGE_ENABLED[STATUS_PAGE] = false;
        return;
    }

    const line = buildStatusLine();

    // 交给普通页面逻辑处理：短内容等待 NO_OVERFLOW_DELAY，长内容滚动完再翻页
    isForcedShow = false;
    renderContent(STATUS_PAGE, false, line, "", "#fff");

    // 本次会话不再显示状态页；当前页会在滚动结束或停留时间到达后正常翻走
    CONFIG.PAGE_ENABLED[STATUS_PAGE] = false;
    console.log(`ℹ️ 运行状态：${line}`);
}

/**
 * 通过 GitHub Releases API 检查最新正式版
 * 任意失败都不会影响正常预警显示
 */
async function checkForUpdates() {
    if (!CONFIG.UPDATE_CHECK) {
        updateCheckState = { status: "disabled", latest: "", url: "", error: null };
        return updateCheckState;
    }

    const api = CONFIG.UPDATE_API || "https://api.github.com/repos/WinHCD/OBS-EEW-Subtitles/releases?per_page=20";
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), 6000);

    try {
        const res = await fetch(api, {
            headers: { "Accept": "application/vnd.github+json" },
            cache: "no-store",
            signal: controller.signal
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = await res.json();
        const releases = Array.isArray(data) ? data : [data];
        let best = null;
        releases.forEach(rel => {
            if (!rel || rel.draft) return;
            const tag = String(rel.tag_name || rel.name || "").replace(/^v/i, "").trim();
            if (!tag) return;
            if (!best || compareVersions(tag, best.latest) > 0) {
                best = { latest: tag, url: rel.html_url || "" };
            }
        });
        if (!best) throw new Error("未找到可用发行版");

        const hasUpdate = compareVersions(best.latest, CONFIG.APP_VERSION) > 0;
        updateCheckState = {
            status: hasUpdate ? "update" : "latest",
            latest: best.latest,
            url: best.url,
            error: null
        };
        console.log(hasUpdate
            ? `✅ 发现新版本 v${best.latest}（当前 v${CONFIG.APP_VERSION}）`
            : `✅ 已是最新版本 v${CONFIG.APP_VERSION}`);
    } catch (err) {
        const message = err && err.name === "AbortError" ? "请求超时" : ((err && err.message) || "检查失败");
        updateCheckState = { status: "error", latest: "", url: "", error: message };
        console.warn(`⚠️ 更新检查失败：${message}`);
    } finally {
        clearTimeout(timeoutTimer);
    }
    return updateCheckState;
}

/**
 * 比较版本号，支持 1.4.3 / 1.4.3.a1 / v1.4.3 形式
 * @returns {number} a>b 返回 1，a<b 返回 -1，相等返回 0
 */
function compareVersions(a, b) {
    const split = v => String(v || "").replace(/^v/i, "").trim().split(".").filter(Boolean);
    const pa = split(a), pb = split(b);
    const len = Math.max(pa.length, pb.length);

    for (let i = 0; i < len; i++) {
        const rawA = pa[i], rawB = pb[i];
        const sa = rawA === undefined ? "0" : rawA;
        const sb = rawB === undefined ? "0" : rawB;
        const ma = sa.match(/^(\d+)(.*)$/);
        const mb = sb.match(/^(\d+)(.*)$/);
        if (!ma || !mb) {
            // 非纯数字段（如 a1、beta）：缺少该段视为正式版，正式版更新
            if (rawA === undefined && rawB !== undefined) return 1;
            if (rawB === undefined && rawA !== undefined) return -1;
            if (sa === sb) continue;
            return sa > sb ? 1 : -1;
        }

        const na = Number(ma[1]), nb = Number(mb[1]);
        if (na !== nb) return na > nb ? 1 : -1;

        const ra = ma[2] || "", rb = mb[2] || "";
        if (ra !== rb) {
            if (!ra) return 1;  // 正式版优先于预发布版
            if (!rb) return -1;
            return ra > rb ? 1 : -1;
        }
    }
    return 0;
}

/**
 * 简单字符串哈希，用于识别 Jian 长期 Token 是否变更（不保存 Token 本身）
 */
function hashToken(token) {
    let hash = 5381;
    for (let i = 0; i < token.length; i++) {
        hash = ((hash << 5) + hash) ^ token.charCodeAt(i);
    }
    return (hash >>> 0).toString(36);
}

/**
 * 获取 Jian 长期 Token 的首次使用时间
 * 官方未提供查询接口，只能按首次使用时间估算到期
 */
function getJianTokenFirstSeen(token) {
    const storeKey = "eew_jian_token_first_seen";
    const now = Date.now();
    try {
        const fingerprint = hashToken(token);
        const raw = localStorage.getItem(storeKey);
        if (raw) {
            const saved = JSON.parse(raw);
            if (saved && saved.fp === fingerprint && Number(saved.firstSeen) > 0) {
                return Number(saved.firstSeen);
            }
        }
        localStorage.setItem(storeKey, JSON.stringify({ fp: fingerprint, firstSeen: now }));
        return now;
    } catch (e) {
        // OBS/浏览器禁用本地存储时无法估算到期时间
        return 0;
    }
}

/**
 * 解析接口返回的到期时间（支持秒级/毫秒级时间戳和日期字符串）
 */
function parseExpireTime(value) {
    if (value === undefined || value === null || value === "") return 0;
    const text = String(value).trim();
    if (/^\d+$/.test(text)) {
        const num = Number(text);
        if (!isFinite(num) || num <= 0) return 0;
        return num > 1e12 ? num : num * 1000;
    }
    const time = new Date(text).getTime();
    return isNaN(time) ? 0 : time;
}

/**
 * 估算 Jian 长期 Token 到期时间
 * 优先使用换票接口返回的 refresh_expires_at（Unix 秒）或剩余分钟字段，
 * 未获取到接口信息时按首次使用时间 + 官方 180 天有效期估算
 * @returns {{at:number, estimated:boolean}} 到期时刻与是否为估算值
 */
function getJianTokenExpireEstimate() {
    const token = (CONFIG.JIAN_REFRESH_TOKEN || "").trim();
    if (!token) return { at: 0, estimated: false };

    const info = jianAuthInfo || {};
    const direct = parseExpireTime(info.refresh_expires_at);
    if (direct) return { at: direct, estimated: false };

    const expiresMin = Number(info.refresh_expires_after_min || info.expires_after_min);
    if (expiresMin > 0) return { at: Date.now() + expiresMin * 60 * 1000, estimated: false };

    const firstSeen = getJianTokenFirstSeen(token);
    if (!firstSeen) return { at: 0, estimated: false };
    const validDays = Number(CONFIG.JIAN_TOKEN_VALID_DAYS) || 180;
    return { at: firstSeen + validDays * ONE_DAY, estimated: true };
}

/**
 * 获取 Jian 密钥状态（只描述状态，不展示 Token 内容）
 */
function getJianKeyState(required) {
    const token = (CONFIG.JIAN_REFRESH_TOKEN || "").trim();
    if (!token) return { text: "未配置", level: required ? "error" : "neutral" };
    if (jianAuthFailed) return { text: "无效或账号受限", level: "error" };

    const expireAt = getJianTokenExpireEstimate();
    if (expireAt.at) {
        const days = Math.ceil((expireAt.at - Date.now()) / ONE_DAY);
        if (days < 0) return { text: "已过期", level: "error", expireAt: expireAt.at };
        const warnDays = Number(CONFIG.KEY_EXPIRE_WARN_DAYS) || 7;
        if (days <= warnDays) return { text: `即将到期（约剩 ${days} 天）`, level: "warn", expireAt: expireAt.at };
        const prefix = expireAt.estimated ? "预计 " : "";
        return { text: `正常（${prefix}${formatJianTime(expireAt.at).slice(0, 10)} 到期）`, level: "ok", expireAt: expireAt.at };
    }
    return { text: "正常", level: "ok" };
}

/**
 * 获取 WHEWS 密钥状态（WAuth 未提供到期时间，仅显示配置与鉴权结果）
 */
function getWhewsKeyState(required) {
    const token = (CONFIG.WHEWS_TOKEN || "").trim();
    if (!token) return { text: "未配置", level: required ? "error" : "neutral" };
    if (whewsAuthFailed) return { text: "鉴权失败或已被封禁", level: "error" };
    return { text: "正常", level: "ok" };
}

/**
 * 收集初始化异常
 * 只统计明确的错误状态，避免把正常的连接中误判为异常
 */
function collectInitIssues() {
    const issues = [];
    if (!navigator.onLine) issues.push("网络未连接");

    const mainSource = CONFIG.DATA_SOURCE || "wolfx";
    const mainStatus = dataSourceStatus[mainSource];
    if (mainStatus && !mainStatus.connected &&
        mainStatus.errorType && mainStatus.errorType !== ERROR_TYPES.NORMAL_CLOSE) {
        issues.push(mainStatus.errorMessage || `${mainSource} 连接异常`);
    }

    const intStatus = dataSourceStatus.intensity;
    if (intStatus && !intStatus.connected &&
        intStatus.errorType && intStatus.errorType !== ERROR_TYPES.NORMAL_CLOSE) {
        issues.push(intStatus.errorMessage || "烈度速报连接异常");
    }

    return [...new Set(issues.filter(Boolean))];
}

/**
 * 收集需要提醒的密钥问题
 * 未配置/鉴权失败已由初始化异常覆盖，这里只补充到期预警
 */
function getKeyWarnings() {
    const warnings = [];
    const mainSource = CONFIG.DATA_SOURCE || "wolfx";
    const jianRequired = mainSource === "jian" || getIntensitySourceMode() === "jian";
    const jian = getJianKeyState(jianRequired);

    if (jianRequired && (jian.level === "warn" || jian.text === "已过期")) {
        warnings.push(`Jian 长期 Token ${jian.text}`);
    }

    return [...new Set(warnings)];
}

/**
 * 构建单行状态文本
 */
function buildStatusLine() {
    const current = CONFIG.APP_VERSION || "未知";
    let updateText;
    switch (updateCheckState.status) {
        case "update":
            updateText = `发现新版本 v${updateCheckState.latest}（当前 v${current}）`;
            break;
        case "latest":
            updateText = `已是最新 v${current}`;
            break;
        case "disabled":
            updateText = `更新检查已关闭（当前 v${current}）`;
            break;
        case "error":
            updateText = `更新检查失败（${updateCheckState.error}），当前 v${current}`;
            break;
        default:
            updateText = `正在检查新版本（当前 v${current}）`;
    }

    const mainSource = CONFIG.DATA_SOURCE || "wolfx";
    const jianRequired = mainSource === "jian" || getIntensitySourceMode() === "jian";
    const jian = getJianKeyState(jianRequired);
    const whews = getWhewsKeyState(mainSource === "whews");
    const mainNames = { wolfx: "Wolfx", whews: "WHEWS", jian: "Jian" };
    const intensitySource = isJianIntensitySource() ? "Jian" : "NowQuake";
    const mainStatus = dataSourceStatus[mainSource];
    const intStatus = dataSourceStatus.intensity;

    const issues = [...new Set([...collectInitIssues(), ...getKeyWarnings()])];
    const parts = [
        updateText,
        `密钥 Jian ${jian.text}`,
        `WHEWS ${whews.text}`,
        `主数据源 ${mainNames[mainSource] || mainSource} ${mainStatus && mainStatus.connected ? "已连接" : "未连接"}`,
        `烈度速报 ${intensitySource} ${intStatus && intStatus.connected ? "已连接" : "未连接"}`,
        navigator.onLine ? "网络正常" : "网络离线"
    ];

    if (issues.length) return `【异常】${issues.join("；")}｜${parts.join("｜")}`;
    return `【状态】${parts.join("｜")}`;
}

window.onbeforeunload=()=>{
    clearAllTimer();
    if(memoryCleanupTimer)clearInterval(memoryCleanupTimer);
    if(intensityExpiryCheckTimer)clearInterval(intensityExpiryCheckTimer);
    if(tsunamiExpiryCheckTimer)clearInterval(tsunamiExpiryCheckTimer);
    if(typhoonExpiryCheckTimer)clearInterval(typhoonExpiryCheckTimer);
    stopTyphoonUpdateTimer(); // 清理台风数据定时更新
    measureDataCache={};
    alertStore = { lastShockTime: "", lastSource: "", lastTime: 0 };
    clearInterval(intensityPingTimer);
    closeIntWss();
    intensityHttpRetryCount=0;
    intensityReconnectCount=0;
    intensitySourceStopped=false;

    // 清理Wolfx数据源
    closeWolfxWss();
    wolfxReconnectCount=0;
    wolfxSeenTypes={};
    isWolfxInited=false;

    // 清理WHEWS数据源
    closeAllWhewsWss();

    // 清理Jian数据源
    closeJianAllWss();
    closeJianIrWss();
    jianAllReconnectCount=0;
    jianIrReconnectCount=0;
    jianAccessToken="";
    jianAccessExpireAt=0;
    jianAllSeenMd5={};
    jianIrSeenMd5={};

    // 清理网络状态监听器
    window.removeEventListener('online', handleOnlineEvent);
    window.removeEventListener('offline', handleOfflineEvent);

    // 清理所有动画
    Object.values(animationIds).forEach(id=>{
        if(id)cancelAnimationFrame(id);
    });
    animationIds={};

    // 清理DOM缓存
    domCache={};

    // 清理DOM引用
    Object.keys(dom).forEach(key=>{
        if(typeof dom[key]==='object' && dom[key]!==null){
            if(Array.isArray(dom[key])){
                dom[key]=[];
            }else{
                dom[key]=null;
            }
        }
    });
};
