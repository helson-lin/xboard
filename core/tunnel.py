"""Built-in NAT traversal / tunnel manager for XBoard (Cloudflare Tunnel & FRP)."""
from __future__ import annotations

import atexit
import collections
import json
import os
import platform
import re
import shutil
import socket
import stat
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

from core.config import CONFIG_DIR, DATA_DIR, USER_AGENT

TUNNEL_CONFIG_PATH = CONFIG_DIR / "tunnel.json"
BIN_DIR = DATA_DIR / "bin"
GENERATED_FRPC_TOML = DATA_DIR / "frpc.generated.toml"
CUSTOM_FRPC_TOML = DATA_DIR / "frpc.custom.toml"

BIN_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_FRP_FALLBACK_VERSION = "0.62.1"

TRYCLOUDFLARE_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com", re.I)
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
TOKEN_ARG_RE = re.compile(r"(--token\s+)(\S+)", re.I)
TOML_TOKEN_RE = re.compile(r'(token\s*=\s*["\']?)([^"\'\s]+)(["\']?)', re.I)


def _default_local_port() -> int:
    try:
        p = int(os.environ.get("PORT", "8765"))
        if 1 <= p <= 65535:
            return p
    except (TypeError, ValueError):
        pass
    return 8765


DEFAULT_TUNNEL_CONFIG: dict[str, Any] = {
    "provider": "cloudflared",      # "cloudflared" | "frpc"
    "auto_start": False,
    "local_port": _default_local_port(),
    # Cloudflare Tunnel
    "cf_mode": "quick",             # "quick" | "named"
    "cf_token": "",
    "cf_public_url": "",
    "cf_protocol": "http2",         # "http2" | "auto" | "quic"
    "cf_binary_path": "",
    # FRP Client (frpc)
    "frp_mode": "form",             # "form" | "toml"
    "frp_server_addr": "",
    "frp_server_port": 7000,
    "frp_auth_token": "",
    "frp_proxy_name": "xboard",
    "frp_proxy_type": "http",       # "http" | "https" | "tcp"
    "frp_custom_domain": "",
    "frp_remote_port": 0,
    "frp_public_url": "",
    "frp_raw_toml": "",
    "frp_binary_path": "",
}


def normalize_public_url(raw: str, default_scheme: str = "https") -> str:
    s = (raw or "").strip()
    if not s:
        return ""
    if not re.match(r"^https?://", s, re.I):
        s = f"{default_scheme}://{s}"
    return s.rstrip("/")


def sanitize_log_line(line: str) -> str:
    clean = ANSI_RE.sub("", line).rstrip("\r\n")
    clean = TOKEN_ARG_RE.sub(r"\1***", clean)
    clean = TOML_TOKEN_RE.sub(r"\1***\3", clean)
    return clean


def infer_frp_public_url(cfg: dict[str, Any]) -> str:
    explicit = normalize_public_url(str(cfg.get("frp_public_url") or ""))
    if explicit:
        return explicit
    proxy_type = str(cfg.get("frp_proxy_type") or "http").lower()
    domain = str(cfg.get("frp_custom_domain") or "").strip()
    if proxy_type in ("http", "https") and domain:
        return normalize_public_url(domain, default_scheme=proxy_type)
    addr = str(cfg.get("frp_server_addr") or "").strip()
    try:
        rport = int(cfg.get("frp_remote_port") or 0)
    except (TypeError, ValueError):
        rport = 0
    if proxy_type == "tcp" and addr and rport > 0:
        return f"http://{addr}:{rport}"
    return ""


