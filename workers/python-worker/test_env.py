from pathlib import Path
from dotenv import load_dotenv
import os
import importlib

cwd = Path().resolve()
env_path = cwd / ".env"

print("cwd=", cwd)
print(".env exists:", env_path.exists())

# load .env then print DATABASE_URL
load_dotenv(dotenv_path=env_path)
print("DATABASE_URL after load_dotenv():", os.getenv("DATABASE_URL"))
print("REDIS_URL after load_dotenv():", os.getenv("REDIS_URL"))

# try importing lib.db and call get_conn() safely (will show exception if connect fails)
try:
    import lib.db as db
    print("Imported lib.db successfully")
    try:
        # call get_conn but close immediately; may raise if DSN invalid
        conn = db.get_conn()
        print("db.get_conn() created connection object:", type(conn))
        conn.close()
    except Exception as e:
        print("db.get_conn() raised:", repr(e))
except Exception as e:
    print("Importing lib.db raised:", repr(e))
