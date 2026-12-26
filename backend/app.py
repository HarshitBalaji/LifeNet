"""LifeNet transport, virtual clock and transactional checkpoint owner. Run a single Uvicorn worker."""
import asyncio
import contextlib
import json
import os
import uuid
from pathlib import Path
import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from .store import Store, pack

ROOT=Path(__file__).resolve().parents[1]
ENGINE=os.getenv("ENGINE","local")
URL=os.getenv("N8N_WEBHOOK","http://127.0.0.1:5678/webhook/lifenet/advance")
if ENGINE not in ("n8n","local"):
    raise ValueError("ENGINE must be local or n8n")

class Session:
    def __init__(self):
        self.store=Store()
        self.world=None
        self.view={}
        self.warning=None
        self.busy=False
        self.lock=asyncio.Lock()
        self.wake=asyncio.Event()
        self.http=httpx.AsyncClient(timeout=115,trust_env=False)

    async def local(self,command):
        self.worker.stdin.write((pack(dict(world=self.world,command=command))+"\n").encode())
        await self.worker.stdin.drain()
        output=await self.worker.stdout.readline()
        if not output:
            raise RuntimeError("Local worker exited")
        result=json.loads(output)
        if "error" in result:
            raise HTTPException(422,result["error"])
        return result

    def snapshot(self):
        return {**self.view,"engine":ENGINE,"error":self.warning,"busy":self.busy}

    def commit(self,result,cid=None):
        w,v=result["world"],result["view"]
        old=(self.world["run_id"],self.world["version"]) if self.world else None
        if w["run_id"]!=v["run_id"] or w["tick"]!=v["tick"] or w["version"]!=v["version"]:
            raise ValueError("Inconsistent checkpoint")
        v["engine"]=ENGINE
        self.store.commit(w,v,result["events"],old,cid)
        self.world,self.view=w,v

    async def start(self):
        self.worker=await asyncio.create_subprocess_exec("node",str(ROOT/"src/worker.mjs"),
            stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,limit=64*1024*1024)
        saved=self.store.load()
        if saved and saved[1].get('engine')==ENGINE:
            self.world,self.view=saved
            self.commit(await self.local({"action":"pause"}))
        else:
            self.commit(await self.local({"action":"reset","id":uuid.uuid4().hex,"config":{}}))
        self.clock=asyncio.create_task(self.loop())

    async def advance(self,n,cid=None,step=False):
        w=self.world
        cmd={"action":"advance","count":n}
        self.busy=True
        try:
            if ENGINE=="n8n":
                response=await self.http.post(URL,json={"world":w,"command":cmd})
                response.raise_for_status()
                result=response.json()
            else:
                result=await self.local(cmd)
            after=result["world"]
            if (after["run_id"]!=w["run_id"] or after["version"]!=w["version"]+1 or
                not 0<=after["tick"]-w["tick"]<=n or (after["tick"]==w["tick"] and not after["done"])):
                raise ValueError("Stale response or wrong dispatcher")
            if step:
                after["playing"]=result["view"]["playing"]=False
            self.commit(result,cid)
            self.warning=None
        except Exception as e:
            self.warning=f"Paused at minute {w['tick']}. {type(e).__name__} · {str(e)[:175]}. Check the dispatcher and Ollama, then resume."
            self.commit(await self.local({"action":"pause"}))
        finally:
            self.busy=False

    async def loop(self):
        while True:
            if not self.world["playing"]:
                self.wake.clear()
                await self.wake.wait()
                continue
            start=asyncio.get_running_loop().time()
            async with self.lock:
                if self.world["playing"]:
                    await self.advance(self.world["speed"])
            await asyncio.sleep(max(.02,1-(asyncio.get_running_loop().time()-start)))

    async def control(self,body,rid=None):
        async with self.lock:
            cid=body.get("command_id")
            if cid is not None and (not isinstance(cid,str) or not 1<=len(cid)<=120):
                raise HTTPException(422,"Invalid command ID")
            if self.store.seen(cid):
                return self.snapshot()
            if (rid or body.get("run_id") or self.world["run_id"])!=self.world["run_id"]:
                raise HTTPException(409,"This run was reset")
            if body.get("expected_version",self.world["version"])!=self.world["version"]:
                raise HTTPException(409,"STALE_VERSION")
            action=body.get("action")
            if action=="step":
                await self.advance(1,cid,True)
            else:
                if action=="play":
                    action="start"
                if action not in ["reset","speed","start","pause","settings","inject"]:
                    raise HTTPException(422,"Unsupported control")
                command={"action":action,"speed":body.get("speed"),"config":body.get("config",{})}
                if action=="inject":
                    command.update({k:body.get(k) for k in ("dest","g","units","minutes")})
                if action=="reset":
                    command.update(id=uuid.uuid4().hex,config={**self.world["config"],**command["config"]})
                self.commit(await self.local(command),cid)
                if action in ["start","reset"]:
                    self.warning=None
            self.wake.set()
            return self.snapshot()

@contextlib.asynccontextmanager
async def lifespan(app):
    global session
    session=Session()
    await session.start()
    try:
        yield
    finally:
        session.clock.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await session.clock
        session.worker.terminate()
        await session.worker.wait()
        await session.http.aclose()
        session.store.db.close()

app=FastAPI(title="LifeNet",lifespan=lifespan)

@app.middleware("http")
async def local_origin(request:Request,call_next):
    from fastapi.responses import JSONResponse
    if request.method=="POST" and request.headers.get("origin") not in (None,str(request.base_url).rstrip("/")):
        return JSONResponse({"detail":"Same-origin controls only"},status_code=403)
    return await call_next(request)

@app.get("/api/state")
async def state():
    return session.snapshot()

@app.post("/api/control")
async def control(body:dict):
    return await session.control(body)

@app.post("/v1/runs")
async def new_run(body:dict):
    return await session.control({"action":"reset","config":body.get("config",body)})

@app.get("/v1/runs/{rid}/snapshot")
async def snapshot(rid:str):
    if session.world["run_id"]==rid:
        return session.snapshot()
    v=session.store.view(rid)
    if v is None:
        raise HTTPException(404,"Unknown run")
    return v

@app.post("/v1/runs/{rid}/control")
@app.post("/v1/runs/{rid}/commands")
async def commands(rid:str,body:dict):
    return await session.control(body,rid)

@app.get("/v1/runs/{rid}/events")
async def events(rid:str,after:int=0):
    return session.store.events(rid,after)

@app.websocket("/v1/runs/{rid}/stream")
async def stream(ws:WebSocket,rid:str):
    await ws.accept()
    previous=None
    try:
        while rid==session.world["run_id"]:
            v=session.snapshot()
            key=(v["version"],v["busy"])
            if key!=previous:
                await ws.send_json(v)
                previous=key
            await asyncio.sleep(.2)
        await ws.close()
    except WebSocketDisconnect:
        pass

app.mount("/",StaticFiles(directory=ROOT/"dashboard",html=True),name="dashboard")
