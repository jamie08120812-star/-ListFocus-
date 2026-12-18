import sqlite3
import json
from datetime import datetime, timedelta
from flask import Flask, request, jsonify
from flask_cors import CORS
import os
import sys

# 讓 backend/app.py 可以找到上一層的 ai_services 資料夾
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from ai_services.ai_helper import decompose_goal, socratic_rescue

app = Flask(__name__)
app.json.ensure_ascii = False  # 讓瀏覽器與前端直接看到正常繁體中文
CORS(app)

DB_NAME = "database.db"

def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """啟動時自動檢查並建立 database.db 與 5 大資料表"""
    conn = get_db_connection()
    cursor = conn.cursor()

    # 1. Users 資料表（使用者帳號與偏好設定）
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS Users (
        user_id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        golden_hours TEXT DEFAULT 'morning'
    )
    """)

    # 2. Goals 資料表（大型學習目標）
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS Goals (
        goal_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        goal_title TEXT NOT NULL,
        deadline TEXT,
        FOREIGN KEY (user_id) REFERENCES Users (user_id)
    )
    """)

    # 3. Tasks 資料表（智慧待辦任務清單）
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS Tasks (
        task_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        goal_id INTEGER,
        task_name TEXT NOT NULL,
        cognitive_difficulty TEXT DEFAULT 'medium',
        estimated_minutes INTEGER DEFAULT 60,
        actual_minutes INTEGER DEFAULT 0,
        due_date TEXT,
        scheduled_time TEXT,
        status TEXT DEFAULT 'pending',
        skill_tags TEXT DEFAULT '[]',
        FOREIGN KEY (user_id) REFERENCES Users (user_id),
        FOREIGN KEY (goal_id) REFERENCES Goals (goal_id)
    )
    """)

    # 4. FocusLogs 資料表（番茄鐘專注紀錄）
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS FocusLogs (
        log_id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        focus_duration_minutes INTEGER NOT NULL,
        focus_rating INTEGER DEFAULT 4,
        interrupted_count INTEGER DEFAULT 0,
        logged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (task_id) REFERENCES Tasks (task_id),
        FOREIGN KEY (user_id) REFERENCES Users (user_id)
    )
    """)

    # 5. SkillTags 資料表（SDG 8 職場技能累積分數）
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS SkillTags (
        tag_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        tag_name TEXT NOT NULL,
        score INTEGER DEFAULT 50,
        FOREIGN KEY (user_id) REFERENCES Users (user_id)
    )
    """)

    # 寫入初始測試資料
    cursor.execute("SELECT COUNT(*) FROM Users")
    if cursor.fetchone()[0] == 0:
        cursor.execute(
            "INSERT INTO Users (user_id, username, email, password_hash, golden_hours) VALUES (?, ?, ?, ?, ?)",
            (101, "student_demo", "demo@pu.edu.tw", "123456", "morning")
        )
        sample_tasks = [
            (101, "撰寫動態網頁期末專題報告", "high", 120, 90, "2026-12-15T23:59:00", "2026-12-10T09:00:00", "in_progress", json.dumps(["專案撰寫", "數據分析"], ensure_ascii=False)),
            (101, "切分番茄鐘前端畫面", "medium", 60, 60, "2026-12-10T18:00:00", "2026-12-09T14:00:00", "completed", json.dumps(["前端開發", "UI/UX 設計"], ensure_ascii=False)),
            (101, "設計關聯式資料庫 ER Model", "high", 90, 0, "2026-12-08T18:00:00", "2026-12-08T10:00:00", "overdue", json.dumps(["資料庫設計"], ensure_ascii=False))
        ]
        cursor.executemany("""
            INSERT INTO Tasks (user_id, task_name, cognitive_difficulty, estimated_minutes, actual_minutes, due_date, scheduled_time, status, skill_tags)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, sample_tasks)

        sample_skills = [
            (101, "前端開發", 80),
            (101, "後端 API", 65),
            (101, "資料庫設計", 70),
            (101, "專案拆解", 90),
            (101, "數據分析", 85)
        ]
        cursor.executemany("INSERT INTO SkillTags (user_id, tag_name, score) VALUES (?, ?, ?)", sample_skills)

    conn.commit()
    conn.close()

# --- API 路由區 ---

# 0. 首頁狀態檢查
@app.route("/", methods=["GET"])
def home():
    return "後端伺服器與 SQLite 資料庫運作正常！支援註冊登入、任務 CRUD、動態重排與數據儀表板。"

# 1. 會員註冊
@app.route("/api/register", methods=["POST"])
def register():
    data = request.json
    username = data.get("username")
    email = data.get("email", "")
    password = data.get("password")

    if not username or not password:
        return jsonify({"status": "error", "message": "帳號與密碼不能為空"}), 400

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO Users (username, email, password_hash) VALUES (?, ?, ?)",
            (username, email, password)
        )
        new_user_id = cursor.lastrowid
        conn.commit()
        return jsonify({"status": "success", "message": "註冊成功", "user_id": new_user_id}), 201
    except sqlite3.IntegrityError:
        return jsonify({"status": "error", "message": "此帳號已被註冊"}), 409
    finally:
        conn.close()

# 2. 會員登入
@app.route("/api/login", methods=["POST"])
def login():
    data = request.json
    username = data.get("username")
    password = data.get("password")

    conn = get_db_connection()
    user = conn.execute(
        "SELECT * FROM Users WHERE username = ? AND password_hash = ?",
        (username, password)
    ).fetchone()
    conn.close()

    if user:
        return jsonify({
            "status": "success",
            "message": "登入成功",
            "user": {
                "user_id": user["user_id"],
                "username": user["username"],
                "golden_hours": user["golden_hours"]
            }
        })
    return jsonify({"status": "error", "message": "帳號或密碼錯誤"}), 401

