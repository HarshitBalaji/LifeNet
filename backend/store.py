"""Single-writer storage. A run checkpoint, its audit stream and command receipts commit together."""
import json
import os
import sqlite3

def pack(x):
    return json.dumps(x, separators=(",", ":"), allow_nan=False)

class Store:
    def __init__(self):
        dsn = os.getenv("DATABASE_URL")
        self.pg = bool(dsn)
        if self.pg:
            import psycopg
            self.db = psycopg.connect(dsn, autocommit=True)
        else:
            self.db = sqlite3.connect(os.getenv("LIFENET_DB", "lifenet.sqlite3"), isolation_level=None)
            self.db.execute("PRAGMA journal_mode=WAL")
        self.execute("CREATE TABLE IF NOT EXISTS ln_runs(id TEXT PRIMARY KEY, version INTEGER, data TEXT, view_json TEXT)")
        self.execute("CREATE TABLE IF NOT EXISTS ln_live(slot INTEGER PRIMARY KEY, id TEXT)")
        self.execute("CREATE TABLE IF NOT EXISTS ln_events(run_id TEXT, seq INTEGER, data TEXT, PRIMARY KEY(run_id,seq))")
        self.execute("CREATE TABLE IF NOT EXISTS ln_commands(cid TEXT PRIMARY KEY, run_id TEXT, revision INTEGER)")
    def execute(self, query, args=()):
        return self.db.execute(query.replace("?", "%s") if self.pg else query, args)
    def load(self):
        row = self.execute("SELECT data,view_json FROM ln_runs WHERE id=(SELECT id FROM ln_live WHERE slot=1)").fetchone()
        if row:
            return tuple(map(json.loads, row))
    def view(self, rid):
        row = self.execute("SELECT view_json FROM ln_runs WHERE id=?", (rid,)).fetchone()
        return json.loads(row[0]) if row else None
    def events(self, rid, after):
        return [json.loads(r[0]) for r in self.execute(
            "SELECT data FROM ln_events WHERE run_id=? AND seq>? ORDER BY seq LIMIT 1000", (rid, after))]
    def seen(self, cid):
        return cid and self.execute("SELECT 1 FROM ln_commands WHERE cid=?", (cid,)).fetchone()
    def commit(self, world, view, events, previous, cid=None):
        rid, version = world["run_id"], world["version"]
        self.execute("BEGIN" if self.pg else "BEGIN IMMEDIATE")
        try:
            if previous is not None:
                lock = " FOR UPDATE" if self.pg else ""
                row = self.execute("SELECT r.id,r.version FROM ln_live l JOIN ln_runs r ON r.id=l.id WHERE l.slot=1"+lock).fetchone()
                if not row or tuple(row)!=previous:
                    raise RuntimeError("Checkpoint changed. Use one server worker per database.")
            self.execute("INSERT INTO ln_runs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,data=excluded.data,view_json=excluded.view_json",
                         (rid,version,pack(world),pack(view)))
            self.execute("INSERT INTO ln_live VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET id=excluded.id",(rid,))
            if events:
                cur=self.db.cursor()
                query="INSERT INTO ln_events VALUES(?,?,?)"
                cur.executemany(query.replace("?","%s") if self.pg else query,[(rid,e["seq"],pack(e)) for e in events])
                cur.close()
            if cid:
                self.execute("INSERT INTO ln_commands VALUES(?,?,?)",(cid,rid,version))
            self.execute("COMMIT")
        except Exception:
            self.execute("ROLLBACK")
            raise