def build_frpc_toml(cfg: dict[str, Any]) -> str:
    """Render a clean frpc v0.52+ TOML config from structured form settings."""
    server_addr = str(cfg.get("frp_server_addr") or "").strip()
    if not server_addr:
        raise ValueError("请先填写 FRP 服务端地址（serverAddr）")
    try:
        server_port = int(cfg.get("frp_server_port") or 7000)
    except (TypeError, ValueError) as exc:
        raise ValueError("FRP 服务端端口无效") from exc
    if not (1 <= server_port <= 65535):
        raise ValueError("FRP 服务端端口必须在 1–65535 之间")

    try:
        local_port = int(cfg.get("local_port") or _default_local_port())
    except (TypeError, ValueError):
        local_port = _default_local_port()

    proxy_type = str(cfg.get("frp_proxy_type") or "http").lower()
    if proxy_type not in ("http", "https", "tcp"):
        raise ValueError(f"不支持的代理类型: {proxy_type}")

    proxy_name = re.sub(r"[^a-zA-Z0-9_-]", "", str(cfg.get("frp_proxy_name") or "xboard")) or "xboard"
    auth_token = str(cfg.get("frp_auth_token") or "").strip()
    custom_domain = str(cfg.get("frp_custom_domain") or "").strip()
    try:
        remote_port = int(cfg.get("frp_remote_port") or 0)
    except (TypeError, ValueError):
        remote_port = 0

    lines = [
        f"serverAddr = {json.dumps(server_addr)}",
        f"serverPort = {server_port}",
    ]
    if auth_token:
        lines.extend([
            "",
            'auth.method = "token"',
            f"auth.token = {json.dumps(auth_token)}",
        ])

    lines.extend([
        "",
        "[[proxies]]",
        f"name = {json.dumps(proxy_name)}",
        f"type = {json.dumps(proxy_type)}",
        'localIP = "127.0.0.1"',
        f"localPort = {local_port}",
    ])

    if proxy_type in ("http", "https"):
        if not custom_domain:
            raise ValueError("HTTP / HTTPS 代理模式需要填写绑定域名（customDomains）")
        domains = [d.strip() for d in custom_domain.split(",") if d.strip()]
        lines.append(f"customDomains = {json.dumps(domains)}")
    else:
        if not (1 <= remote_port <= 65535):
            raise ValueError("TCP 代理模式需要填写有效的远程端口（remotePort，1–65535）")
        lines.append(f"remotePort = {remote_port}")

    return "\n".join(lines) + "\n"


def load_tunnel_config() -> dict[str, Any]:
    cfg = dict(DEFAULT_TUNNEL_CONFIG)
    if TUNNEL_CONFIG_PATH.exists():
        try:
            raw = json.loads(TUNNEL_CONFIG_PATH.read_text("utf-8"))
            if isinstance(raw, dict):
                cfg.update({k: v for k, v in raw.items() if k in DEFAULT_TUNNEL_CONFIG})
        except Exception:
            pass
    return cfg


def save_tunnel_config(patch: dict[str, Any]) -> dict[str, Any]:
    merged = load_tunnel_config()
    for k, v in patch.items():
        if k not in DEFAULT_TUNNEL_CONFIG:
            continue
        # Masked secret sentinel — keep existing secret intact.
        if k in ("cf_token", "frp_auth_token") and v == "***":
            continue
        merged[k] = v

    if merged.get("provider") not in ("cloudflared", "frpc"):
        merged["provider"] = "cloudflared"
    if merged.get("cf_mode") not in ("quick", "named"):
        merged["cf_mode"] = "quick"
    if merged.get("cf_protocol") not in ("auto", "http2", "quic"):
        merged["cf_protocol"] = "http2"
    if merged.get("frp_mode") not in ("form", "toml"):
        merged["frp_mode"] = "form"
    if merged.get("frp_proxy_type") not in ("http", "https", "tcp"):
        merged["frp_proxy_type"] = "http"
    merged["auto_start"] = bool(merged.get("auto_start"))

    for port_key, fallback, allow_zero in (
        ("local_port", _default_local_port(), False),
        ("frp_server_port", 7000, False),
        ("frp_remote_port", 0, True),
    ):
        try:
            val = int(merged.get(port_key) or 0)
            if allow_zero and val == 0:
                merged[port_key] = 0
            elif 1 <= val <= 65535:
                merged[port_key] = val
            else:
                merged[port_key] = fallback
        except (TypeError, ValueError):
            merged[port_key] = fallback

    for str_key in (
        "cf_token",
        "cf_public_url",
        "cf_binary_path",
        "frp_server_addr",
        "frp_auth_token",
        "frp_proxy_name",
        "frp_custom_domain",
        "frp_public_url",
        "frp_binary_path",
    ):
        merged[str_key] = str(merged.get(str_key) or "").strip()

    merged["frp_raw_toml"] = str(merged.get("frp_raw_toml") or "")

    TUNNEL_CONFIG_PATH.write_text(
        json.dumps(merged, indent=2, ensure_ascii=False),
        "utf-8",
    )
    try:
        os.chmod(TUNNEL_CONFIG_PATH, 0o600)
    except OSError:
        pass
    return merged


