"""Unit tests for built-in tunnel manager (Cloudflare Tunnel + FRP) and API."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from core import tunnel


class TunnelHelpersTest(unittest.TestCase):
    def test_sanitize_log_line_masks_tokens_and_ansi(self):
        raw = "\x1b[32mcloudflared tunnel run --token eyJhbGciOiJIUzI1NiJ9.secret\x1b[0m\n"
        self.assertEqual(
            tunnel.sanitize_log_line(raw),
            "cloudflared tunnel run --token ***",
        )
        toml_line = 'auth.token = "super-secret-frp-token"'
        self.assertEqual(
            tunnel.sanitize_log_line(toml_line),
            'auth.token = "***"',
        )

    def test_trycloudflare_url_regex(self):
        line = "2026-12-26T08:00:00Z INF |  https://quiet-river-42.trycloudflare.com  |"
        m = tunnel.TRYCLOUDFLARE_RE.search(line)
        self.assertIsNotNone(m)
        assert m is not None
        self.assertEqual(m.group(0), "https://quiet-river-42.trycloudflare.com")

    def test_quick_tunnel_stays_starting_until_edge_registered(self):
        mgr = tunnel.TunnelManager()

        class _FakeProc:
            def __init__(self, lines):
                self.pid = 4321
                self.stdout = iter(lines)
                self._done = False

            def poll(self):
                return 0 if self._done else None

            def wait(self, timeout=None):
                self._done = True
                return 0

        # 1. URL printed, then TLS EOF -> must NOT report running and must surface error
        proc1 = _FakeProc([
            "INF | https://demo-test-123.trycloudflare.com |\n",
            'ERR Unable to establish connection with Cloudflare edge error="TLS handshake with edge error: EOF"\n',
        ])
        mgr._proc = proc1  # type: ignore[assignment]
        mgr._status = "starting"
        mgr._stopping = True  # prevent exit overwrite so we can inspect mid-state error
        mgr._watch_process(proc1, "cloudflared", "quick")  # type: ignore[arg-type]
        self.assertEqual(mgr._public_url, "https://demo-test-123.trycloudflare.com")
        self.assertIn("Cloudflare", mgr._error)

        # 2. URL printed, then Registered tunnel connection -> transitions to running cleanly
        proc2 = _FakeProc([
            "INF | https://live-ok-456.trycloudflare.com |\n",
            "INF Registered tunnel connection connIndex=0\n",
        ])
        mgr._proc = proc2  # type: ignore[assignment]
        mgr._status = "starting"
        mgr._error = ""
        mgr._stopping = False

        # Intercept wait() to assert status right after registration before process exits
        observed = {}

        def _capture_wait(timeout=None):
            observed["status"] = mgr._status
            observed["error"] = mgr._error
            observed["url"] = mgr._public_url
            proc2._done = True
            return 0

        proc2.wait = _capture_wait  # type: ignore[method-assign]
        mgr._watch_process(proc2, "cloudflared", "quick")  # type: ignore[arg-type]
        self.assertEqual(observed["status"], "running")
        self.assertEqual(observed["error"], "")
        self.assertEqual(observed["url"], "https://live-ok-456.trycloudflare.com")

    def test_build_frpc_toml_http_and_tcp(self):
        http_toml = tunnel.build_frpc_toml({
            "local_port": 8765,
            "frp_server_addr": "vps.example.com",
            "frp_server_port": 7000,
            "frp_auth_token": "tok123",
            "frp_proxy_name": "xboard-main",
            "frp_proxy_type": "http",
            "frp_custom_domain": "x.example.com",
        })
        self.assertIn('serverAddr = "vps.example.com"', http_toml)
        self.assertIn("serverPort = 7000", http_toml)
        self.assertIn('auth.token = "tok123"', http_toml)
        self.assertIn('type = "http"', http_toml)
        self.assertIn("localPort = 8765", http_toml)
        self.assertIn('customDomains = ["x.example.com"]', http_toml)

        tcp_toml = tunnel.build_frpc_toml({
            "local_port": 8765,
            "frp_server_addr": "1.2.3.4",
            "frp_server_port": 7000,
            "frp_proxy_type": "tcp",
            "frp_remote_port": 18765,
        })
        self.assertIn('type = "tcp"', tcp_toml)
        self.assertIn("remotePort = 18765", tcp_toml)
        self.assertNotIn("auth.token", tcp_toml)

    def test_build_frpc_toml_validation(self):
        with self.assertRaises(ValueError):
            tunnel.build_frpc_toml({"frp_server_addr": ""})
        with self.assertRaises(ValueError):
            tunnel.build_frpc_toml({
                "frp_server_addr": "1.2.3.4",
                "frp_proxy_type": "http",
                "frp_custom_domain": "",
            })
        with self.assertRaises(ValueError):
            tunnel.build_frpc_toml({
                "frp_server_addr": "1.2.3.4",
                "frp_proxy_type": "tcp",
                "frp_remote_port": 0,
            })

    def test_infer_frp_public_url(self):
        self.assertEqual(
            tunnel.infer_frp_public_url({
                "frp_public_url": "xboard.my.dev/",
                "frp_proxy_type": "tcp",
            }),
            "https://xboard.my.dev",
        )
        self.assertEqual(
            tunnel.infer_frp_public_url({
                "frp_proxy_type": "https",
                "frp_custom_domain": "img.my.dev",
            }),
            "https://img.my.dev",
        )
        self.assertEqual(
            tunnel.infer_frp_public_url({
                "frp_proxy_type": "tcp",
                "frp_server_addr": "1.2.3.4",
                "frp_remote_port": 18765,
            }),
            "http://1.2.3.4:18765",
        )

    def test_save_and_mask_tunnel_config_preserves_secret(self):
        with tempfile.TemporaryDirectory() as td:
            cfg_path = Path(td) / "tunnel.json"
            with mock.patch.object(tunnel, "TUNNEL_CONFIG_PATH", cfg_path):
                saved = tunnel.save_tunnel_config({
                    "provider": "cloudflared",
                    "cf_mode": "named",
                    "cf_token": "real-cf-secret",
                    "cf_public_url": "https://xb.example.com",
                    "frp_auth_token": "real-frp-secret",
                })
                self.assertEqual(saved["cf_token"], "real-cf-secret")
                masked = tunnel.mask_tunnel_config(saved)
                self.assertEqual(masked["cf_token"], "***")
                self.assertEqual(masked["frp_auth_token"], "***")
                self.assertTrue(masked["has_cf_token"])
                self.assertTrue(masked["has_frp_token"])

                # Updating another field while sending "***" must preserve secrets
                saved2 = tunnel.save_tunnel_config({
                    "cf_token": "***",
                    "frp_auth_token": "***",
                    "auto_start": True,
                })
                self.assertEqual(saved2["cf_token"], "real-cf-secret")
                self.assertEqual(saved2["frp_auth_token"], "real-frp-secret")
                self.assertTrue(saved2["auto_start"])


if __name__ == "__main__":
    unittest.main()
