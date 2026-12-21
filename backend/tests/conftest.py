# -*- coding: utf-8 -*-
"""测试使用独立临时数据目录，避免污染正式 backend/data。"""
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["WJ_DATA_DIR"] = tempfile.mkdtemp(prefix="wordjournal_test_")
