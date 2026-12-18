"""Read settings from environment variables, with an optional .env file.

No third-party dependency: a tiny .env reader is enough for KEY=value lines.
Values already in the environment win over the .env file.
"""
import os
import pathlib


def load_dotenv(path=None):
    path = pathlib.Path(path or os.environ.get("ADSKIT_ENV", ".env"))
    if not path.exists():
        return {}
    loaded = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        loaded[key] = value
        os.environ.setdefault(key, value)
    return loaded


def digits(value):
    """Customer IDs are accepted as 123-456-7890 or 1234567890; the API wants digits."""
    return "".join(ch for ch in str(value or "") if ch.isdigit())


def setting(name, required=True, default=None):
    value = os.environ.get(name, default)
    if required and not value:
        raise SystemExit(f"Missing {name}. Copy .env.example to .env and fill it in (see docs/setup.md).")
    return value
