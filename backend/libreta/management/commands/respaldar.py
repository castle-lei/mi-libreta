"""Copia de seguridad de la base de datos PostgreSQL con las herramientas de Django.

Uso:  python backend/manage.py respaldar
Guarda la copia en backend/backups/milibreta-AAAAMMDD-HHMMSS.json
"""
from datetime import datetime
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Guarda una copia de seguridad de la base de datos en backend/backups/'

    def handle(self, *args, **options):
        backups_dir = Path(settings.BASE_DIR) / 'backups'
        backups_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
        target_path = backups_dir / f'milibreta-{stamp}.json'

        with target_path.open('w', encoding='utf-8') as fh:
            call_command(
                'dumpdata',
                'libreta',
                '--indent',
                '2',
                stdout=fh,
            )

        self.stdout.write(self.style.SUCCESS(f'Copia guardada en {target_path}'))
