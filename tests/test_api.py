"""Use an isolated store, even when testing with an optional PostgreSQL instance."""
import os
import unittest
os.environ["LIFENET_DB"]=":memory:"
os.environ["ENGINE"]="local"
os.environ.pop("DATABASE_URL",None)
if "TEST_DATABASE_URL" in os.environ:
    os.environ["DATABASE_URL"]=os.environ["TEST_DATABASE_URL"]
from fastapi.testclient import TestClient
from backend.app import app
from uuid import uuid4

class StateTests(unittest.TestCase):
    def test_api(self):
        with TestClient(app) as c:
            self.assertEqual(c.get("/").status_code,200)
            run=c.post("/v1/runs",json={"config":{"scenario":"Quiet","mode":"V2"}}).json()
            rid=run["run_id"]
            url=f"/v1/runs/{rid}"
            with c.websocket_connect(url+"/stream") as ws:
                self.assertEqual(ws.receive_json()["tick"],0)
                data={"action":"step","command_id":uuid4().hex,"expected_version":0}
                self.assertEqual(c.post(url+"/commands",json=data).json()["tick"],1)
                self.assertEqual(ws.receive_json()["tick"],1)
                self.assertEqual(c.post(url+"/commands",json=data).json()["tick"],1)
            self.assertEqual(c.post(url+"/commands",json={"action":"step","expected_version":0}).status_code,409)
            self.assertEqual(c.post(url+"/control",json={"action":"speed","speed":0}).status_code,422)
            self.assertEqual(c.post("/api/control",json={"action":"start"},headers={"Origin":"http://wrong.test"}).status_code,403)
            self.assertEqual(c.get(url+"/events?after=1").json()[0]["type"],"Policy")
            self.assertEqual(c.get(url+"/snapshot").json()["tick"],1)
            self.assertEqual(c.post("/api/control",json={"action":"reset"}).json()["tick"],0)
            self.assertEqual(c.post(url+"/control",json={"action":"step"}).status_code,409)
            self.assertEqual(c.get(url+"/snapshot").json()["tick"],1)
if __name__=="__main__":
    unittest.main()
