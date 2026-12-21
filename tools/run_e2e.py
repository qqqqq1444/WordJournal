# -*- coding: utf-8 -*-
"""一键运行 Playwright E2E：自动启动独立测试服务（8011 + 临时数据目录），跑完自动清理。"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = ROOT / "backend" / ".venv" / "Scripts" / "python.exe"
PORT = 8011
BASE = f"http://127.0.0.1:{PORT}"


def _node_exe() -> str:
    found = shutil.which("node")
    if found:
        return found
    fallback = Path(r"C:\Program Files\nodejs\node.exe")
    if fallback.exists():
        return str(fallback)
    raise SystemExit("Node.js not found. Please install Node 20+ first.")


def main() -> int:
    if not PY.exists():
        print("backend venv missing; run run.bat first")
        return 1
    component = ROOT / "frontend" / "node_modules" / "playwright-core"
    if not component.exists():
        print("playwright-core missing; run: cd frontend && npm install")
        return 1

    data_dir = Path(tempfile.mkdtemp(prefix="wordjournal_e2e_"))
    env = os.environ.copy()
    env["WJ_DATA_DIR"] = str(data_dir)
    env["PYTHONIOENCODING"] = "utf-8"
    node = _node_exe()
    env["PATH"] = str(Path(node).parent) + os.pathsep + env.get("PATH", "")

    server = subprocess.Popen(
        [str(PY), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(PORT)],
        cwd=str(ROOT / "backend"),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        ready = False
        for _ in range(60):
            if server.poll() is not None:
                break
            try:
                with urllib.request.urlopen(f"{BASE}/api/health", timeout=1) as resp:
                    if resp.status == 200:
                        ready = True
                        break
            except Exception:
                time.sleep(0.2)
        if not ready:
            print(f"test server failed to start on port {PORT} (is the port already in use?)")
            return 1
        proc = subprocess.run(
            [node, str(ROOT / "frontend" / "scripts" / "e2e.mjs")],
            cwd=str(ROOT / "frontend"),
            env=env,
        )
        return int(proc.returncode)
    finally:
        server.terminate()
        try:
            server.wait(timeout=6)
        except Exception:
            server.kill()
        shutil.rmtree(data_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
