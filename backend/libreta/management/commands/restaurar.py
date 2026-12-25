"""Restaura una copia JSON creada con `respaldar`.

Uso:  python backend/manage.py restaurar backend/backups/milibreta-AAAAMMDD-HHMMSS.json
Borra los datos actuales y carga los de la copia.
"""
from pathlib import Path

from django.apps import apps
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.core.management.color import no_style
from django.db import connection


class Command(BaseCommand):
    help = 'Restaura una copia JSON creada con respaldar (sustituye los datos actuales)'

    def add_arguments(self, parser):
        parser.add_argument('archivo', type=str, help='Copia JSON en backend/backups/')

    def handle(self, *args, **options):
        source = Path(options['archivo']).expanduser().resolve()
        if not source.is_file():
            raise CommandError(f'No existe el archivo de copia: {source}')

        call_command('flush', interactive=False, verbosity=0)
        call_command('loaddata', str(source), verbosity=1)

        # En PostgreSQL hay que poner al día los contadores de los ids.
        models = apps.get_app_config('libreta').get_models()
        with connection.cursor() as cursor:
            for sql in connection.ops.sequence_reset_sql(no_style(), models):
                cursor.execute(sql)

        self.stdout.write(self.style.SUCCESS(f'Copia restaurada desde {source}'))
