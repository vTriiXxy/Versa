"""
Pruebas Unitarias para Downloader
© 2025 - 2026 Cristopher Macaya (vTriiXxy) • Todos los derechos reservados | Licencia MIT
"""
import os
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock
from downloader import (
    start_download,
    get_download_path,
    setup_download_directories,
    check_ffmpeg,
    progress_hook,
    progress_bars,
)

class TestDownloader(unittest.TestCase):

    def tearDown(self):
        # Limpia las barras de progreso entre tests
        progress_bars.clear()

    def test_get_download_path_audio(self):
        expected = Path.home() / "Downloads" / "Downloads MP3"
        self.assertEqual(get_download_path('audio'), expected)

    def test_get_download_path_video(self):
        expected = Path.home() / "Downloads" / "Downloads MP4"
        self.assertEqual(get_download_path('video'), expected)

    @patch('os.makedirs')
    def test_setup_download_directories_success(self, mock_makedirs):
        result = setup_download_directories()
        self.assertTrue(result)
        self.assertEqual(mock_makedirs.call_count, 2)

    @patch('os.makedirs', side_effect=OSError("Permission denied"))
    def test_setup_download_directories_failure(self, mock_makedirs):
        result = setup_download_directories()
        self.assertFalse(result)

    @patch('shutil.which', return_value='/usr/bin/ffmpeg')
    def test_check_ffmpeg_found(self, mock_which):
        self.assertTrue(check_ffmpeg())

    @patch('shutil.which', return_value=None)
    def test_check_ffmpeg_not_found(self, mock_which):
        self.assertFalse(check_ffmpeg())

    def test_progress_hook_flow(self):
        # 1. Simula estado 'downloading'
        d_downloading = {
            'status': 'downloading',
            'filename': 'test_video.mp4',
            'total_bytes': 1000,
            'downloaded_bytes': 200,
        }
        progress_hook(d_downloading)
        self.assertIn('test_video.mp4', progress_bars)

        # 2. Actualización de bytes
        d_downloading['downloaded_bytes'] = 600
        progress_hook(d_downloading)
        self.assertEqual(progress_bars['test_video.mp4'].n, 600)

        # 3. Simula estado 'finished'
        d_finished = {
            'status': 'finished',
            'filename': 'test_video.mp4',
        }
        progress_hook(d_finished)
        self.assertNotIn('test_video.mp4', progress_bars)

    def test_progress_hook_error(self):
        d_downloading = {
            'status': 'downloading',
            'filename': 'error_video.mp4',
            'total_bytes': 1000,
            'downloaded_bytes': 100,
        }
        progress_hook(d_downloading)
        self.assertIn('error_video.mp4', progress_bars)

        d_error = {
            'status': 'error',
            'filename': 'error_video.mp4',
        }
        progress_hook(d_error)
        self.assertNotIn('error_video.mp4', progress_bars)

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_video_success(self, mock_youtube_dl):
        # Arrange
        mock_ydl_instance = MagicMock()
        mock_youtube_dl.return_value.__enter__.return_value = mock_ydl_instance
        
        # Act
        result = start_download('fake_video_url', 'video')

        # Assert
        self.assertTrue(result)
        call_args, _ = mock_youtube_dl.call_args
        opts = call_args[0]
        self.assertIn('cookies_from_browser', opts)
        self.assertEqual(opts['cookies_from_browser'], ('chrome',))
        self.assertTrue(opts.get('noplaylist'))
        self.assertEqual(opts.get('extractor_args', {}).get('youtube', {}).get('player_client'), ['android', 'web'])
        mock_ydl_instance.download.assert_called_once_with(['fake_video_url'])

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_audio_success(self, mock_youtube_dl):
        # Arrange
        mock_ydl_instance = MagicMock()
        mock_youtube_dl.return_value.__enter__.return_value = mock_ydl_instance

        # Act
        result = start_download('fake_audio_url', 'audio')

        # Assert
        self.assertTrue(result)
        call_args, _ = mock_youtube_dl.call_args
        opts = call_args[0]
        self.assertIn('cookies_from_browser', opts)
        self.assertEqual(opts['cookies_from_browser'], ('chrome',))
        self.assertTrue(opts.get('noplaylist'))
        self.assertEqual(opts.get('extractor_args', {}).get('youtube', {}).get('player_client'), ['android', 'web'])
        mock_ydl_instance.download.assert_called_once_with(['fake_audio_url'])

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_download_error(self, mock_youtube_dl):
        # Arrange
        from yt_dlp.utils import DownloadError
        mock_ydl_instance = MagicMock()
        mock_ydl_instance.download.side_effect = DownloadError("Video unavailable: Private video")
        mock_youtube_dl.return_value.__enter__.return_value = mock_ydl_instance

        # Act
        result = start_download('fake_url_error', 'video')

        # Assert
        self.assertFalse(result)
        mock_youtube_dl.assert_called_once()
        mock_ydl_instance.download.assert_called_once_with(['fake_url_error'])

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_cookie_fallback_success(self, mock_youtube_dl):
        # Arrange: el primer intento con cookies falla por error de cookie, el segundo sin cookies triunfa
        from yt_dlp.utils import DownloadError
        mock_fail_instance = MagicMock()
        mock_fail_instance.download.side_effect = DownloadError("Could not find chrome cookies")

        mock_ok_instance = MagicMock()

        mock_youtube_dl.side_effect = [
            MagicMock(__enter__=MagicMock(return_value=mock_fail_instance)),
            MagicMock(__enter__=MagicMock(return_value=mock_ok_instance)),
        ]

        # Act
        result = start_download('http://example.com/video', 'video')

        # Assert
        self.assertTrue(result)
        self.assertEqual(mock_youtube_dl.call_count, 2)
        second_call_opts = mock_youtube_dl.call_args_list[1][0][0]
        self.assertNotIn('cookies_from_browser', second_call_opts)
        mock_ok_instance.download.assert_called_once_with(['http://example.com/video'])

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_403_fallback_success(self, mock_youtube_dl):
        # Arrange: el primer intento falla con HTTP Error 403, el segundo con cliente fallback triunfa
        from yt_dlp.utils import DownloadError
        mock_fail_instance = MagicMock()
        mock_fail_instance.download.side_effect = DownloadError("unable to download video data: HTTP Error 403: Forbidden")

        mock_ok_instance = MagicMock()

        mock_youtube_dl.side_effect = [
            MagicMock(__enter__=MagicMock(return_value=mock_fail_instance)),
            MagicMock(__enter__=MagicMock(return_value=mock_ok_instance)),
        ]

        # Act
        result = start_download('http://example.com/video403', 'video')

        # Assert
        self.assertTrue(result)
        self.assertEqual(mock_youtube_dl.call_count, 2)
        second_call_opts = mock_youtube_dl.call_args_list[1][0][0]
        self.assertEqual(second_call_opts['extractor_args']['youtube']['player_client'], ['android'])
        mock_ok_instance.download.assert_called_once_with(['http://example.com/video403'])

    @patch('downloader.yt_dlp.YoutubeDL')
    def test_start_download_keyboard_interrupt(self, mock_youtube_dl):
        # Arrange
        mock_ydl_instance = MagicMock()
        mock_ydl_instance.download.side_effect = KeyboardInterrupt
        mock_youtube_dl.return_value.__enter__.return_value = mock_ydl_instance

        # Act
        result = start_download('http://example.com/video_interrupt', 'video')

        # Assert
        self.assertFalse(result)

if __name__ == '__main__':
    unittest.main()
