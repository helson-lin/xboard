"""Unit tests for Phase 1 & Phase 2 reliability and performance optimizations."""
import json
import os
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from core import config as core_config, db, downloader, jobs, ratelimit, storage


class RateLimiterTests(unittest.TestCase):
    def test_bucketed_keys_are_isolated(self):
        limiter = ratelimit.SlidingWindowLimiter()
        ip = "203.0.113.10"
        for _ in range(15):
            ok, _ = limiter.allow(f"media:{ip}", 600, 60.0)
            self.assertTrue(ok)
        ok, retry = limiter.allow(f"download:{ip}", 10, 60.0)
        self.assertTrue(ok)
        self.assertEqual(retry, 0)

    def test_max_keys_evicts_excess_entries(self):
        limiter = ratelimit.SlidingWindowLimiter(max_keys=5)
        for i in range(12):
            ok, _ = limiter.allow(f"public:10.0.0.{i}", 10, 60.0)
            self.assertTrue(ok)
        self.assertLessEqual(len(limiter._hits), 5)


class JobAndSettingsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.conn = sqlite3.connect(":memory:", check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(db.SCHEMA)
        self.patches = [
            patch.object(db, "get_conn", return_value=self.conn),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.conn.close()
        self.temp.cleanup()

    def test_enqueue_existing_does_not_duplicate_jobs(self):
        db.create_job("job-1", "https://x.com/user/status/123456", "123456")
        db.update_job("job-1", status="running")
        self.assertEqual(db.requeue_stale_jobs(), 1)
        runner = jobs.JobRunner()
        with patch.object(runner, "executor") as mock_exec:
            runner.enqueue_existing("job-1", "https://x.com/user/status/123456")
            mock_exec.return_value.submit.assert_called_once()
        count = self.conn.execute("SELECT COUNT(*) FROM jobs").fetchone()[0]
        self.assertEqual(count, 1)

    def test_submit_deduplicates_active_tweet(self):
        runner = jobs.JobRunner()
        with patch.object(runner, "executor") as mock_exec:
            first = runner.submit("https://x.com/user/status/998877")
            second = runner.submit("https://x.com/other/status/998877?s=20")
            self.assertEqual(first, second)
            mock_exec.return_value.submit.assert_called_once()

    def test_save_settings_maps_concurrency_and_preserves_zero_height(self):
        settings_path = self.root / "settings.json"
        with patch.object(core_config, "SETTINGS_PATH", settings_path):
            saved = core_config.save_settings({"concurrency": 4, "max_height": 0, "auto_tag": False})
            self.assertEqual(saved["concurrent_downloads"], 4)
            self.assertEqual(saved["max_height"], 0)
            self.assertFalse(saved["auto_tag"])
            loaded = core_config.load_settings()
            self.assertEqual(loaded["concurrent_downloads"], 4)
            self.assertEqual(loaded["max_height"], 0)

    def test_download_video_respects_zero_max_height(self):
        captured = {}

        class FakeYDL:
            def __init__(self, opts):
                captured["format"] = opts["format"]

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def extract_info(self, url, download=True):
                video_file = Path(captured["dest_dir"]) / "video.mp4"
                video_file.write_bytes(b"mp4")
                return {
                    "id": "1",
                    "width": 1920,
                    "height": 1080,
                    "duration": 10,
                    "requested_downloads": [{"filepath": str(video_file)}],
                }

        with patch("yt_dlp.YoutubeDL", FakeYDL), patch.object(downloader, "MEDIA_DIR", self.root):
            dest = self.root / "post1"
            captured["dest_dir"] = dest
            downloader.download_video({"url": "https://x.com/u/status/1"}, dest, {"max_height": 0})
            self.assertEqual(captured["format"], "bestvideo+bestaudio/best")

            downloader.download_video({"url": "https://x.com/u/status/1"}, dest, {"max_height": 720})
            self.assertIn("height<=?720", captured["format"])

            downloader.download_video({"url": "https://x.com/u/status/1"}, dest, {})
            self.assertIn("height<=?1080", captured["format"])


class StorageCacheAndAppTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.import_dir = tempfile.TemporaryDirectory()
        with (patch.object(db, "DB_PATH", Path(cls.import_dir.name) / "import.db"),
              patch.object(db, "_local", threading.local()),
              patch.object(core_config, "STATIC_DIR", Path(cls.import_dir.name)),
              patch.dict(os.environ, {"XBOARD_PASSWORD": "test-only-password", "XBOARD_API_TOKEN": "test-only-token"})):
            import app
            cls.app = app
            db.get_conn().close()

    @classmethod
    def tearDownClass(cls):
        cls.import_dir.cleanup()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.conn = sqlite3.connect(":memory:", check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(db.SCHEMA)
        storage.clear_url_cache()
        self.app.PUBLIC_CACHE.clear()

    def tearDown(self):
        storage.clear_url_cache()
        self.conn.close()
        self.temp.cleanup()

    def test_presigned_url_is_cached_per_client(self):
        calls = {"count": 0}

        class CountingR2:
            def generate_presigned_url(self, operation, Params, ExpiresIn):
                calls["count"] += 1
                return f"https://r2.example/{Params['Key']}?n={calls['count']}"

        cfg = {"backend": "r2", "prefix": "test", "bucket": "bkt", "url_ttl": 3600}
        with patch.object(storage, "config", return_value=cfg), patch.object(storage, "client", return_value=CountingR2()):
            first = storage.url("r2://test/posts/1/photo.jpg")
            second = storage.url("r2://test/posts/1/photo.jpg")
            self.assertEqual(first, second)
            self.assertEqual(calls["count"], 1)

    def test_config_is_cached_by_file_stat(self):
        cfg_file = self.root / "storage.json"
        cfg_file.write_text(json.dumps({"backend": "local", "prefix": "a"}), "utf-8")
        orig_read_text = Path.read_text
        calls = {"count": 0}

        def counting_read_text(path_self, *args, **kwargs):
            calls["count"] += 1
            return orig_read_text(path_self, *args, **kwargs)

        with patch.dict(os.environ, {"XBOARD_STORAGE_CONFIG": str(cfg_file)}):
            with patch.object(Path, "read_text", counting_read_text):
                c1 = storage.config()
                c2 = storage.config()
                self.assertEqual(c1["prefix"], "a")
                self.assertEqual(c2["prefix"], "a")
                self.assertEqual(calls["count"], 1)

    def test_query_posts_stats_and_cache_invalidation(self):
        with patch.object(db, "get_conn", return_value=self.conn), patch.object(self.app, "MEDIA_DIR", self.root):
            self.conn.execute(
                "INSERT INTO posts (id, url, text, status, media_kind, added_at, created_at) "
                "VALUES ('p1', 'https://x.com/u/status/1', 'hello', 'ready', 'image', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
            )
            self.conn.execute(
                "INSERT INTO media (post_id, kind, path, filesize, position) VALUES ('p1', 'image', 'p1/1.jpg', 1234, 0)"
            )
            self.conn.commit()

            by_new = self.app._query_posts(sort="new")
            by_size = self.app._query_posts(sort="size")
            self.assertEqual(by_new["items"][0]["total_size"], 1234)
            self.assertEqual(by_new["items"][0]["size_bytes"], 1234)
            self.assertEqual(by_size["items"][0]["total_size"], 1234)

            st = self.app.stats()
            self.assertEqual(st["posts"], 1)
            self.assertEqual(st["ready"], 1)
            self.assertEqual(st["images"], 1)
            self.assertEqual(st["size"], 1234)

            self.app.public_list_posts(sort="new", limit=60, offset=0)
            self.assertIsNotNone(self.app.PUBLIC_CACHE.get("list:None:None:None:None:new:60:0"))
            self.app.create_tag({"name": "新标签"})
            self.assertIsNone(self.app.PUBLIC_CACHE.get("list:None:None:None:None:new:60:0"))

            self.app.public_list_posts(sort="new", limit=60, offset=0)
            self.app.retag_post("p1")
            self.assertIsNone(self.app.PUBLIC_CACHE.get("list:None:None:None:None:new:60:0"))

            self.app.public_list_posts(sort="new", limit=60, offset=0)
            self.app.delete_post("p1", delete_files=False)
            self.assertIsNone(self.app.PUBLIC_CACHE.get("list:None:None:None:None:new:60:0"))


if __name__ == "__main__":
    unittest.main()
