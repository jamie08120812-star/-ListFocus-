/**
 * 前端主互動與 API 串接邏輯 (Vue 3)
 * 嚴格遵守前後端分離 JSON 規格：
 * 1. GET  /api/tasks
 * 2. POST /api/ai/decompose-goal
 * 3. POST /api/ai/socratic-help
 * 4. GET  /api/analytics/dashboard
 */

const { createApp, ref, reactive, computed, onMounted, nextTick } = Vue;

const API_BASE_URL = 'http://127.0.0.1:5000';

// 若外部未載入 PomodoroTimer，提供輕量保底計時器避免 Vue 啟動中斷
const FallbackTimer = class {
  constructor(minutes = 25, onTick = () => {}, onComplete = () => {}) {
    this.defaultSeconds = minutes * 60;
    this.remainingSeconds = this.defaultSeconds;
    this.elapsedFocusMinutes = 0;
    this.isRunning = false;
    this.onTick = onTick;
    this.onComplete = onComplete;
    this._interval = null;
  }
  _emit() {
    this.onTick({
      isRunning: this.isRunning,
      remainingSeconds: this.remainingSeconds,
      mode: 'work',
      elapsedFocusMinutes: this.elapsedFocusMinutes
    });
  }
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this._emit();
    this._interval = setInterval(() => {
      if (this.remainingSeconds > 0) {
        this.remainingSeconds -= 1;
        this.elapsedFocusMinutes = Math.floor((this.defaultSeconds - this.remainingSeconds) / 60);
        this._emit();
      } else {
        this.pause();
        this.onComplete();
      }
    }, 1000);
  }
  pause() {
    this.isRunning = false;
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
    this._emit();
  }
  reset() {
    this.pause();
    this.remainingSeconds = this.defaultSeconds;
    this.elapsedFocusMinutes = 0;
    this._emit();
  }
};