# 3. 取得所有任務
@app.route("/api/tasks", methods=["GET"])
def get_tasks():
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM Tasks").fetchall()
    conn.close()
    tasks = []
    for row in rows:
        task = dict(row)
        task["skill_tags"] = json.loads(task["skill_tags"])
        tasks.append(task)
    return jsonify(tasks)

# 4. 新增任務
@app.route("/api/tasks", methods=["POST"])
def create_task():
    data = request.json
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO Tasks (user_id, task_name, cognitive_difficulty, estimated_minutes, due_date, status, skill_tags)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        data.get("user_id", 101),
        data["task_name"],
        data.get("cognitive_difficulty", "medium"),
        data.get("estimated_minutes", 60),
        data.get("due_date", ""),
        "pending",
        json.dumps(data.get("skill_tags", []), ensure_ascii=False)
    ))
    new_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "task_id": new_id}), 201

# 5. 修改任務狀態或內容
@app.route("/api/tasks/<int:task_id>", methods=["PUT"])
def update_task(task_id):
    data = request.json
    conn = get_db_connection()
    conn.execute("""
        UPDATE Tasks 
        SET task_name = COALESCE(?, task_name),
            status = COALESCE(?, status),
            due_date = COALESCE(?, due_date)
        WHERE task_id = ?
    """, (data.get("task_name"), data.get("status"), data.get("due_date"), task_id))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "任務已更新"})

# 6. 刪除任務
@app.route("/api/tasks/<int:task_id>", methods=["DELETE"])
def delete_task(task_id):
    conn = get_db_connection()
    conn.execute("DELETE FROM Tasks WHERE task_id = ?", (task_id,))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "任務已刪除"})

# 7. 一鍵動態重排 (將 overdue 任務搬到明天早上 09:00)
@app.route("/api/schedule/reorder", methods=["POST"])
def reorder_schedule():
    conn = get_db_connection()
    overdue_tasks = conn.execute("SELECT * FROM Tasks WHERE status = 'overdue'").fetchall()
    tomorrow_morning = (datetime.now() + timedelta(days=1)).replace(hour=9, minute=0, second=0).strftime("%Y-%m-%dT%H:%M:%S")
    
    reordered = []
    for task in overdue_tasks:
        conn.execute("UPDATE Tasks SET status = 'pending', scheduled_time = ? WHERE task_id = ?", (tomorrow_morning, task["task_id"]))
        reordered.append({
            "task_id": task["task_id"],
            "task_name": task["task_name"],
            "new_scheduled_time": tomorrow_morning
        })
    conn.commit()
    conn.close()
    return jsonify({
        "status": "success",
        "message": f"已將 {len(reordered)} 項逾期任務重新安排至最佳專注時段",
        "reordered_tasks": reordered
    })

# 8. 寫入番茄鐘專注紀錄
@app.route("/api/focus-logs", methods=["POST"])
def add_focus_log():
    data = request.json
    duration = data.get("focus_duration_minutes", 25)
    task_id = data.get("task_id", 1)
    user_id = data.get("user_id", 101)

    conn = get_db_connection()
    conn.execute("""
        INSERT INTO FocusLogs (task_id, user_id, focus_duration_minutes, focus_rating, interrupted_count)
        VALUES (?, ?, ?, ?, ?)
    """, (task_id, user_id, duration, data.get("focus_rating", 4), data.get("interrupted_count", 0)))
    
    conn.execute("UPDATE Tasks SET actual_minutes = actual_minutes + ? WHERE task_id = ?", (duration, task_id))
    conn.commit()
    conn.close()
    return jsonify({"status": "success", "message": "專注紀錄已寫入資料庫"})

# 9. SDG 4 & SDG 8 數據儀表板資料
@app.route("/api/analytics/dashboard", methods=["GET"])
def get_dashboard():
    conn = get_db_connection()
    skills = conn.execute("SELECT tag_name, score FROM SkillTags WHERE user_id = 101").fetchall()
    total_tasks = conn.execute("SELECT COUNT(*) FROM Tasks WHERE user_id = 101").fetchone()[0]
    completed_tasks = conn.execute("SELECT COUNT(*) FROM Tasks WHERE user_id = 101 AND status = 'completed'").fetchone()[0]
    conn.close()

    on_time_rate = round((completed_tasks / total_tasks * 100), 1) if total_tasks > 0 else 0
    return jsonify({
        "sdg4_metrics": {
            "weekly_focus_hours": [2.5, 4.0, 1.5, 3.0, 5.0, 2.0, 3.5],
            "on_time_completion_rate": on_time_rate
        },
        "sdg8_skill_radar": {
            "labels": [s["tag_name"] for s in skills],
            "scores": [s["score"] for s in skills]
        },
        "ai_evaluation_comment": "你在「專案拆解」與「數據分析」表現優異，持續保持專注節奏！"
    })


@app.route("/api/ai/decompose-goal", methods=["POST"])
def api_decompose_goal():
    data = request.get_json(silent=True) or {}
    user_goal = data.get("user_goal", "")
    result = decompose_goal(user_goal)
    return jsonify(result)

@app.route("/api/ai/socratic-help", methods=["POST"])
def api_socratic_help():
    data = request.get_json(silent=True) or {}
    task_name = data.get("task_name", "")
    user_question = data.get("user_question", "")
    result = socratic_rescue(task_name, user_question)
    return jsonify(result)
if __name__ == "__main__":
    init_db()
    app.run(debug=True, port=5000)