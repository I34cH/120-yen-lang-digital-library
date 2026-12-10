"""Run demo API against local/demo.env without changing backend/.env."""
from pathlib import Path

from dotenv import load_dotenv


if __name__ == "__main__":
    config = Path("local/demo.env")
    if not config.exists():
        raise SystemExit("Run python -m database.scripts.setup_sample_demo --apply first")
    load_dotenv(config, override=True)
    import uvicorn
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8001)
