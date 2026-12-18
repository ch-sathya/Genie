import json
from pathlib import Path


def test_contract() -> None:
    checks = json.loads(Path("checks.json").read_text())
    if checks[0]["kind"] == "function":
        from app import main

        for item in checks:
            function = getattr(main, item["action"])
            assert function(*json.loads(item["input"])) == json.loads(item["expected"])
    else:
        from fastapi.testclient import TestClient
        from app.main import app

        with TestClient(app) as client:
            for item in checks:
                payload = json.loads(item["input"]) if item["input"] else None
                response = client.request(item["action"], item["target"], json=payload)
                assert response.status_code == item["status"], response.text
                assert item["expected"] in response.text
