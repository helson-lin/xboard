"""Path-picking and metadata fallback regressions for the download flow."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from core import downloader, jobs, storage


class PickDownloadedFileTests(unittest.TestCase):
    def test_empty_reported_paths_fall_back_to_the_real_file(self):
        """Path("") 是 "."，曾经被当成下载结果，导致 relative_to 崩掉。"""
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            video = dest / "video.mp4"
            video.write_bytes(b"x")
            info = {"_filename": "", "requested_downloads": [{"filepath": ""}]}

            got = downloader._pick_downloaded_file(info, dest)

            self.assertEqual(got, video.resolve())

    def test_reported_file_wins(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            video = dest / "video.mp4"
            video.write_bytes(b"x")
            info = {"requested_downloads": [{"filepath": str(video)}]}

            self.assertEqual(downloader._pick_downloaded_file(info, dest), video.resolve())

    def test_directory_is_not_a_media_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            (dest / "video.mp4").mkdir()
            info = {"requested_downloads": [{"filepath": str(dest / "video.mp4")}]}

            self.assertIsNone(downloader._pick_downloaded_file(info, dest))

    def test_missing_file_returns_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertIsNone(downloader._pick_downloaded_file({}, Path(tmp)))

    def test_outside_media_dir_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(downloader.DownloadError):
                downloader._media_relative(Path(tmp) / "video.mp4")

    def test_media_relative_uses_posix_slashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = Path(tmp) / "media"
            target = media_dir / "123" / "image_1.jpg"
            target.parent.mkdir(parents=True)
            target.write_bytes(b"img")
            with patch.object(downloader, "MEDIA_DIR", media_dir):
                rel = downloader._media_relative(target)
                self.assertEqual(rel, "123/image_1.jpg")
                self.assertNotIn("\\", rel)


class MetadataAndFallbackTests(unittest.TestCase):
    def test_parse_fxtwitter_payload_photos_and_video(self):
        payload = {
            "tweet": {
                "text": "hello design",
                "lang": "en",
                "created_timestamp": 1700000000,
                "likes": 12,
                "replies": 3,
                "author": {
                    "name": "Alice",
                    "screen_name": "alice",
                    "avatar_url": "https://pbs.twimg.com/profile_images/1/a.jpg",
                    "verification": {"verified": True},
                },
                "media": {
                    "all": [
                        {
                            "type": "photo",
                            "url": "https://pbs.twimg.com/media/abc.jpg?name=orig",
                            "width": 1200,
                            "height": 800,
                        },
                        {
                            "type": "video",
                            "url": "https://video.twimg.com/vid/1280x720/hi.mp4",
                            "thumbnail_url": "https://pbs.twimg.com/thumb/1.jpg",
                            "duration": 12.345,
                            "width": 1280,
                            "height": 720,
                            "variants": [
                                {
                                    "content_type": "video/mp4",
                                    "bitrate": 500000,
                                    "url": "https://video.twimg.com/vid/640x360/lo.mp4",
                                },
                                {
                                    "content_type": "video/mp4",
                                    "bitrate": 2000000,
                                    "url": "https://video.twimg.com/vid/1280x720/hi.mp4",
                                },
                            ],
                        },
                    ]
                },
            }
        }
        meta = downloader._parse_fxtwitter_payload("12345", payload)
        self.assertIsNotNone(meta)
        self.assertEqual(meta["author_handle"], "alice")
        self.assertTrue(meta["author_verified"])
        self.assertEqual(meta["created_at"], "2023-11-14T22:13:20Z")
        self.assertEqual(meta["duration"], 12.35)
        self.assertEqual(meta["poster_url"], "https://pbs.twimg.com/thumb/1.jpg")
        self.assertEqual(len(meta["media"]), 2)
        self.assertEqual(meta["media"][0]["kind"], "image")
        self.assertEqual(meta["media"][1]["url"], "https://video.twimg.com/vid/1280x720/hi.mp4")

    def test_parse_vxtwitter_payload(self):
        payload = {
            "text": "vx post",
            "lang": "en",
            "date_epoch": 1700000000,
            "likes": 5,
            "replies": 1,
            "user_name": "Bob",
            "user_screen_name": "bob",
            "user_profile_image_url": "https://pbs.twimg.com/profile_images/2/b.jpg",
            "media_extended": [
                {
                    "type": "image",
                    "url": "https://pbs.twimg.com/media/xyz.jpg",
                    "size": {"width": 800, "height": 600},
                },
                {
                    "type": "video",
                    "url": "https://video.twimg.com/vid/v.mp4",
                    "thumbnail_url": "https://pbs.twimg.com/thumb/2.jpg",
                    "duration_millis": 8500,
                    "size": {"width": 1280, "height": 720},
                },
            ],
        }
        meta = downloader._parse_vxtwitter_payload("67890", payload)
        self.assertIsNotNone(meta)
        self.assertEqual(meta["author_handle"], "bob")
        self.assertEqual(meta["created_at"], "2023-11-14T22:13:20Z")
        self.assertEqual(meta["duration"], 8.5)
        self.assertEqual(meta["poster_url"], "https://pbs.twimg.com/thumb/2.jpg")
        self.assertEqual(len(meta["media"]), 2)

    def test_fetch_tweet_meta_falls_back_to_vxtwitter(self):
        sentinel = {"id": "111", "url": "https://x.com/i/status/111", "media": []}
        with (
            patch.object(downloader, "_fetch_fxtwitter_meta", return_value=None) as fx,
            patch.object(downloader, "_fetch_vxtwitter_meta", return_value=sentinel) as vx,
            patch.object(downloader, "_fetch_syndication_meta", return_value=None) as synd,
        ):
            self.assertEqual(downloader.fetch_tweet_meta("111"), sentinel)
            fx.assert_called_once_with("111")
            vx.assert_called_once_with("111")
            synd.assert_not_called()

    def test_storage_url_normalizes_backslashes(self):
        self.assertEqual(
            storage.url("123\\video.mp4"),
            "/media/123/video.mp4",
        )

    def test_job_runner_falls_back_to_direct_video_download(self):
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = Path(tmp) / "media"
            meta = {
                "id": "99999",
                "url": "https://x.com/i/status/99999",
                "text": "video post",
                "lang": "en",
                "created_at": "2026-01-01T00:00:00Z",
                "favorite_count": 0,
                "reply_count": 0,
                "author_name": "Alice",
                "author_handle": "alice",
                "author_avatar": None,
                "author_verified": False,
                "duration": 10.0,
                "poster_url": None,
                "media": [
                    {
                        "kind": "video",
                        "url": "https://video.twimg.com/vid/1280x720/a.mp4",
                    }
                ],
            }
            direct_item = {
                "kind": "video",
                "path": "99999/video.mp4",
                "mime": "video/mp4",
                "width": 1280,
                "height": 720,
                "duration": 10.0,
                "filesize": 1234,
            }
            with (
                patch.object(jobs, "MEDIA_DIR", media_dir),
                patch.object(jobs, "load_settings", return_value={"auto_tag": False}),
                patch.object(jobs.storage, "enabled", return_value=False),
                patch.object(jobs.downloader, "parse_tweet_id", return_value="99999"),
                patch.object(jobs.downloader, "fetch_tweet_meta", return_value=meta),
                patch.object(
                    jobs.downloader,
                    "download_video",
                    side_effect=downloader.DownloadError("yt-dlp failed"),
                ),
                patch.object(
                    jobs.downloader,
                    "download_video_direct",
                    return_value=direct_item,
                ) as mock_direct,
                patch.object(jobs.downloader, "download_poster", return_value=None),
                patch.object(jobs.db, "update_job") as mock_update,
                patch.object(jobs.db, "upsert_post"),
                patch.object(jobs.db, "replace_media") as mock_replace,
            ):
                jobs.JobRunner()._run("job-fallback", "https://x.com/alice/status/99999")
                mock_direct.assert_called_once()
                mock_replace.assert_called_once_with("99999", [direct_item])
                final_call = mock_update.call_args_list[-1]
                self.assertEqual(final_call.kwargs.get("status"), "done")


if __name__ == "__main__":
    unittest.main()
