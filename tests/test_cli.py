"""
Pruebas unitarias para la capa CLI (`downloader_app.cli.main` y `downloader.py`).
"""
import io
from pathlib import Path
import unittest
from unittest.mock import patch

from downloader_app.cli.main import (
    check_ffmpeg,
    main,
    parse_args,
    progress_bars,
    progress_hook,
    setup_download_directories,
    show_url_info,
)
from downloader_app.core.models import VideoInfo


class TestCLI(unittest.TestCase):

    def setUp(self):
        self._stdout = patch('sys.stdout', new_callable=io.StringIO)
        self._stderr = patch('sys.stderr', new_callable=io.StringIO)
        self._stdout.start()
        self._stderr.start()

    def tearDown(self):
        progress_bars.clear()
        self._stderr.stop()
        self._stdout.stop()

    def test_parse_args_web_and_download_flags(self):
        web_args = parse_args(['--web', '--host', '0.0.0.0', '--port', '9000', '--no-browser'])
        self.assertTrue(web_args.web)
        self.assertEqual(web_args.host, '0.0.0.0')
        self.assertEqual(web_args.port, 9000)
        self.assertTrue(web_args.no_browser)

        dl_args = parse_args(['https://youtu.be/abc', '-m', 'audio', '-q', '320', '--audio-format', 'm4a'])
        self.assertEqual(dl_args.mode, 'audio')
        self.assertEqual(dl_args.quality, '320')
        self.assertEqual(dl_args.audio_format, 'm4a')

    @patch('downloader_app.cli.main.launch_web_server', return_value=0)
    def test_main_delegates_to_web_server(self, mock_launch):
        code = main(['--web', '--port', '8080', '--no-browser'])
        self.assertEqual(code, 0)
        mock_launch.assert_called_once_with(
            host=None,
            port=8080,
            output_dir=None,
            cookie_browser='auto',
            open_browser=False,
        )

    @patch('downloader_app.cli.main.check_ffmpeg', return_value=True)
    @patch('downloader_app.cli.main.start_download', return_value=True)
    def test_main_cli_download_and_validation_errors(self, mock_start, _mock_ff):
        self.assertEqual(main(['https://youtu.be/abc', '-m', 'video', '-q', '720p']), 0)
        mock_start.assert_called_once()
        self.assertEqual(mock_start.call_args.kwargs['video_quality'], '720p')

        self.assertEqual(main(['https://youtu.be/abc', '-m', 'video', '-q', '320']), 2)
        self.assertEqual(main(['--info']), 2)

    @patch('downloader_app.cli.main.fetch_video_info')
    def test_show_url_info_and_cli_info(self, mock_fetch):
        mock_fetch.return_value = VideoInfo(
            title='Demo',
            uploader='Autor',
            duration=90,
            webpage_url='https://youtu.be/demo',
            available_heights=(1080, 720),
        )
        self.assertEqual(main(['https://youtu.be/demo', '--info']), 0)
        self.assertTrue(show_url_info('https://youtu.be/demo'))

    @patch('downloader_app.cli.main.os.makedirs')
    @patch('downloader_app.cli.main.find_ffmpeg', return_value='/usr/bin/ffmpeg')
    def test_setup_directories_and_ffmpeg_check(self, _mock_ff, mock_mkdir):
        self.assertTrue(check_ffmpeg())
        self.assertTrue(setup_download_directories(base_dir=Path('D:/Out')))
        mock_mkdir.assert_called_once_with(Path('D:/Out'), exist_ok=True)

    def test_progress_hook_lifecycle(self):
        progress_hook({
            'status': 'downloading',
            'filename': 'video.mp4',
            'total_bytes': 1000,
            'downloaded_bytes': 400,
        })
        self.assertEqual(progress_bars['video.mp4'].n, 400)
        progress_hook({'status': 'finished', 'filename': 'video.mp4'})
        self.assertNotIn('video.mp4', progress_bars)

    @patch('downloader_app.cli.main.clear_screen')
    @patch('downloader_app.cli.main.setup_download_directories', return_value=True)
    @patch('downloader_app.cli.main.check_ffmpeg', return_value=True)
    @patch('downloader_app.cli.main.start_download', return_value=True)
    @patch('builtins.input', side_effect=[
        '',
        '1', '4', 'https://youtu.be/v1', '',
        'q',
    ])
    def test_interactive_flow(self, _in, mock_start, _ff, _dirs, _cls):
        self.assertEqual(main([]), 0)
        self.assertEqual(mock_start.call_args.kwargs['video_quality'], '1080p')


if __name__ == '__main__':
    unittest.main()
