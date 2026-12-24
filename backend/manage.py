#!/usr/bin/env python
"""Utilidad de línea de comandos de Django para Mi Libreta."""
import os
import sys


def main() -> None:
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'milibreta.settings')
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:  # pragma: no cover
        raise ImportError(
            'No se encuentra Django. Activa el entorno virtual e instala las dependencias: '
            'pip install -r backend/requirements.txt'
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == '__main__':
    main()
