import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from core import db, jobs


class TagCountsTests(unittest.TestCase):
    def test_new_unused_tag_remains_visible_and_counts_used_tags(self):
        with sqlite3.connect(':memory:') as conn:
            conn.row_factory = sqlite3.Row
            conn.executescript(db.SCHEMA)
            with patch.object(db, 'get_conn', return_value=conn):
                empty = db.ensure_tag('自定义', 'manual', '#c084fc')
                used = db.ensure_tag('已使用', 'manual')
                conn.execute("INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)", ('post-1', used))
                rows = {row['id']: row for row in db.tag_counts()}
                self.assertEqual(rows[empty]['count'], 0)
                self.assertEqual(rows[empty]['color'], '#c084fc')
                self.assertEqual(rows[used]['count'], 1)

    def test_manual_edit_replaces_auto_tags_and_can_clear_all(self):
        with sqlite3.connect(':memory:') as conn:
            conn.row_factory = sqlite3.Row
            conn.executescript(db.SCHEMA)
            with patch.object(db, 'get_conn', return_value=conn):
                db.set_post_tags('post-1', [('自动', 1.0)], source='auto')
                db.set_post_tags('post-1', [('自定义', 1.0)], source='manual', replace_all=True)
                self.assertEqual(db.post_tag_names('post-1'), ['自定义'])
                db.set_post_tags('post-1', [], source='manual', replace_all=True)
                self.assertEqual(db.post_tag_names('post-1'), [])


class JobAutoTagOverrideTests(unittest.TestCase):
    def test_explicit_false_auto_tag_skips_tagging_even_when_global_enabled(self):
        with tempfile.TemporaryDirectory() as tmp:
            media_dir = Path(tmp) / 'media'
            meta = {
                'url': 'https://x.com/i/status/123456',
                'text': 'sample text',
                'lang': 'en',
                'created_at': '2026-01-01T00:00:00Z',
                'favorite_count': 0,
                'reply_count': 0,
                'author_name': 'Alice',
                'author_handle': 'alice',
                'author_avatar': None,
                'author_verified': False,
                'duration': None,
                'media': [],
            }
            with (
                patch.object(jobs, 'MEDIA_DIR', media_dir),
                patch.object(jobs, 'load_settings', return_value={'auto_tag': True}),
                patch.object(jobs.storage, 'enabled', return_value=False),
                patch.object(jobs.downloader, 'parse_tweet_id', return_value='123456'),
                patch.object(jobs.downloader, 'fetch_tweet_meta', return_value=meta),
                patch.object(jobs.downloader, 'best_video_url', return_value=(None, None)),
                patch.object(jobs.downloader, 'image_urls', return_value=[]),
                patch.object(jobs.downloader, 'download_poster', return_value=None),
                patch.object(jobs.db, 'update_job'),
                patch.object(jobs.db, 'upsert_post'),
                patch.object(jobs.db, 'replace_media'),
                patch.object(jobs, 'apply_auto_tags') as mock_tag,
            ):
                runner = jobs.JobRunner()
                runner._run('job-1', 'https://x.com/alice/status/123456', auto_tag=False)
                mock_tag.assert_not_called()