createApp({
  setup() {
    const currentTab = ref('tasks');
    const isSidebarCollapsed = ref(false);
    const sidebarWidth = ref(240);
    const isBackendOnline = ref(false);

    const navTabs = [
      { id: 'tasks', name: '任務清單與拆解', icon: '📋' },
      { id: 'calendar', name: '任務行事曆', icon: '📅' },
      { id: 'pomodoro', name: '番茄鐘專注室', icon: '🍅' },
      { id: 'ai_chat', name: 'AI 蘇格拉底引導', icon: '🤖' },
      { id: 'sdg', name: 'SDG 學習儀表板', icon: '📊' }
    ];

    const currentTabTitle = computed(() => {
      const found = navTabs.find(t => t.id === currentTab.value);
      return found ? found.name : '';
    });

    const toggleSidebar = () => {
      isSidebarCollapsed.value = !isSidebarCollapsed.value;
    };

    const startResize = (e) => {
      if (isSidebarCollapsed.value) return;
      const startX = e.clientX;
      const startWidth = sidebarWidth.value;

      const onMouseMove = (moveEvent) => {
        const newWidth = startWidth + (moveEvent.clientX - startX);
        if (newWidth >= 180 && newWidth <= 360) {
          sidebarWidth.value = newWidth;
        }
      };

      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    const tasks = ref([]);
    const statusFilter = ref('all');
    const draggedIndex = ref(null);
    const selectedChatTaskId = ref('');

    const difficultyMap = { high: '高負荷', medium: '中負荷', low: '低負荷' };
    const statusLabelMap = {
      all: '全部',
      pending: '待處理',
      in_progress: '進行中',
      completed: '已完成',
      overdue: '已逾期'
    };

    const filteredTasks = computed(() => {
      if (statusFilter.value === 'all') return tasks.value;
      return tasks.value.filter(t => t.status === statusFilter.value);
    });

    const fetchTasks = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/tasks`);
        if (!res.ok) throw new Error('API 回應異常');
        const data = await res.json();
        tasks.value = Array.isArray(data) ? data : (data.tasks || []);
        isBackendOnline.value = true;
      } catch (err) {
        console.warn('無法連線至後端 GET /api/tasks，啟用規範模擬資料：', err);
        isBackendOnline.value = false;
        tasks.value = [
          {
            task_id: 'T-101',
            task_name: '設計前後端分離 JSON API 規格書',
            cognitive_difficulty: 'high',
            estimated_minutes: 60,
            actual_minutes: 45,
            due_date: '2026-12-12',
            status: 'completed',
            skill_tags: ['系統分析', 'RESTful API']
          },
          {
            task_id: 'T-102',
            task_name: '實作 Vue 前端串接與 Chart.js 雷達圖',
            cognitive_difficulty: 'high',
            estimated_minutes: 90,
            actual_minutes: 30,
            due_date: '2026-12-15',
            status: 'in_progress',
            skill_tags: ['Vue.js', '資料視覺化']
          },
          {
            task_id: 'T-103',
            task_name: '撰寫期末專題簡報與 SDG 4/8 效益分析',
            cognitive_difficulty: 'medium',
            estimated_minutes: 50,
            actual_minutes: 0,
            due_date: '2026-12-18',
            status: 'pending',
            skill_tags: ['SDG永續', '簡報表達']
          },
          {
            task_id: 'T-104',
            task_name: '修復資料庫關聯外鍵約束錯誤',
            cognitive_difficulty: 'low',
            estimated_minutes: 30,
            actual_minutes: 0,
            due_date: '2026-12-09',
            status: 'overdue',
            skill_tags: ['SQLite', '除錯']
          }
        ];
      }
      if (tasks.value.length > 0 && !selectedChatTaskId.value) {
        selectedChatTaskId.value = tasks.value[0].task_id;
      }
    };

    const onDragStart = (index) => {
      draggedIndex.value = index;
    };
    const onDrop = (targetIndex) => {
      if (draggedIndex.value === null || draggedIndex.value === targetIndex) return;
      const movedItem = tasks.value.splice(draggedIndex.value, 1)[0];
      tasks.value.splice(targetIndex, 0, movedItem);
      draggedIndex.value = null;
    };

    const goalInput = ref('');
    const isDecomposing = ref(false);
    const decomposedSubtasks = ref([]);

    const decomposeGoal = async () => {
      const goalText = goalInput.value.trim();
      if (!goalText) return;
      isDecomposing.value = true;

      try {
        const res = await fetch(`${API_BASE_URL}/api/ai/decompose-goal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_goal: goalText })
        });
        if (!res.ok) throw new Error('AI 拆解 API 異常');
        const data = await res.json();
        decomposedSubtasks.value = data.subtasks || [];
      } catch (err) {
        console.warn('使用模擬 AI 拆解結果：', err);
        decomposedSubtasks.value = [
          {
            task_name: `[拆解1] 釐清「${goalText}」的核心資料欄位與流程`,
            cognitive_difficulty: 'medium',
            estimated_minutes: 25,
            skill_tags: ['需求拆解']
          },
          {
            task_name: `[拆解2] 完成核心程式碼實作與單元測試`,
            cognitive_difficulty: 'high',
            estimated_minutes: 50,
            skill_tags: ['程式實作']
          }
        ];
      } finally {
        isDecomposing.value = false;
      }
    };

    const adoptSubtask = (sub, index) => {
      tasks.value.unshift({
        task_id: 'T-' + Math.floor(100 + Math.random() * 900),
        task_name: sub.task_name,
        cognitive_difficulty: sub.cognitive_difficulty || 'medium',
        estimated_minutes: sub.estimated_minutes || 30,
        actual_minutes: 0,
        due_date: '2026-12-20',
        status: 'pending',
        skill_tags: sub.skill_tags || ['AI拆解']
      });
      decomposedSubtasks.value.splice(index, 1);
    };

    const currentYearMonth = '2026 年 12 月';
    const calendarDays = computed(() => {
      const days = [];
      for (let d = 1; d <= 31; d++) {
        const dayStr = String(d).padStart(2, '0');
        const dateStr = `2026-12-${dayStr}`;
        const dayTasks = tasks.value.filter(t => t.due_date && t.due_date.startsWith(dateStr));
        days.push({
          dayNum: d,
          dateStr,
          isCurrentMonth: true,
          isToday: d === 10,
          tasks: dayTasks
        });
      }
      return days;
    });

    const activePomodoroTask = ref(null);
    const timerState = reactive({
      isRunning: false,
      remainingSeconds: 25 * 60,
      mode: 'work',
      elapsedFocusMinutes: 0
    });

    const TimerClass = typeof PomodoroTimer !== 'undefined' ? PomodoroTimer : FallbackTimer;
    const pomodoro = new TimerClass(
      25,
      (state) => {
        Object.assign(timerState, state);
      },
      () => {
        alert('🎉 恭喜完成一個 25 分鐘番茄鐘專注循環！');
      }
    );

    const formattedTime = computed(() => {
      const mins = String(Math.floor(timerState.remainingSeconds / 60)).padStart(2, '0');
      const secs = String(timerState.remainingSeconds % 60).padStart(2, '0');
      return `${mins}:${secs}`;
    });

    const sessionFocusMinutes = computed(() => timerState.elapsedFocusMinutes);

    const startTimer = () => pomodoro.start();
    const pauseTimer = () => pomodoro.pause();
    const resetTimer = () => pomodoro.reset();

    const goToPomodoro = (task) => {
      activePomodoroTask.value = task;
      if (task.status === 'pending') task.status = 'in_progress';
      currentTab.value = 'pomodoro';
    };

    const completePomodoroSession = () => {
      pomodoro.pause();
      const addedMins = Math.max(1, timerState.elapsedFocusMinutes);
      if (activePomodoroTask.value) {
        activePomodoroTask.value.actual_minutes += addedMins;
        alert(`已為任務「${activePomodoroTask.value.task_name}」累加 ${addedMins} 分鐘專注時數！`);
      } else {
        alert(`已記錄 ${addedMins} 分鐘專注時數！`);
      }
      pomodoro.reset();
    };

    const userQuestion = ref('');
    const isChatLoading = ref(false);
    const chatBox = ref(null);
    const chatHistory = ref([
      {
        role: 'ai',
        text: '你好！我是你的蘇格拉底學習導師。遇到卡關時先別慌，告訴我你目前做到哪一步、哪裡卡住了？我們一起把問題縮小！',
        microTask: null
      }
    ]);

    const goToSocratic = (task) => {
      selectedChatTaskId.value = task.task_id;
      currentTab.value = 'ai_chat';
    };

    const sendSocraticHelp = async () => {
      const questionText = userQuestion.value.trim();
      if (!questionText) return;
      chatHistory.value.push({ role: 'user', text: questionText });
      userQuestion.value = '';
      isChatLoading.value = true;

      const currentTask = tasks.value.find(t => String(t.task_id) === String(selectedChatTaskId.value));
      const taskName = currentTask ? currentTask.task_name : '目前任務';

      try {
        const res = await fetch(`${API_BASE_URL}/api/ai/socratic-help`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_id: selectedChatTaskId.value,
            task_name: taskName,
            user_question: questionText
          })
        });
        if (!res.ok) throw new Error('Socratic API 異常');
        const data = await res.json();
        chatHistory.value.push({
          role: 'ai',
          text: data.ai_reply,
          microTask: data.suggested_micro_task || null
        });
      } catch (err) {
        console.warn('使用模擬蘇格拉底引導回應：', err);
        chatHistory.value.push({
          role: 'ai',
          text: '聽起來這個問題牽涉到多個步驟。如果我們先不看整個功能，你覺得「輸入資料」與「預期輸出」之間，最先需要驗證的是哪一小段邏輯？',
          microTask: '花 10 分鐘寫出最小可執行的輸入輸出測試範例 (Minimum Viable Example)'
        });
      } finally {
        isChatLoading.value = false;
        await nextTick();
        if (chatBox.value) chatBox.value.scrollTop = chatBox.value.scrollHeight;
      }
    };

    const addMicroTaskToList = (microTaskName) => {
      tasks.value.unshift({
        task_id: 'T-' + Math.floor(100 + Math.random() * 900),
        task_name: microTaskName,
        cognitive_difficulty: 'low',
        estimated_minutes: 15,
        actual_minutes: 0,
        due_date: '2026-12-12',
        status: 'pending',
        skill_tags: ['微任務破冰']
      });
      alert('已將微任務加入任務清單！');
    };

    const dashboardData = reactive({
      weekly_focus_hours: 0,
      on_time_completion_rate: 0,
      skill_radar: {
        labels: [],
        scores: []
      }
    });

    let radarChartInstance = null;
    let statusChartInstance = null;

    const fetchDashboard = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/analytics/dashboard`);
        if (!res.ok) throw new Error('Dashboard API 異常');
        const data = await res.json();

        const sdg4 = data.sdg4_metrics || {};
        const sdg8 = data.sdg8_skill_radar || {};

        const focusHours = Array.isArray(sdg4.weekly_focus_hours)
          ? sdg4.weekly_focus_hours.reduce((acc, v) => acc + (Number(v) || 0), 0)
          : (data.weekly_focus_hours ?? 0);

        dashboardData.weekly_focus_hours = focusHours;
        dashboardData.on_time_completion_rate = sdg4.on_time_completion_rate ?? data.on_time_completion_rate ?? 0;
        dashboardData.skill_radar = {
          labels: sdg8.labels || (data.skill_radar && data.skill_radar.labels) || [],
          scores: sdg8.scores || (data.skill_radar && data.skill_radar.scores) || []
        };
      } catch (err) {
        console.warn('使用模擬 SDG 數據圖表資料：', err);
        dashboardData.weekly_focus_hours = 14.5;
        dashboardData.on_time_completion_rate = 85;
        dashboardData.skill_radar = {
          labels: ['系統分析', '前端開發', 'API 串接', '資料庫設計', '問題拆解', '時間管理'],
          scores: [82, 90, 88, 75, 85, 80]
        };
      }
      renderCharts();
    };

    const renderCharts = () => {
      const radarCtx = document.getElementById('skillRadarChart');
      const statusCtx = document.getElementById('taskStatusChart');
      if (!radarCtx || !statusCtx || typeof Chart === 'undefined') return;

      if (radarChartInstance) radarChartInstance.destroy();
      if (statusChartInstance) statusChartInstance.destroy();

      radarChartInstance = new Chart(radarCtx, {
        type: 'radar',
        data: {
          labels: dashboardData.skill_radar.labels,
          datasets: [{
            label: '目前職能熟練度 (SDG 8)',
            data: dashboardData.skill_radar.scores,
            backgroundColor: 'rgba(79, 70, 229, 0.2)',
            borderColor: '#4f46e5',
            pointBackgroundColor: '#4f46e5'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { r: { beginAtZero: true, max: 100 } }
        }
      });

      const statusCounts = ['pending', 'in_progress', 'completed', 'overdue'].map(
        st => tasks.value.filter(t => t.status === st).length
      );

      statusChartInstance = new Chart(statusCtx, {
        type: 'bar',
        data: {
          labels: ['待處理', '進行中', '已完成', '已逾期'],
          datasets: [{
            label: '任務數量',
            data: statusCounts,
            backgroundColor: ['#94a3b8', '#4f46e5', '#10b981', '#ef4444'],
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } }
        }
      });
    };

    // 切換分頁時若進入 SDG 頁面則重繪圖表，且在手機版自動收合側邊欄
    const switchTab = async (tabId) => {
      currentTab.value = tabId;

      // 當螢幕寬度 <= 768px（手機版）時，點選項目後自動收起選單
      if (window.innerWidth <= 768) {
        isSidebarCollapsed.value = true;
      }

      if (tabId === 'sdg') {
        await nextTick();
        renderCharts();
      }
    };

    const fetchAllData = async () => {
      await fetchTasks();
      await fetchDashboard();
    };

    onMounted(() => {
      fetchAllData();
    });

    return {
      currentTab,
      navTabs,
      currentTabTitle,
      isSidebarCollapsed,
      sidebarWidth,
      isBackendOnline,
      toggleSidebar,
      startResize,
      switchTab,
      fetchAllData,
      tasks,
      statusFilter,
      filteredTasks,
      difficultyMap,
      statusLabelMap,
      onDragStart,
      onDrop,
      goalInput,
      isDecomposing,
      decomposedSubtasks,
      decomposeGoal,
      adoptSubtask,
      currentYearMonth,
      calendarDays,
      activePomodoroTask,
      timerState,
      formattedTime,
      sessionFocusMinutes,
      startTimer,
      pauseTimer,
      resetTimer,
      goToPomodoro,
      completePomodoroSession,
      selectedChatTaskId,
      userQuestion,
      isChatLoading,
      chatHistory,
      chatBox,
      goToSocratic,
      sendSocraticHelp,
      addMicroTaskToList,
      dashboardData
    };
  }
}).mount('#app');