def mask_tunnel_config(cfg: dict[str, Any]) -> dict[str, Any]:
    out = dict(cfg)
    has_cf = bool(out.get("cf_token"))
    has_frp = bool(out.get("frp_auth_token"))
    out["cf_token"] = "***" if has_cf else ""
    out["frp_auth_token"] = "***" if has_frp else ""
    out["has_cf_token"] = has_cf
    out["has_frp_token"] = has_frp
    return out


def detect_lan_urls(port: int) -> list[str]:
    """Return probable LAN HTTP URLs (excluding loopback / link-local)."""
    ips: list[str] = []

    def _add(ip: str) -> None:
        if not ip or ":" in ip:
            return
        if ip.startswith("127.") or ip.startswith("169.254.") or ip == "0.0.0.0":
            return
        if ip not in ips:
            ips.append(ip)

    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(("8.8.8.8", 80))
            _add(s.getsockname()[0])
        finally:
            s.close()
    except OSError:
        pass

    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            _add(info[4][0])
    except OSError:
        pass

    return [f"http://{ip}:{port}" for ip in ips[:4]]


def _platform_arch() -> tuple[str, str]:
    sys_name = platform.system().lower()
    if sys_name.startswith("win"):
        os_key = "windows"
    elif sys_name == "darwin":
        os_key = "darwin"
    else:
        os_key = "linux"

    mach = platform.machine().lower()
    if mach in ("x86_64", "amd64"):
        arch_key = "amd64"
    elif mach in ("aarch64", "arm64"):
        arch_key = "arm64"
    elif mach.startswith("arm"):
        arch_key = "arm"
    else:
        arch_key = "amd64"
    return os_key, arch_key


def resolve_binary(provider: str, custom_path: str = "") -> str | None:
    if custom_path:
        p = Path(custom_path).expanduser()
        if p.is_file():
            return str(p)
        found_custom = shutil.which(custom_path)
        if found_custom:
            return found_custom

    exe_suffix = ".exe" if os.name == "nt" else ""
    bin_name = "cloudflared" if provider == "cloudflared" else "frpc"
    local_bin = BIN_DIR / f"{bin_name}{exe_suffix}"
    if local_bin.is_file():
        return str(local_bin)

    return shutil.which(bin_name)


def _download_file(url: str, dest: Path, timeout: int = 120) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        with dest.open("wb") as fh:
            shutil.copyfileobj(resp, fh)


