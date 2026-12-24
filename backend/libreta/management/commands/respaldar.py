"""Copia de seguridad de la base de datos SQLite.

Uso:  python backend/manage.py respaldar
Guarda la copia en backend/backups/milibreta-AAAAMMDD-HHMMSS.sqlite3
"""
import sqlite3
from datetime import datetime
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Guarda una copia de seguridad de la base de datos en backend/backups/'

    def handle(self, *args, **options):
        source_path = Path(settings.DATABASES['default']['NAME'])
        if not source_path.exists():
            self.stderr.write(self.style.ERROR(f'No existe la base de datos: {source_path}'))
            return

        backups_dir = Path(settings.BASE_DIR) / 'backups'
        backups_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
        target_path = backups_dir / f'milibreta-{stamp}.sqlite3'

        # La API de backup de SQLite copia de forma consistente aunque el
        # servidor esté escribiendo en ese momento.
        source = sqlite3.connect(str(source_path))
        target = sqlite3.connect(str(target_path))
        try:
            source.backup(target)
        finally:
            target.close()
            source.close()

        self.stdout.write(self.style.SUCCESS(f'Copia guardada en {target_path}'))
