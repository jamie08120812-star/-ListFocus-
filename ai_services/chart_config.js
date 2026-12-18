/**
 * ai_services/chart_config.js
 * 使用 Chart.js 繪製 SDG 4 與 SDG 8 數據視覺化圖表
 * 對齊 API 規格：GET /api/analytics/dashboard 與 GET /api/tasks
 */

const ChartConfigHelper = (() => {
  // 儲存已建立的圖表實例，避免重複繪製時發生 Canvas 衝突
  const chartInstances = {};

  function destroyChartIfExists(canvasId) {
    if (chartInstances[canvasId]) {
      chartInstances[canvasId].destroy();
      delete chartInstances[canvasId];
    }
  }

  /**
   * 1. 繪製 SDG 8 職場技能樹雷達圖 (Radar Chart)
   * @param {string} canvasId - HTML <canvas> 的 id，例如 'skillRadarChart'
   * @param {object} skillRadar - { labels: string[], scores: number[] }
   */
  function renderSkillRadarChart(canvasId, skillRadar = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return null;

    destroyChartIfExists(canvasId);

    const labels = Array.isArray(skillRadar.labels) && skillRadar.labels.length > 0
      ? skillRadar.labels
      : ['前端切版', 'API 整合', 'Prompt 設計', '邏輯拆解', '數據分析'];

    const scores = Array.isArray(skillRadar.scores) && skillRadar.scores.length === labels.length
      ? skillRadar.scores
      : labels.map(() => 75);

    chartInstances[canvasId] = new Chart(canvas, {
      type: 'radar',
      data: {
        labels,
        datasets: [
          {
            label: '核心職能熟練度 (SDG 8)',
            data: scores,
            fill: true,
            backgroundColor: 'rgba(79, 70, 229, 0.20)',
            borderColor: '#4f46e5',
            pointBackgroundColor: '#4f46e5',
            pointBorderColor: '#ffffff',
            pointHoverBackgroundColor: '#ffffff',
            pointHoverBorderColor: '#4f46e5',
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            beginAtZero: true,
            min: 0,
            max: 100,
            ticks: {
              stepSize: 20
            }
          }
        },
        plugins: {
          legend: {
            position: 'top'
          }
        }
      }
    });

    return chartInstances[canvasId];
  }

  /**
   * 2. 繪製 SDG 4 每週專注時數圖表（支援折線圖 'line' 或柱狀圖 'bar'）
   * @param {string} canvasId - HTML <canvas> 的 id
   * @param {Array|number} weeklyFocusHours - 陣列 [{ week: 'W1', hours: 4.5 }, ...] 或單一數值
   * @param {string} chartType - 'line' 或 'bar'，預設 'bar'
   */
  function renderWeeklyFocusChart(canvasId, weeklyFocusHours, chartType = 'bar') {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return null;

    destroyChartIfExists(canvasId);

    let labels = ['W1', 'W2', 'W3', 'W4'];
    let values = [4.5, 6.0, 5.5, 8.0];

    if (Array.isArray(weeklyFocusHours) && weeklyFocusHours.length > 0) {
      labels = weeklyFocusHours.map((item, idx) => item.week || `W${idx + 1}`);
      values = weeklyFocusHours.map(item => Number(item.hours) || 0);
    } else if (typeof weeklyFocusHours === 'number') {
      labels = ['本週累計'];
      values = [Number(weeklyFocusHours) || 0];
    }

    const isLine = chartType === 'line';

    chartInstances[canvasId] = new Chart(canvas, {
      type: isLine ? 'line' : 'bar',
      data: {
        labels,
        datasets: [
          {
            label: '每週專注時數 (小時 / SDG 4)',
            data: values,
            backgroundColor: isLine ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.75)',
            borderColor: '#10b981',
            borderWidth: 2,
            borderRadius: isLine ? 0 : 6,
            tension: 0.3,
            fill: isLine
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: '小時'
            }
          }
        },
        plugins: {
          legend: {
            position: 'top'
          }
        }
      }
    });

    return chartInstances[canvasId];
  }

  /**
   * 3. 繪製任務狀態分佈圖（可搭配 taskStatusChart 畫布使用）
   * @param {string} canvasId - HTML <canvas> 的 id，例如 'taskStatusChart'
   * @param {Array} tasks - 任務陣列
   */
  function renderTaskStatusChart(canvasId, tasks = []) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return null;

    destroyChartIfExists(canvasId);

    const statuses = ['pending', 'in_progress', 'completed', 'overdue'];
    const statusLabels = ['待處理', '進行中', '已完成', '已逾期'];
    const counts = statuses.map(st =>
      Array.isArray(tasks) ? tasks.filter(t => t.status === st).length : 0
    );

    chartInstances[canvasId] = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: statusLabels,
        datasets: [
          {
            label: '任務數量',
            data: counts,
            backgroundColor: ['#94a3b8', '#4f46e5', '#10b981', '#ef4444'],
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              stepSize: 1
            }
          }
        }
      }
    });

    return chartInstances[canvasId];
  }

  return {
    renderSkillRadarChart,
    renderWeeklyFocusChart,
    renderTaskStatusChart
  };
})();

if (typeof window !== 'undefined') {
  window.ChartConfigHelper = ChartConfigHelper;
}