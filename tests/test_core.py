"""
Pruebas unitarias para la capa de dominio `downloader_app.core` y `downloader_app.config`.
"""
import os
from pathlib import Path
import threading
import unittest
from unittest.mock import MagicMock, patch

from yt_dlp.utils import DownloadError, PostProcessingError

from downloader_app.config import AppConfig
from downloader_app.core import (
    DownloadOptions,
    ProgressEvent,
    VideoInfo,
    build_audio_format_selector,
    build_video_format_selector,
    build_ydl_opts,
    can_embed_thumbnail,
    clear_info_cache,
    clear_system_caches,
    detect_js_runtimes,
    download_media,
    fetch_video_info,
    find_ffmpeg,
    get_download_path,
    get_system_downloads_dir,
    is_pure_playlist_url,
    validate_audio_format,
    validate_audio_quality,
    validate_cookie_browser,
    validate_url,
    validate_video_quality,
)
import downloader_app.core.engine as engine_mod


class TestCoreAndConfig(unittest.TestCase):

    def test_app_config_from_env(self):
        env = {
            "DOWNLOADER_HOST": "0.0.0.0",
            "DOWNLOADER_PORT": "9090",
            "DOWNLOADER_MAX_WORKERS": "4",
            "DOWNLOADER_COOKIES": "firefox",
            "DOWNLOADER_CORS_ORIGINS": "http://localhost:3000, http://localhost:5173",
        }
        with patch.dict(os.environ, env, clear=False):
            cfg = AppConfig.from_env()
        self.assertEqual(cfg.host, "0.0.0.0")
        self.assertEqual(cfg.port, 9090)
        self.assertEqual(cfg.max_workers, 4)
        self.assertEqual(cfg.cookie_browser, "firefox")
        self.assertEqual(cfg.cors_origins, ("http://localhost:3000", "http://localhost:5173"))

    @patch('downloader_app.core.system._get_windows_downloads_dir', return_value=Path(r'D:\01_Usuario\Descargas'))
    def test_get_system_downloads_dir_windows_relocated(self, _mock_win):
        self.assertEqual(get_system_downloads_dir(), Path(r'D:\01_Usuario\Descargas'))
        self.assertEqual(get_download_path('video'), Path(r'D:\01_Usuario\Descargas') / 'Downloads MP4')
        self.assertEqual(get_download_path('audio'), Path(r'D:\01_Usuario\Descargas') / 'Downloads MP3')

    @patch('downloader_app.core.system._get_xdg_downloads_dir', return_value=None)
    @patch('downloader_app.core.system._get_windows_downloads_dir', return_value=None)
    def test_get_system_downloads_dir_fallback_home(self, _mock_win, _mock_xdg):
        self.assertEqual(get_system_downloads_dir(), Path.home() / 'Downloads')

    def test_validators_and_selectors(self):
        self.assertEqual(validate_video_quality(' 1080P '), '1080p')
        self.assertEqual(validate_audio_quality('320kbps'), '320')
        self.assertEqual(validate_audio_format('.M4A'), 'm4a')
        self.assertEqual(validate_cookie_browser('CHROME'), 'chrome')

        with self.assertRaises(ValueError):
            validate_video_quality('500p')
        with self.assertRaises(ValueError):
            validate_audio_quality('999')
        with self.assertRaises(ValueError):
            validate_audio_format('aac')
        with self.assertRaises(ValueError):
            validate_cookie_browser('safari_ios')

        for stage in (0, 1, 2):
            self.assertIn('height<=720', build_video_format_selector('720p', stage=stage))

    def test_can_embed_thumbnail(self):
        self.assertTrue(can_embed_thumbnail('mp3'))
        self.assertTrue(can_embed_thumbnail('m4a'))
        self.assertFalse(can_embed_thumbnail('wav'))
        with patch.object(engine_mod.ytdlp_deps, 'mutagen', None):
            self.assertFalse(can_embed_thumbnail('opus'))
        with patch.object(engine_mod.ytdlp_deps, 'mutagen', object()):
            self.assertTrue(can_embed_thumbnail('opus'))

    @patch('downloader_app.core.system._find_windows_ffmpeg', return_value=r'C:\WinGet\ffmpeg\bin\ffmpeg.exe')
    @patch('downloader_app.core.system.shutil.which', return_value=None)
    def test_find_ffmpeg_winget_fallback(self, _mock_which, _mock_win):
        self.assertEqual(find_ffmpeg(), r'C:\WinGet\ffmpeg\bin\ffmpeg.exe')

    @patch('downloader_app.core.system.shutil.which', side_effect=lambda n: f'/usr/bin/{n}' if n in ('node', 'qjs') else None)
    def test_detect_js_runtimes(self, _mock_which):
        self.assertEqual(detect_js_runtimes(), {
            'node': {'path': '/usr/bin/node'},
            'quickjs': {'path': '/usr/bin/qjs'},
        })

    @patch('downloader_app.core.engine.detect_js_runtimes', return_value={'node': {'path': r'C:\nodejs\node.exe'}})
    @patch('downloader_app.core.engine.find_ffmpeg', return_value=r'C:\WinGet\ffmpeg\bin\ffmpeg.exe')
    @patch('downloader_app.core.engine.shutil.which', return_value=None)
    def test_build_ydl_opts_postprocessors(self, _mock_which, _mock_ff, _mock_js):
        a_opts = build_ydl_opts('audio', Path('D:/Out'), audio_quality='320', audio_format='mp3')
        self.assertTrue(a_opts['writethumbnail'])
        self.assertEqual(a_opts['concurrent_fragment_downloads'], 6)
        self.assertEqual(a_opts['http_chunk_size'], 10 * 1024 * 1024)
        self.assertEqual(a_opts['postprocessor_args'], {'ffmpeg': ['-threads', '0']})
        self.assertEqual(
            [p['key'] for p in a_opts['postprocessors']],
            ['FFmpegExtractAudio', 'FFmpegMetadata', 'EmbedThumbnail'],
        )

        m4a_opts = build_ydl_opts('audio', Path('D:/Out'), audio_format='m4a', force_ipv4=True)
        self.assertIn('ext=m4a', m4a_opts['format'])
        self.assertEqual(m4a_opts['source_address'], '0.0.0.0')
        self.assertIn('acodec=opus', build_audio_format_selector('opus'))

    def test_validate_url_and_playlist_detection(self):
        ok, clean = validate_url("  https://www.youtube.com/watch?v=dQw4w9WgXcQ  ")
        self.assertTrue(ok)
        self.assertEqual(clean, "https://www.youtube.com/watch?v=dQw4w9WgXcQ")

        pl = "https://www.youtube.com/playlist?list=PLxyz"
        self.assertTrue(is_pure_playlist_url(pl))
        self.assertFalse(validate_url(pl, allow_playlist=False)[0])
        self.assertTrue(validate_url(pl, allow_playlist=True)[0])

    @patch('downloader_app.core.engine.yt_dlp.YoutubeDL')
    def test_fetch_video_info(self, mock_ydl_cls):
        mock_ydl = MagicMock()
        mock_ydl.extract_info.return_value = {
            'title': 'Video Prueba',
            'uploader': 'Canal',
            'duration': 3661,
            'webpage_url': 'https://www.youtube.com/watch?v=test',
            'thumbnail': 'https://i.ytimg.com/vi/test/hqdefault.jpg',
            'formats': [{'height': 1080, 'vcodec': 'avc1'}, {'height': 720, 'vcodec': 'vp9'}],
        }
        mock_ydl_cls.return_value.__enter__.return_value = mock_ydl

        info = fetch_video_info('https://www.youtube.com/watch?v=test')
        self.assertIsInstance(info, VideoInfo)
        self.assertEqual(info.duration_formatted, '1:01:01')
        self.assertEqual(info.available_heights, (1080, 720))

        # Segunda llamada a otra URL y luego repetida verifica caché TTL sin volver a llamar a YoutubeDL
        clear_info_cache()
        fetch_video_info('https://www.youtube.com/watch?v=cached_test')
        calls_after_first = mock_ydl.extract_info.call_count
        cached_hit = fetch_video_info('https://www.youtube.com/watch?v=cached_test')
        self.assertEqual(cached_hit.title, 'Video Prueba')
        self.assertEqual(mock_ydl.extract_info.call_count, calls_after_first)
        clear_info_cache()

    @patch('downloader_app.core.engine.os.makedirs')
    @patch('downloader_app.core.engine.yt_dlp.YoutubeDL')
    def test_download_media_progress_callbacks_and_cancellation(self, mock_ydl_cls, _mock_mkdir):
        events: list[ProgressEvent] = []

        def fake_dl(_urls):
            hook = mock_ydl_cls.call_args[0][0]['progress_hooks'][0]
            hook({
                'status': 'downloading',
                'filename': 'D:/Out/clip.mp4',
                'downloaded_bytes': 250,
                'total_bytes': 1000,
                'info_dict': {'title': 'Clip Real', 'thumbnail': 'https://img/1.jpg'},
            })
            hook({'status': 'finished', 'filename': 'D:/Out/clip.mp4'})

        mock_ydl = MagicMock()
        mock_ydl.download.side_effect = fake_dl
        mock_ydl_cls.return_value.__enter__.return_value = mock_ydl

        res = download_media(
            'https://www.youtube.com/watch?v=clip1',
            options=DownloadOptions(mode='video', video_quality='1080p'),
            on_progress=events.append,
        )
        self.assertTrue(res.success)
        self.assertEqual(res.title, 'Clip Real')
        self.assertEqual(events[0].percent, 25.0)
        self.assertEqual(events[1].percent, 100.0)

        # Throttling de bursts rápidos en _make_engine_progress_hook (preservando 1er evento y finished)
        clear_system_caches()
        burst_events: list[ProgressEvent] = []
        hook_fn = engine_mod._make_engine_progress_hook(
            burst_events.append,
            None,
            None,
            {'title': None, 'thumbnail': None, 'filename': None},
            throttle_seconds=0.5,
        )
        hook_fn({'status': 'downloading', 'filename': 'a.mp4', 'downloaded_bytes': 10, 'total_bytes': 100})
        hook_fn({'status': 'downloading', 'filename': 'a.mp4', 'downloaded_bytes': 20, 'total_bytes': 100})
        hook_fn({'status': 'downloading', 'filename': 'a.mp4', 'downloaded_bytes': 30, 'total_bytes': 100})
        hook_fn({'status': 'finished', 'filename': 'a.mp4'})
        self.assertEqual([e.percent for e in burst_events], [10.0, 100.0])

        # Cancelación mediante threading.Event
        cancel_ev = threading.Event()
        cancel_ev.set()
        cancelled_res = download_media('https://www.youtube.com/watch?v=clip2', cancel_event=cancel_ev)
        self.assertFalse(cancelled_res.success)
        self.assertTrue(cancelled_res.cancelled)

    @patch('downloader_app.core.engine.os.makedirs')
    @patch('downloader_app.core.engine.yt_dlp.YoutubeDL')
    def test_download_media_cascading_fallbacks_and_errors(self, mock_ydl_cls, _mock_mkdir):
        fail_fmt = MagicMock()
        fail_fmt.download.side_effect = DownloadError("Requested format is not available")
        fail_403 = MagicMock()
        fail_403.download.side_effect = DownloadError("HTTP Error 403: Forbidden")
        ok_inst = MagicMock()

        mock_ydl_cls.side_effect = [
            MagicMock(__enter__=MagicMock(return_value=fail_fmt)),
            MagicMock(__enter__=MagicMock(return_value=fail_403)),
            MagicMock(__enter__=MagicMock(return_value=ok_inst)),
        ]
        res = download_media('https://example.com/v', options=DownloadOptions(video_quality='720p'))
        self.assertTrue(res.success)
        self.assertEqual(mock_ydl_cls.call_count, 3)

        pp_fail = MagicMock()
        pp_fail.download.side_effect = PostProcessingError("ffmpeg missing")
        mock_ydl_cls.side_effect = None
        mock_ydl_cls.return_value.__enter__.return_value = pp_fail
        res_pp = download_media('https://example.com/a', options=DownloadOptions(mode='audio'))
        self.assertFalse(res_pp.success)


if __name__ == '__main__':
    unittest.main()
