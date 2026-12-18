/**
 * 獨立番茄鐘核心邏輯類別 (PomodoroTimer)
 * 負責倒數計時狀態管理、秒數格式化與專注分鐘數統計
 */
class PomodoroTimer {
  constructor(workMinutes = 25, onTickCallback = null, onCompleteCallback = null) {
    this.defaultSeconds = workMinutes * 60;
    this.remainingSeconds = this.defaultSeconds;
    this.isRunning = false;
    this.mode = 'work'; // 'work' 或 'break'
    this.intervalId = null;
    this.elapsedFocusSeconds = 0; // 累計本次專注秒數

    // 回呼函式，通知 Vue 畫面即時更新
    this.onTick = onTickCallback;
    this.onComplete = onCompleteCallback;
  }

  // 開始倒數
  start() {
    if (this.isRunning) return;
    this.isRunning = true;

    this.intervalId = setInterval(() => {
      if (this.remainingSeconds > 0) {
        this.remainingSeconds--;
        if (this.mode === 'work') {
          this.elapsedFocusSeconds++;
        }
        if (this.onTick) this.onTick(this.getState());
      } else {
        this.pause();
        if (this.onComplete) this.onComplete(this.getState());
      }
    }, 1000);

    if (this.onTick) this.onTick(this.getState());
  }

  // 暫停倒數
  pause() {
    this.isRunning = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.onTick) this.onTick(this.getState());
  }

  // 重設番茄鐘
  reset() {
    this.pause();
    this.remainingSeconds = this.defaultSeconds;
    if (this.onTick) this.onTick(this.getState());
  }

  // 取得目前狀態快照
  getState() {
    return {
      isRunning: this.isRunning,
      remainingSeconds: this.remainingSeconds,
      mode: this.mode,
      elapsedFocusMinutes: Math.floor(this.elapsedFocusSeconds / 60)
    };
  }
}