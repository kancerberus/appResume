import os

import psycopg


def connect_db() -> psycopg.Connection:
    """Open a PostgreSQL connection using the backend's environment."""
    return psycopg.connect(
        host=os.getenv("PGHOST", "127.0.0.1"),
        port=os.getenv("PGPORT", "5432"),
        dbname=os.getenv("PGDATABASE", "app_resume"),
        user=os.environ["PGUSER"],
        password=os.environ["PGPASSWORD"],
        connect_timeout=5,
    )
