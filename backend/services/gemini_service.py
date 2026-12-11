import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional


DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"


def _read_env_key(key: str) -> str:
    """Return env var value, falling back to project root .env if present."""
    val = os.getenv(key, "").strip()
    if val:
        return val

    env_path = Path(__file__).resolve().parents[2] / ".env"
    if env_path.exists():
        for raw_line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == key:
                return v.strip().strip('"').strip("'")
    return ""


def _fallback_analysis(incident: Dict[str, Any], reason: str) -> Dict[str, Any]:
    inc_type = str(incident.get("incident_type") or "road_incident").lower()
    class_name = str(incident.get("class_name") or inc_type)
    confidence = incident.get("confidence")
    conf_str = f" ({round(float(confidence) * 100, 1)}% confidence)" if confidence is not None else ""
    location = incident.get("location") or "monitored corridor"

    if "pothole" in inc_type or "pothole" in class_name.lower():
        severity = "high"
        action = "Dispatch municipal road maintenance crew for pothole patching and place temporary warning signage."
    elif "water" in inc_type or "flood" in inc_type:
        severity = "high"
        action = "Alert drainage/stormwater team to clear blockages and reroute heavy transit if water depth rises."
    else:
        severity = "medium"
        action = "Schedule field inspection by civil engineering team and log for surface resurfacing."

    return {
        "summary": f"Detected {class_name}{conf_str} at {location}. Automated assessment classifies this as {severity} priority.",
        "severity": severity,
        "recommended_action": action,
        "source": "fallback",
        "model": "heuristic-fallback",
        "fallback_reason": reason,
    }


def analyze_incident_with_gemini(incident: Dict[str, Any]) -> Dict[str, Any]:
    """Analyze a road/traffic incident using Gemini REST API, with clean fallback when no key is set."""
    api_key = _read_env_key("GEMINI_API_KEY")
    if not api_key or api_key == "your_api_key_here":
        return _fallback_analysis(incident, "GEMINI_API_KEY not configured")

    model = _read_env_key("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
    prompt = (
        "You are an Intelligent Transport Monitoring System (ITMS) municipal traffic & road safety analyst. "
        "Analyze the following detected incident and respond ONLY with a JSON object containing keys "
        "'summary' (1-2 sentences), 'severity' ('high', 'medium', or 'low'), and "
        "'recommended_action' (1 concise sentence for municipal dispatch).\n\n"
        f"Incident telemetry:\n{json.dumps(incident, default=str)}"
    )

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        return {
            "summary": str(parsed.get("summary") or "").strip(),
            "severity": str(parsed.get("severity") or "medium").lower(),
            "recommended_action": str(parsed.get("recommended_action") or "").strip(),
            "source": "gemini",
            "model": model,
        }
    except (urllib.error.URLError, urllib.error.HTTPError, KeyError, IndexError, json.JSONDecodeError, TimeoutError) as exc:
        return _fallback_analysis(incident, f"Gemini request failed: {exc}")
