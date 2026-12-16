"""
Capa de servicios y orquestación de tareas en segundo plano.
"""
from downloader_app.services.job_manager import DownloadJob, JobManager

__all__ = ["DownloadJob", "JobManager"]
