"""
Modelos de datos de Mi Libreta.

- Account: padre/madre o hijo/hija. El `uid` (p_... / c_...) es el id público que
  usa la app; `id` es solo el autoincremental interno de la base de datos.
- Task: una tarea. Los tiempos se guardan en milisegundos UTC (created_at,
  requested_at, timer_started_at, completed_at, updated_at) y los días como texto
  YYYY-MM-DD en la zona horaria configurada (MI_LIBRETA_TZ).
  Las tareas sin reloj pasan por `pending_confirm`: el hijo avisa de que ya la
  hizo y el padre/madre lo confirma antes de darla por hecha.
"""
from django.db import models


class Account(models.Model):
    ROLE_PARENT = 'parent'
    ROLE_CHILD = 'child'
    ROLE_CHOICES = [(ROLE_PARENT, 'Padre/Madre'), (ROLE_CHILD, 'Hijo/Hija')]

    id = models.BigAutoField(primary_key=True)
    uid = models.CharField(max_length=40, unique=True)
    role = models.CharField(max_length=10, choices=ROLE_CHOICES)
    label = models.CharField(max_length=10)          # Papá / Mamá / Hijo / Hija
    name = models.CharField(max_length=30)
    gmail = models.CharField(max_length=254, unique=True)
    pin_hash = models.CharField(max_length=64, null=True, blank=True)
    parent = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='children',
    )
    created_at = models.BigIntegerField()             # ms UTC

    class Meta:
        indexes = [
            models.Index(fields=['parent', 'role']),
        ]

    def __str__(self) -> str:
        return f'{self.label} {self.name} <{self.gmail}>'


class Task(models.Model):
    TIMER_IDLE = 'idle'
    TIMER_RUNNING = 'running'
    TIMER_PAUSED = 'paused'
    TIMER_CHOICES = [(TIMER_IDLE, 'Sin empezar'), (TIMER_RUNNING, 'En curso'), (TIMER_PAUSED, 'En pausa')]

    id = models.BigAutoField(primary_key=True)
    uid = models.CharField(max_length=40, unique=True)
    child = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='tasks')
    parent = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='created_tasks')
    title = models.CharField(max_length=90)
    base_minutes = models.PositiveIntegerField(null=True, blank=True)   # None = sin reloj
    created_at = models.BigIntegerField()
    start_day = models.CharField(max_length=10)
    current_day = models.CharField(max_length=10)
    days_pending = models.PositiveIntegerField(default=1)
    done_seconds = models.FloatField(default=0.0)
    timer_state = models.CharField(max_length=10, choices=TIMER_CHOICES, default=TIMER_IDLE)
    timer_started_at = models.BigIntegerField(null=True, blank=True)
    completed = models.BooleanField(default=False)
    completed_at = models.BigIntegerField(null=True, blank=True)
    completed_day = models.CharField(max_length=10, null=True, blank=True)
    # Tareas sin reloj: el hijo/hija avisa de que ya la hizo y el padre/madre confirma.
    pending_confirm = models.BooleanField(default=False)
    requested_at = models.BigIntegerField(null=True, blank=True)
    updated_at = models.BigIntegerField()

    class Meta:
        indexes = [
            models.Index(fields=['child', 'completed', 'completed_day']),
            models.Index(fields=['parent', 'completed', 'completed_day']),
            models.Index(fields=['completed', 'current_day']),
        ]

    def __str__(self) -> str:
        return self.title
