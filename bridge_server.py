"""
TruckForge AI — Bridge server (removes CORS + IP blocks for Meshy / Tripo3D).

WHY: browsers block direct API calls (CORS), and shared cloud IPs (like Arena's
sandbox, GitHub Actions runners or some free hosts) are rejected by
Cloudflare with HTTP 502 / "Attention Required". Running requests from a
machine that Tripo/Meshy accepts fixes both.

DEPLOY — pick whichever is easiest for you:

A) Hugging Face Space (free, permanent URL)
   1. https://huggingface.co/new-space  →  SDK: "FastAPI"  →  Create
   2. Open `app.py`, replace everything with this file, Commit.
   3. Your bridge URL is:  https://<user>-<space>.hf.space
      Paste exactly that in the app:  API Settings → Bridge / Proxy URL

B) Run locally (no internet exposure needed)
   pip install fastapi uvicorn requests python-multipart
   python bridge_server.py            # → http://localhost:8787
   Paste http://localhost:8787 in API Settings → Bridge / Proxy URL

The app calls GET/POST {bridge}/proxy?target=<encoded upstream URL> for files,
and POST {bridge}/proxy with a JSON envelope for normal API calls. Both are
handled below.
"""
import requests
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from urllib.parse import unquote

app = FastAPI(title="TruckForge AI Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# Headers that must never be forwarded upstream / returned downstream.
DROP_REQ = {"host", "content-length", "connection", "accept-encoding", "origin", "referer"}
DROP_RES = {"content-encoding", "transfer-encoding", "connection", "content-length"}
TIMEOUT = 180

ALLOWED_HOSTS = ("api.meshy.ai", "openapi.tripo3d.ai", "api.tripo3d.ai")


def _forward(method: str, target: str, headers: dict, data=None, files=None):
    if not target.startswith("https://") or not target.split("/")[2].endswith(ALLOWED_HOSTS):
        return Response(content=b'{"error":"target host not allowed"}', status_code=400,
                        media_type="application/json")

    clean = {k: v for k, v in headers.items() if k.lower() not in DROP_REQ}
    upstream = requests.request(method, target, headers=clean, data=data, files=files, timeout=TIMEOUT)

    out_headers = {k: v for k, v in upstream.headers.items() if k.lower() not in DROP_RES}
    return Response(content=upstream.content, status_code=upstream.status_code,
                    headers=out_headers, media_type=upstream.headers.get("content-type"))


class Envelope(BaseModel):
    url: str
    method: str = "POST"
    headers: dict = {}
    body: dict | None = None


@app.get("/")
def root():
    return {"ok": True, "bridge": "TruckForge AI", "usage": "POST /proxy (envelope) or ANY /proxy?target=URL"}


@app.post("/proxy")
async def proxy(envelope: Envelope | None = None, request: Request = None):
    """JSON envelope: {url, method, headers, body} → {status, body}.

    Falls back to a raw pass-through when ?target= is present (used for
    multipart uploads, which cannot be JSON-encoded).
    """
    target = request.query_params.get("target") if request else None
    if target:
        raw = await request.body()
        headers = dict(request.headers)
        return _forward(request.method, unquote(target), headers, data=raw)

    upstream = requests.request(
        envelope.method,
        envelope.url,
        headers={k: v for k, v in envelope.headers.items() if k.lower() not in DROP_REQ},
        json=envelope.body,
        timeout=TIMEOUT,
    )
    try:
        payload = upstream.json()
    except Exception:
        payload = upstream.text
    return {"status": upstream.status_code, "body": payload}


@app.api_route("/proxy", methods=["PUT", "DELETE", "PATCH"])
async def proxy_raw(request: Request):
    target = request.query_params.get("target")
    if not target:
        return Response(content=b'{"error":"missing target"}', status_code=400,
                        media_type="application/json")
    raw = await request.body()
    return _forward(request.method, unquote(target), dict(request.headers), data=raw)


@app.post("/upload")
async def upload(request: Request):
    """Multipart pass-through for Tripo's /v3/files endpoint.

    The browser posts the file here; this server forwards it upstream with the
    user's API key. Nothing is stored on disk.
    """
    target = request.query_params.get("target", "https://openapi.tripo3d.ai/v3/files")
    form = await request.form()
    files = {}
    for key, value in form.multi_items():
        if hasattr(value, "filename") and value.filename:
            files[key] = (value.filename, await value.read(), value.content_type)
    return _forward("POST", target, dict(request.headers), files=files)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8787)
