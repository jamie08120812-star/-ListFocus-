"""
ai_services/ai_helper.py
負責串接 Gemini API (google-genai) 或 Groq API，提供：
1. decompose_goal(user_goal) -> 回傳 {"subtasks": [...]}
2. socratic_rescue(task_name, user_question) -> 回傳 {"ai_reply": "...", "suggested_micro_task": "..."}
"""

import json
import os
import re
from typing import Any, Dict, List


def _extract_json_object(raw_text: str) -> Dict[str, Any]:
    """從模型輸出中安全擷取並解析 JSON 物件（支援去除 ```json 圍欄）"""
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()

    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed

    raise ValueError(f"無法從模型回應解析合法 JSON：{raw_text[:200]}")


def _call_llm(system_prompt: str, user_prompt: str, expect_json: bool = False) -> str:
    """
    呼叫 LLM（優先依環境變數 AI_PROVIDER='gemini' 或 'groq' 選擇；
    未指定時依 GEMINI_API_KEY / GROQ_API_KEY 自動選擇）。
    """
    provider = os.getenv("AI_PROVIDER", "").strip().lower()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    groq_key = os.getenv("GROQ_API_KEY", "").strip()

    if not provider:
        if gemini_key:
            provider = "gemini"
        elif groq_key:
            provider = "groq"
        else:
            raise RuntimeError("未設定 GEMINI_API_KEY 或 GROQ_API_KEY 環境變數")

    if provider == "gemini":
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=gemini_key)
        model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=0.4,
            response_mime_type="application/json" if expect_json else "text/plain",
        )
        response = client.models.generate_content(
            model=model_name,
            contents=user_prompt,
            config=config,
        )
        return response.text or ""

    if provider == "groq":
        import urllib.error
        import urllib.request

        model_name = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
        url = "https://api.groq.com/openai/v1/chat/completions"
        payload: Dict[str, Any] = {
            "model": model_name,
            "temperature": 0.4,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if expect_json:
            payload["response_format"] = {"type": "json_object"}

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {groq_key}",
                "User-Agent": "Mozilla/5.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                return body["choices"][0]["message"]["content"]
        except urllib.error.HTTPError as e:
            err_detail = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Groq HTTP {e.code}: {err_detail}") from e

    raise ValueError(f"不支援的 AI_PROVIDER：{provider}")


def decompose_goal(user_goal: str) -> Dict[str, List[Dict[str, Any]]]:
    """
    自然語言拆解任務：
    輸入 user_goal (str)
    回傳 {"subtasks": [{"task_name": ..., "cognitive_difficulty": "low|medium|high", "estimated_minutes": int, "skill_tags": [...]}]}
    """
    goal_text = (user_goal or "").strip()
    if not goal_text:
        return {"subtasks": []}

    system_prompt = (
        "你是專業的學習任務拆解教練，擅長把模糊或龐大的目標拆成具體、可立即執行的微任務。"
        "請嚴格以繁體中文輸出，且只回傳單一 JSON 物件，不要包含任何額外說明文字。"
        "JSON 格式必須為："
        '{"subtasks": [{"task_name": "字串", "cognitive_difficulty": "low|medium|high", "estimated_minutes": 30, "skill_tags": ["標籤1", "標籤2"]}]}'
        "其中 cognitive_difficulty 只能是 'low'、'medium' 或 'high'，estimated_minutes 為 10 到 120 之間的整數。"
    )
    user_prompt = f"請將以下目標拆解為 3 至 5 個循序漸進的子任務：\n目標：{goal_text}"

    try:
        raw = _call_llm(system_prompt=system_prompt, user_prompt=user_prompt, expect_json=True)
        data = _extract_json_object(raw)
        raw_subtasks = data.get("subtasks", [])
        if not isinstance(raw_subtasks, list):
            raise ValueError("subtasks 欄位不是陣列")

        normalized: List[Dict[str, Any]] = []
        valid_diffs = {"low", "medium", "high"}

        for item in raw_subtasks:
            if not isinstance(item, dict):
                continue
            name = str(item.get("task_name", "")).strip()
            if not name:
                continue
            diff = str(item.get("cognitive_difficulty", "medium")).strip().lower()
            if diff not in valid_diffs:
                diff = "medium"

            try:
                mins = int(item.get("estimated_minutes", 30))
                mins = max(10, min(180, mins))
            except (TypeError, ValueError):
                mins = 30

            tags = item.get("skill_tags", ["任務拆解"])
            if not isinstance(tags, list) or not tags:
                tags = ["任務拆解"]
            else:
                tags = [str(t).strip() for t in tags if str(t).strip()][:3] or ["任務拆解"]

            normalized.append({
                "task_name": name,
                "cognitive_difficulty": diff,
                "estimated_minutes": mins,
                "skill_tags": tags,
            })

        if normalized:
            return {"subtasks": normalized}
    except Exception as exc:
        print(f"[decompose_goal fallback] {exc}")

    return {
        "subtasks": [
            {
                "task_name": f"釐清「{goal_text}」的完成標準與所需資料",
                "cognitive_difficulty": "low",
                "estimated_minutes": 20,
                "skill_tags": ["需求釐清", "規劃"],
            },
            {
                "task_name": f"完成「{goal_text}」的核心實作與初步驗證",
                "cognitive_difficulty": "high",
                "estimated_minutes": 45,
                "skill_tags": ["實作", "除錯"],
            },
            {
                "task_name": f"整理「{goal_text}」的成果檢查與修正",
                "cognitive_difficulty": "medium",
                "estimated_minutes": 25,
                "skill_tags": ["檢核", "優化"],
            },
        ]
    }


def socratic_rescue(task_name: str, user_question: str) -> Dict[str, str]:
    """
    蘇格拉底卡關引導：
    輸入 task_name (str), user_question (str)
    回傳 {"ai_reply": "...", "suggested_micro_task": "..."}
    """
    task_label = (task_name or "目前任務").strip()
    question_text = (user_question or "").strip()

    system_prompt = (
        "你是蘇格拉底式學習引導師。"
        "當學生在任務中卡關時，不要直接把完整解答或整段現成答案丟給學生，"
        "而是透過 1～2 個簡短、具體的引導式提問，幫助學生釐清目前的瓶頸與下一步方向，"
        "並提供一個 10～15 分鐘內可完成的微任務（suggested_micro_task）。"
        "請使用繁體中文，且只回傳單一 JSON 物件："
        '{"ai_reply": "引導提問文字", "suggested_micro_task": "10-15分鐘可完成的微行動"}'
    )
    user_prompt = (
        f"目前任務：{task_label}\n"
        f"學生遇到的卡關問題：{question_text}\n"
        "請給出蘇格拉底式引導與一個具體微任務。"
    )

    try:
        raw = _call_llm(system_prompt=system_prompt, user_prompt=user_prompt, expect_json=True)
        data = _extract_json_object(raw)
        reply = str(data.get("ai_reply", "")).strip()
        micro = str(data.get("suggested_micro_task", "")).strip()
        if reply and micro:
            return {
                "ai_reply": reply,
                "suggested_micro_task": micro,
            }
    except Exception as exc:
        print(f"[socratic_rescue fallback] {exc}")

    return {
        "ai_reply": (
            f"在處理「{task_label}」時，如果先不追求一次做完，你覺得目前最讓你不確定的環節是哪一個？"
            "如果只看最小可行的第一步，你會先驗證哪個輸入或條件？"
        ),
        "suggested_micro_task": f"花 10 分鐘寫出「{task_label}」的最小測試案例或草稿並記錄卡點",
    }


if __name__ == "__main__":
    print("--- 測試 decompose_goal ---")
    print(json.dumps(decompose_goal("準備下週的期末專題系統展示"), ensure_ascii=False, indent=2))

    print("\n--- 測試 socratic_rescue ---")
    print(
        json.dumps(
            socratic_rescue("串接前後端 API", "不知道為什麼 fetch 回傳一直進 catch"),
            ensure_ascii=False,
            indent=2,
        )
    )