def _make_executable(path: Path) -> None:
    if os.name == "nt":
        return
    try:
        mode = path.stat().st_mode
        path.chmod(mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    except OSError:
        pass


def _latest_frp_version() -> str:
    url = "https://api.github.com/repos/fatedier/frp/releases/latest"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            tag = str(data.get("tag_name") or "").lstrip("v").strip()
            if tag:
                return tag
    except Exception:
        pass
    return DEFAULT_FRP_FALLBACK_VERSION


def install_binary(provider: str) -> str:
    """Download official cloudflared or frpc binary into data/bin/."""
    if provider not in ("cloudflared", "frpc"):
        raise ValueError(f"不支持的穿透组件: {provider}")

    os_key, arch_key = _platform_arch()
    exe_suffix = ".exe" if os_key == "windows" else ""
    BIN_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix=f"xboard_{provider}_") as td:
        tmp_dir = Path(td)

        if provider == "cloudflared":
            target = BIN_DIR / f"cloudflared{exe_suffix}"
            if os_key == "windows":
                asset = "cloudflared-windows-amd64.exe"
                url = f"https://github.com/cloudflare/cloudflared/releases/latest/download/{asset}"
                dl = tmp_dir / asset
                _download_file(url, dl)
                shutil.move(str(dl), str(target))
            elif os_key == "darwin":
                asset = f"cloudflared-darwin-{arch_key}.tgz"
                url = f"https://github.com/cloudflare/cloudflared/releases/latest/download/{asset}"
                dl = tmp_dir / asset
                _download_file(url, dl)
                with tarfile.open(dl, "r:gz") as tf:
                    member = next(
                        (m for m in tf.getmembers() if m.isfile() and Path(m.name).name == "cloudflared"),
                        None,
                    )
                    if not member:
                        raise RuntimeError("压缩包中未找到 cloudflared 二进制文件")
                    src = tf.extractfile(member)
                    if not src:
                        raise RuntimeError("解压 cloudflared 失败")
                    target.write_bytes(src.read())
            else:
                asset = f"cloudflared-linux-{arch_key}"
                url = f"https://github.com/cloudflare/cloudflared/releases/latest/download/{asset}"
                dl = tmp_dir / asset
                _download_file(url, dl)
                shutil.move(str(dl), str(target))
            _make_executable(target)
            return str(target)

        # frpc
        ver = _latest_frp_version()
        target = BIN_DIR / f"frpc{exe_suffix}"
        ext = "zip" if os_key == "windows" else "tar.gz"
        asset = f"frp_{ver}_{os_key}_{arch_key}.{ext}"
        url = f"https://github.com/fatedier/frp/releases/download/v{ver}/{asset}"
        dl = tmp_dir / asset
        _download_file(url, dl)

        wanted_name = f"frpc{exe_suffix}"
        if ext == "zip":
            with zipfile.ZipFile(dl, "r") as zf:
                match = next((n for n in zf.namelist() if Path(n).name == wanted_name), None)
                if not match:
                    raise RuntimeError("压缩包中未找到 frpc.exe")
                target.write_bytes(zf.read(match))
        else:
            with tarfile.open(dl, "r:gz") as tf:
                member = next(
                    (m for m in tf.getmembers() if m.isfile() and Path(m.name).name == wanted_name),
                    None,
                )
                if not member:
                    raise RuntimeError("压缩包中未找到 frpc")
                src = tf.extractfile(member)
                if not src:
                    raise RuntimeError("解压 frpc 失败")
                target.write_bytes(src.read())
        _make_executable(target)
        return str(target)


class TunnelManager:
    """Thread-safe subprocess lifecycle manager for cloudflared and frpc."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._proc: subprocess.Popen[str] | None = None
        self._status: str = "stopped"   # stopped | starting | running | error
        self._active_provider: str | None = None
        self._public_url: str = ""
        self._error: str = ""
        self._started_at: float | None = None
        self._logs: collections.deque[str] = collections.deque(maxlen=100)
        self._installing: dict[str, bool] = {"cloudflared": False, "frpc": False}
        self._stopping = False

    def _append_log(self, line: str) -> None:
        clean = sanitize_log_line(line)
        if clean:
            self._logs.append(clean)

    def _build_command(self, cfg: dict[str, Any]) -> tuple[list[str], str]:
        provider = cfg["provider"]
        local_port = int(cfg.get("local_port") or _default_local_port())

        if provider == "cloudflared":
            binary = resolve_binary("cloudflared", cfg.get("cf_binary_path", ""))
            if not binary:
                raise FileNotFoundError("未找到 cloudflared，请先点击「一键安装」或配置可执行路径")
            protocol = cfg.get("cf_protocol") or "http2"
            mode = cfg.get("cf_mode") or "quick"

            if mode == "named":
                token = str(cfg.get("cf_token") or "").strip()
                if not token:
                    raise ValueError("固定域名模式需要先填写 Cloudflare Tunnel Token")
                cmd = [binary, "tunnel", "--no-autoupdate"]
                if protocol in ("http2", "quic"):
                    cmd.extend(["--protocol", protocol])
                cmd.extend(["run", "--token", token])
                return cmd, normalize_public_url(cfg.get("cf_public_url", ""))

            # Quick tunnel (zero-account temporary trycloudflare.com URL)
            cmd = [binary, "tunnel", "--no-autoupdate"]
            if protocol in ("http2", "quic"):
                cmd.extend(["--protocol", protocol])
            cmd.extend(["--url", f"http://127.0.0.1:{local_port}"])
            return cmd, ""

        # frpc
        binary = resolve_binary("frpc", cfg.get("frp_binary_path", ""))
        if not binary:
            raise FileNotFoundError("未找到 frpc，请先点击「一键安装」或配置可执行路径")

        if cfg.get("frp_mode") == "toml":
            raw = str(cfg.get("frp_raw_toml") or "").strip()
            if not raw:
                raise ValueError("TOML 模式请先粘贴 frpc.toml 配置内容")
            toml_path = CUSTOM_FRPC_TOML
            toml_path.write_text(raw + "\n", "utf-8")
        else:
            toml_content = build_frpc_toml(cfg)
            toml_path = GENERATED_FRPC_TOML
            toml_path.write_text(toml_content, "utf-8")

        try:
            os.chmod(toml_path, 0o600)
        except OSError:
            pass
        return [binary, "-c", str(toml_path)], infer_frp_public_url(cfg)

    def start(self, patch: dict[str, Any] | None = None) -> dict[str, Any]:
        with self._lock:
            if patch:
                cfg = save_tunnel_config(patch)
            else:
                cfg = load_tunnel_config()

            if self._proc and self._proc.poll() is None:
                self.stop()

            cmd, initial_url = self._build_command(cfg)
            self._logs.clear()
            self._error = ""
            self._public_url = initial_url
            self._active_provider = cfg["provider"]
            self._status = "starting"
            self._started_at = time.time()
            self._stopping = False

            creationflags = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW
            try:
                proc = subprocess.Popen(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    stdin=subprocess.DEVNULL,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                    creationflags=creationflags,
                )
            except Exception as exc:
                self._status = "error"
                self._error = f"启动穿透进程失败: {exc}"
                raise RuntimeError(self._error) from exc

            self._proc = proc
            self._append_log(f"[xboard] 已启动 {cfg['provider']} (PID {proc.pid})")

            t = threading.Thread(
                target=self._watch_process,
                args=(proc, cfg["provider"], cfg.get("cf_mode", "quick")),
                daemon=True,
                name=f"xboard-tunnel-{cfg['provider']}",
            )
            t.start()
            return self.status()

    def _watch_process(
        self,
        proc: subprocess.Popen[str],
        provider: str,
        cf_mode: str,
    ) -> None:
        assert proc.stdout is not None
        try:
            for raw_line in proc.stdout:
                clean = sanitize_log_line(raw_line)
                with self._lock:
                    if self._proc is not proc:
                        return
                    if clean:
                        self._logs.append(clean)

                    if provider == "cloudflared":
                        m = TRYCLOUDFLARE_RE.search(clean)
                        if m:
                            # Record assigned quick URL, but wait for actual edge registration before marking running!
                            self._public_url = m.group(0).rstrip("/")
                        elif (
                            "Registered tunnel connection" in clean
                            or ("Connection" in clean and "registered" in clean.lower())
                        ):
                            self._status = "running"
                            self._error = ""
                        elif (
                            "Unable to establish connection with Cloudflare edge" in clean
                            or "TLS handshake with edge error" in clean
                            or "failed to dial" in clean.lower()
                        ):
                            if self._status != "running":
                                self._error = (
                                    "无法连接到 Cloudflare 边缘节点（TLS 握手中断）："
                                    "国内直连 7844 端口常受网络干扰，可尝试切换协议（quic / auto）、"
                                    "开启本机 TUN 代理，或改用 FRP (frpc) 连接自有 VPS"
                                )
                    elif provider == "frpc":
                        low = clean.lower()
                        if "start proxy success" in low or "login to server success" in low:
                            self._status = "running"
                            self._error = ""
                        elif "login to server failed" in low or "connect to server error" in low:
                            if self._status != "running":
                                self._error = f"连接 FRP 服务端失败：{clean}"
        finally:
            code = proc.wait()
            with self._lock:
                if self._proc is not proc:
                    return
                self._proc = None
                if self._stopping:
                    self._status = "stopped"
                    self._stopping = False
                else:
                    self._status = "error"
                    tail = self._logs[-1] if self._logs else f"退出码 {code}"
                    self._error = f"穿透进程已退出 (code={code}): {tail}"

    def stop(self) -> dict[str, Any]:
        with self._lock:
            proc = self._proc
            self._stopping = True
            if proc and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        pass
                except OSError:
                    pass
            self._proc = None
            self._status = "stopped"
            self._error = ""
            self._started_at = None
            self._stopping = False
            self._append_log("[xboard] 穿透服务已停止")
            return self.status()

    def install(self, provider: str) -> dict[str, Any]:
        if provider not in ("cloudflared", "frpc"):
            raise ValueError(f"不支持的穿透组件: {provider}")
        with self._lock:
            if self._installing.get(provider):
                raise RuntimeError(f"{provider} 正在下载安装中，请稍候")
            self._installing[provider] = True
        try:
            path = install_binary(provider)
            with self._lock:
                self._append_log(f"[xboard] 已安装 {provider}: {path}")
            return {"ok": True, "provider": provider, "path": path, "status": self.status()}
        finally:
            with self._lock:
                self._installing[provider] = False

    def auto_start_if_enabled(self) -> None:
        cfg = load_tunnel_config()
        if not cfg.get("auto_start"):
            return
        try:
            self.start()
        except Exception as exc:
            with self._lock:
                self._status = "error"
                self._error = str(exc)

    def status(self) -> dict[str, Any]:
        with self._lock:
            cfg = load_tunnel_config()
            running_proc = self._proc is not None and self._proc.poll() is None
            if not running_proc and self._status in ("running", "starting"):
                self._status = "stopped"
            local_port = int(cfg.get("local_port") or _default_local_port())
            uptime = (
                max(0, int(time.time() - self._started_at))
                if running_proc and self._started_at
                else 0
            )
            cf_bin = resolve_binary("cloudflared", cfg.get("cf_binary_path", ""))
            frp_bin = resolve_binary("frpc", cfg.get("frp_binary_path", ""))
            return {
                "status": self._status,
                "active_provider": self._active_provider if running_proc else None,
                "pid": self._proc.pid if running_proc and self._proc else None,
                "uptime_sec": uptime,
                "public_url": self._public_url if running_proc else (
                    normalize_public_url(cfg.get("cf_public_url", ""))
                    if cfg["provider"] == "cloudflared" and cfg["cf_mode"] == "named"
                    else infer_frp_public_url(cfg) if cfg["provider"] == "frpc" else ""
                ),
                "error": self._error,
                "logs": list(self._logs)[-40:],
                "lan_urls": detect_lan_urls(local_port),
                "binaries": {
                    "cloudflared": {
                        "installed": bool(cf_bin),
                        "path": cf_bin or "",
                        "installing": self._installing["cloudflared"],
                    },
                    "frpc": {
                        "installed": bool(frp_bin),
                        "path": frp_bin or "",
                        "installing": self._installing["frpc"],
                    },
                },
                "config": mask_tunnel_config(cfg),
            }


manager = TunnelManager()
atexit.register(manager.stop)
