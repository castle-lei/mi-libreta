"""
Lógica de Mi Libreta (cuentas, tareas, temporizadores y arrastre de un día a otro).

Es el mismo contrato que usa el frontend: una acción por petición, respuesta
JSON con `ok`, `now` y los datos.
"""
from __future__ import annotations

import hashlib
import hmac
import math
import re
import time
import uuid
from datetime import date, datetime, timedelta, timezone as dt_timezone
from typing import Any, Callable

from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import Account, Task

GMAIL_RE = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
PIN_RE = re.compile(r'^[0-9]{4}$')

Payload = dict[str, Any]


class ApiError(Exception):
    """Error de negocio con código y mensaje en español para el usuario."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


# ───────────────────────────── Reloj y fechas ─────────────────────────────

def now_ms() -> int:
    return int(time.time() * 1000)


def day_of(ms: int | float) -> str:
    """Día local (YYYY-MM-DD) de una marca de tiempo en ms, en la zona configurada."""
    tz = timezone.get_current_timezone()
    dt = datetime.fromtimestamp(ms / 1000, tz=dt_timezone.utc)
    return timezone.localtime(dt, tz).date().isoformat()


def add_days(day: str, n: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=n)).isoformat()


def diff_days(day_from: str, day_to: str) -> int:
    return (date.fromisoformat(day_to) - date.fromisoformat(day_from)).days


def round3(n: float) -> float:
    """Redondeo a 3 decimales (igual que Math.round(n * 1000) / 1000 en JS)."""
    return math.floor(n * 1000 + 0.5) / 1000


# ───────────────────────────── Utilidades de entrada ─────────────────────────────

def uid(prefix: str) -> str:
    return f'{prefix}_{uuid.uuid4().hex[:14]}'


def normalize_gmail(v: Any) -> str:
    return v.strip().lower() if isinstance(v, str) else ''


def require_gmail(v: Any) -> str:
    gmail = normalize_gmail(v)
    if not GMAIL_RE.match(gmail):
        raise ApiError('INVALID', 'Escribe un Gmail válido (ejemplo: nombre@gmail.com).')
    return gmail


def require_text(v: Any, max_len: int, empty_msg: str) -> str:
    s = re.sub(r'\s+', ' ', v.strip()) if isinstance(v, str) else ''
    if not s:
        raise ApiError('INVALID', empty_msg)
    if len(s) > max_len:
        raise ApiError('INVALID', f'Como máximo {max_len} caracteres.')
    return s


def parse_minutes(v: Any) -> int | None:
    if v is None or v == '':
        return None
    if isinstance(v, bool):
        raise ApiError('INVALID', 'La duración debe ser de 1 a 720 minutos (12 horas como máximo).')
    try:
        n = float(v)
    except (TypeError, ValueError):
        raise ApiError('INVALID', 'La duración debe ser de 1 a 720 minutos (12 horas como máximo).')
    if not math.isfinite(n) or n != int(n) or n < 1 or n > 720:
        raise ApiError('INVALID', 'La duración debe ser de 1 a 720 minutos (12 horas como máximo).')
    return int(n)


def hash_pin(gmail: str, pin: str) -> str:
    return hashlib.sha256(f'mi-libreta|{gmail}|{pin}'.encode('utf-8')).hexdigest()


# ───────────────────────────── Serialización ─────────────────────────────

def public_account(a: Account) -> dict[str, Any]:
    """Lo que se envía al navegador: nunca incluye el hash de la clave."""
    return {
        'id': a.uid,
        'role': a.role,
        'label': a.label,
        'name': a.name,
        'gmail': a.gmail,
        'parentId': a.parent.uid if a.parent_id else None,
        'hasPin': bool(a.pin_hash),
        'createdAt': a.created_at,
    }


def serialize_task(t: Task) -> dict[str, Any]:
    return {
        'id': t.uid,
        'childId': t.child.uid,
        'parentId': t.parent.uid,
        'title': t.title,
        'baseMinutes': t.base_minutes,
        'createdAt': t.created_at,
        'startDay': t.start_day,
        'currentDay': t.current_day,
        'daysPending': t.days_pending,
        'doneSeconds': t.done_seconds,
        'timerState': t.timer_state,
        'timerStartedAt': t.timer_started_at,
        'completed': t.completed,
        'completedAt': t.completed_at,
        'completedDay': t.completed_day,
        'pendingConfirm': t.pending_confirm,
        'requestedAt': t.requested_at,
        'updatedAt': t.updated_at,
    }


# ───────────────────────────── Reglas de negocio ─────────────────────────────

def target_seconds(task: Task) -> int:
    """Segundos objetivo: minutos base × días pendientes (crece cada día que pasa)."""
    if task.base_minutes is None:
        return 0
    return task.base_minutes * 60 * task.days_pending


def get_account(account_uid: Any, msg: str | None = None) -> Account:
    acc = (
        Account.objects.select_related('parent').filter(uid=account_uid).first()
        if isinstance(account_uid, str) and account_uid
        else None
    )
    if acc is None:
        raise ApiError('NOT_FOUND', msg or 'Tu cuenta ya no existe. Vuelve a entrar.')
    return acc


def find_task(task_uid: Any) -> Task | None:
    if not isinstance(task_uid, str) or not task_uid:
        return None
    return Task.objects.select_related('child', 'parent').filter(uid=task_uid).first()


def gmail_exists(gmail: str) -> bool:
    return Account.objects.filter(gmail=gmail).exists()


def complete_task(task: Task, at: int | float) -> None:
    at_int = int(round(at))
    task.done_seconds = float(target_seconds(task))
    task.timer_state = Task.TIMER_PAUSED if task.base_minutes is not None else Task.TIMER_IDLE
    task.timer_started_at = None
    task.completed = True
    task.completed_at = at_int
    task.completed_day = day_of(at_int)
    task.pending_confirm = False
    task.requested_at = None
    task.updated_at = at_int


def process_tasks(now: int, today: str) -> None:
    """
    Puesta al día: completa los temporizadores que ya llegaron a cero y arrastra
    al día de hoy las tareas pendientes de días anteriores (sumando días al
    objetivo). El reloj no corre de madrugada: si cruza la medianoche se guarda
    lo avanzado y se pausa.
    """
    for t in Task.objects.filter(completed=False).iterator():
        # 1) ¿El temporizador en marcha ya debería haber terminado?
        if t.base_minutes is not None and t.timer_state == Task.TIMER_RUNNING and t.timer_started_at is not None:
            target = target_seconds(t)
            end_at = t.timer_started_at + max(0.0, target - t.done_seconds) * 1000
            if now >= end_at:
                complete_task(t, end_at)
                t.save()
                continue

        # 2) ¿Se quedó pendiente de un día anterior? Se arrastra a hoy.
        if t.current_day < today:
            diff = diff_days(t.current_day, today)
            if diff > 0:
                if t.base_minutes is not None and t.timer_state == Task.TIMER_RUNNING and t.timer_started_at is not None:
                    elapsed = max(0.0, (now - t.timer_started_at) / 1000)
                    t.done_seconds = round3(t.done_seconds + elapsed)
                    t.timer_state = Task.TIMER_PAUSED
                    t.timer_started_at = None
                t.days_pending += diff
                t.current_day = today
                # Un aviso de "ya la hice" que no se confirmó ese día caduca.
                t.pending_confirm = False
                t.requested_at = None
                t.updated_at = now
                t.save()


def summarize(child: Account, tasks: list[Task], today: str) -> dict[str, Any]:
    pending_count = 0
    pending_confirm_count = 0
    done_today_count = 0
    running_ends_at: float | None = None

    for t in tasks:
        if t.child_id != child.pk:
            continue
        if t.completed:
            if t.completed_day == today:
                done_today_count += 1
            continue
        if t.current_day > today:  # programada para otro día
            continue
        pending_count += 1
        if t.pending_confirm:
            pending_confirm_count += 1
        if t.base_minutes is not None and t.timer_state == Task.TIMER_RUNNING and t.timer_started_at is not None:
            end = t.timer_started_at + max(0.0, target_seconds(t) - t.done_seconds) * 1000
            if running_ends_at is None or end < running_ends_at:
                running_ends_at = end

    return {
        'id': child.uid,
        'name': child.name,
        'label': child.label,
        'gmail': child.gmail,
        'pendingCount': pending_count,
        'pendingConfirmCount': pending_confirm_count,
        'doneTodayCount': done_today_count,
        'runningEndsAt': int(running_ends_at) if running_ends_at is not None else None,
    }


# ───────────────────────────── Acciones ─────────────────────────────

def action_login(p: Payload, now: int, today: str) -> dict[str, Any]:
    gmail = normalize_gmail(p.get('gmail'))
    if not GMAIL_RE.match(gmail):
        raise ApiError('INVALID', 'Escribe tu Gmail para entrar.')
    expected = p.get('role') if p.get('role') in ('parent', 'child') else None
    acc = Account.objects.select_related('parent').filter(gmail=gmail).first()
    if acc is None:
        if expected == 'child':
            raise ApiError('NOT_FOUND', 'No encuentro ese Gmail. Pide a tu padre o madre que añada tu Gmail primero.')
        raise ApiError('NOT_FOUND', 'No encuentro ese Gmail. Si aún no tienes cuenta, créala con «Crear cuenta».')
    if expected and acc.role != expected:
        if expected == 'child':
            raise ApiError('WRONG_ROLE', 'Ese Gmail es de padre o madre. Entra desde la pestaña «Padre / Madre».')
        raise ApiError('WRONG_ROLE', 'Ese Gmail es de hijo o hija. Entra desde la pestaña «Hijo / Hija».')
    if acc.role == Account.ROLE_PARENT and acc.pin_hash:
        pin = p.get('pin').strip() if isinstance(p.get('pin'), str) else ''
        if not pin:
            raise ApiError('PIN_REQUIRED', 'Esta cuenta tiene clave. Escríbela para entrar.')
        if not hmac.compare_digest(hash_pin(acc.gmail, pin), acc.pin_hash):
            raise ApiError('WRONG_PIN', 'La clave no es correcta. Inténtalo otra vez.')
    return {'account': public_account(acc)}


def action_register_parent(p: Payload, now: int, today: str) -> dict[str, Any]:
    label = p.get('label')
    if label not in ('Papá', 'Mamá'):
        raise ApiError('INVALID', 'Elige si eres Papá o Mamá.')
    name = require_text(p.get('name'), 30, 'Escribe tu nombre.')
    gmail = require_gmail(p.get('gmail'))

    pin_hash = None
    pin = p.get('pin')
    if isinstance(pin, str) and pin.strip() != '':
        candidate = pin.strip()
        if not PIN_RE.match(candidate):
            raise ApiError('INVALID', 'La clave debe tener exactamente 4 números (o déjala vacía).')
        pin_hash = hash_pin(gmail, candidate)

    if gmail_exists(gmail):
        raise ApiError('GMAIL_USED', 'Ese Gmail ya tiene una cuenta. Prueba a entrar con él.')

    try:
        with transaction.atomic():
            acc = Account.objects.create(
                uid=uid('p'),
                role=Account.ROLE_PARENT,
                label=label,
                name=name,
                gmail=gmail,
                pin_hash=pin_hash,
                parent=None,
                created_at=now,
            )
    except IntegrityError:
        raise ApiError('GMAIL_USED', 'Ese Gmail ya tiene una cuenta. Prueba a entrar con él.')
    return {'account': public_account(acc)}


def action_add_child(p: Payload, now: int, today: str) -> dict[str, Any]:
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede añadir hijos o hijas.')
    label = p.get('label')
    if label not in ('Hijo', 'Hija'):
        raise ApiError('INVALID', 'Elige si es Hijo o Hija.')
    name = require_text(p.get('name'), 30, 'Escribe el nombre de tu hijo o hija.')
    gmail = require_gmail(p.get('gmail'))
    if gmail_exists(gmail):
        raise ApiError('GMAIL_USED', 'Ese Gmail ya está registrado. Usa otro o entra con él.')

    try:
        with transaction.atomic():
            child = Account.objects.create(
                uid=uid('c'),
                role=Account.ROLE_CHILD,
                label=label,
                name=name,
                gmail=gmail,
                pin_hash=None,
                parent=parent,
                created_at=now,
            )
    except IntegrityError:
        raise ApiError('GMAIL_USED', 'Ese Gmail ya está registrado. Usa otro o entra con él.')
    return {'child': public_account(child)}


def action_sync(p: Payload, now: int, today: str) -> dict[str, Any]:
    acc = get_account(p.get('userId'))
    process_tasks(now, today)

    if acc.role == Account.ROLE_CHILD:
        parent_of = acc.parent
        mine = []
        for t in Task.objects.select_related('child', 'parent').filter(child=acc).order_by('id'):
            if t.completed:
                if t.completed_day == today:
                    mine.append(serialize_task(t))
            elif t.current_day <= today:
                mine.append(serialize_task(t))
        return {
            'today': today,
            'account': public_account(acc),
            'parent': {'name': parent_of.name, 'label': parent_of.label} if parent_of else None,
            'tasks': mine,
        }

    kids = list(Account.objects.filter(role=Account.ROLE_CHILD, parent=acc).order_by('id'))
    all_tasks = list(Task.objects.select_related('child', 'parent').filter(parent=acc).order_by('id'))

    requested = p.get('childId') if isinstance(p.get('childId'), str) else None
    selected = next((k for k in kids if k.uid == requested), None)
    if selected is None and kids:
        selected = kids[0]

    summaries = [summarize(k, all_tasks, today) for k in kids]

    visible: list[dict[str, Any]] = []
    if selected is not None:
        for t in all_tasks:
            if t.child_id != selected.pk:
                continue
            if (t.completed_day == today) if t.completed else True:
                visible.append(serialize_task(t))

    history: list[Task] = []
    if selected is not None:
        history = [
            t
            for t in all_tasks
            if t.child_id == selected.pk and t.completed and t.completed_day and t.completed_day < today
        ]
        history.sort(key=lambda t: t.completed_at or 0, reverse=True)
        history = history[:30]

    # Avisos para el padre/madre: tareas sin reloj que un hijo dice haber hecho.
    pending_confirmations = [
        {
            'taskId': t.uid,
            'childId': t.child.uid,
            'childName': t.child.name,
            'title': t.title,
            'requestedAt': t.requested_at,
        }
        for t in all_tasks
        if t.pending_confirm and not t.completed
    ]

    return {
        'today': today,
        'account': public_account(acc),
        'children': summaries,
        'childId': selected.uid if selected is not None else None,
        'tasks': visible,
        'history': [serialize_task(t) for t in history],
        'pendingConfirmations': pending_confirmations,
    }


def action_create_task(p: Payload, now: int, today: str) -> dict[str, Any]:
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede crear tareas.')
    child_uid = p.get('childId')
    child = (
        Account.objects.filter(uid=child_uid, role=Account.ROLE_CHILD, parent=parent).first()
        if isinstance(child_uid, str) and child_uid
        else None
    )
    if child is None:
        raise ApiError('NOT_FOUND', 'Ese hijo o hija no existe.')

    title = require_text(p.get('title'), 90, 'Escribe el nombre de la tarea.')
    minutes = parse_minutes(p.get('minutes'))
    start_day = add_days(today, 1) if p.get('day') == 'tomorrow' else today

    task = Task.objects.create(
        uid=uid('t'),
        child=child,
        parent=parent,
        title=title,
        base_minutes=minutes,
        created_at=now,
        start_day=start_day,
        current_day=start_day,
        days_pending=1,
        done_seconds=0.0,
        timer_state=Task.TIMER_IDLE,
        timer_started_at=None,
        completed=False,
        completed_at=None,
        completed_day=None,
        updated_at=now,
    )
    return {'task': serialize_task(task)}


def action_update_task(p: Payload, now: int, today: str) -> dict[str, Any]:
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede editar tareas.')
    task_uid = p.get('taskId')
    task = (
        Task.objects.select_related('child', 'parent').filter(uid=task_uid, parent=parent).first()
        if isinstance(task_uid, str) and task_uid
        else None
    )
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')

    title = require_text(p.get('title'), 90, 'Escribe el nombre de la tarea.')
    minutes = parse_minutes(p.get('minutes'))
    task.title = title
    task.base_minutes = minutes
    if minutes is None:
        task.timer_state = Task.TIMER_IDLE
        task.timer_started_at = None
        task.done_seconds = 0.0
    elif task.completed:
        task.done_seconds = float(target_seconds(task))
    else:
        task.done_seconds = min(task.done_seconds, float(target_seconds(task)))
    if minutes is not None:
        # Si pasa a tener reloj, ya no hay que confirmar nada a mano.
        task.pending_confirm = False
        task.requested_at = None
    task.updated_at = now
    task.save()
    return {'task': serialize_task(task)}


def action_delete_task(p: Payload, now: int, today: str) -> dict[str, Any]:
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede borrar tareas.')
    task_uid = p.get('taskId')
    task = (
        Task.objects.filter(uid=task_uid, parent=parent).first()
        if isinstance(task_uid, str) and task_uid
        else None
    )
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    task.delete()
    return {}


def action_timer(p: Payload, now: int, today: str) -> dict[str, Any]:
    acc = get_account(p.get('userId'))
    task = find_task(p.get('taskId'))
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    if acc.role != Account.ROLE_CHILD or acc.pk != task.child_id:
        raise ApiError('FORBIDDEN', 'Solo el hijo o la hija puede usar el temporizador de su tarea.')
    if task.completed:
        raise ApiError('INVALID', 'Esta tarea ya está hecha.')
    if task.base_minutes is None:
        raise ApiError('INVALID', 'Esta tarea no tiene temporizador.')

    op = 'pause' if p.get('op') == 'pause' else 'start'
    if op == 'start':
        if task.timer_state != Task.TIMER_RUNNING:
            remaining = target_seconds(task) - task.done_seconds
            if remaining <= 0:
                complete_task(task, now)
            else:
                task.timer_state = Task.TIMER_RUNNING
                task.timer_started_at = now
                task.updated_at = now
    elif task.timer_state == Task.TIMER_RUNNING and task.timer_started_at is not None:
        elapsed = max(0.0, (now - task.timer_started_at) / 1000)
        remaining_before = target_seconds(task) - task.done_seconds
        if elapsed >= remaining_before:
            complete_task(task, task.timer_started_at + remaining_before * 1000)
        else:
            task.done_seconds = round3(task.done_seconds + elapsed)
            task.timer_state = Task.TIMER_PAUSED
            task.timer_started_at = None
            task.updated_at = now
    task.save()
    return {'task': serialize_task(task)}


def action_complete(p: Payload, now: int, today: str) -> dict[str, Any]:
    acc = get_account(p.get('userId'))
    task = find_task(p.get('taskId'))
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    allowed = (acc.role == Account.ROLE_CHILD and acc.pk == task.child_id) or (
        acc.role == Account.ROLE_PARENT and acc.pk == task.parent_id
    )
    if not allowed:
        raise ApiError('FORBIDDEN', 'No puedes cambiar esta tarea.')
    if task.completed:
        return {'task': serialize_task(task)}
    if acc.role == Account.ROLE_CHILD and task.base_minutes is None:
        # Sin reloj: el hijo avisa de que ya la hizo; el padre/madre confirma.
        if not task.pending_confirm:
            task.pending_confirm = True
            task.requested_at = now
            task.updated_at = now
            task.save()
        return {'task': serialize_task(task)}
    if task.base_minutes is not None:
        # Con reloj: solo cuenta cuando la cuenta atrás ha llegado a cero.
        target = target_seconds(task)
        if task.timer_state == Task.TIMER_RUNNING and task.timer_started_at is not None:
            remaining_before = target - task.done_seconds
            elapsed = max(0.0, (now - task.timer_started_at) / 1000)
            if elapsed < remaining_before:
                raise ApiError('TIMER_NOT_FINISHED', 'El temporizador tiene que llegar a cero para que la tarea cuente.')
            complete_task(task, task.timer_started_at + remaining_before * 1000)
        else:
            if target - task.done_seconds > 0:
                raise ApiError('TIMER_NOT_FINISHED', 'El temporizador tiene que llegar a cero para que la tarea cuente.')
            complete_task(task, now)
        task.updated_at = now
        task.save()
        return {'task': serialize_task(task)}
    complete_task(task, now)
    task.updated_at = now
    task.save()
    return {'task': serialize_task(task)}


def action_uncomplete(p: Payload, now: int, today: str) -> dict[str, Any]:
    acc = get_account(p.get('userId'))
    task = find_task(p.get('taskId'))
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    allowed = (acc.role == Account.ROLE_CHILD and acc.pk == task.child_id) or (
        acc.role == Account.ROLE_PARENT and acc.pk == task.parent_id
    )
    if not allowed:
        raise ApiError('FORBIDDEN', 'No puedes cambiar esta tarea.')
    if task.pending_confirm:
        # El hijo retira el aviso (o el padre/madre descarta la petición).
        task.pending_confirm = False
        task.requested_at = None
        task.updated_at = now
        task.save()
        return {'task': serialize_task(task)}
    if task.completed:
        if task.completed_day != today:
            raise ApiError('INVALID', 'Solo se pueden deshacer las tareas hechas hoy.')
        task.completed = False
        task.completed_at = None
        task.completed_day = None
        if task.base_minutes is not None:
            task.done_seconds = 0.0
            task.timer_state = Task.TIMER_IDLE
            task.timer_started_at = None
        task.updated_at = now
        task.save()
    return {'task': serialize_task(task)}


def action_confirm(p: Payload, now: int, today: str) -> dict[str, Any]:
    """El padre/madre confirma que el hijo/hija hizo una tarea sin reloj."""
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede confirmar tareas.')
    task_uid = p.get('taskId')
    task = (
        Task.objects.select_related('child', 'parent').filter(uid=task_uid, parent=parent).first()
        if isinstance(task_uid, str) and task_uid
        else None
    )
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    if task.completed:
        return {'task': serialize_task(task)}
    if not task.pending_confirm:
        raise ApiError('INVALID', 'Esa tarea no está esperando confirmación.')
    complete_task(task, now)
    task.updated_at = now
    task.save()
    return {'task': serialize_task(task)}


def action_reject(p: Payload, now: int, today: str) -> dict[str, Any]:
    """El padre/madre no da por hecha la tarea: vuelve a quedar pendiente."""
    parent = get_account(p.get('parentId'))
    if parent.role != Account.ROLE_PARENT:
        raise ApiError('FORBIDDEN', 'Solo el padre o la madre puede revisar tareas.')
    task_uid = p.get('taskId')
    task = (
        Task.objects.select_related('child', 'parent').filter(uid=task_uid, parent=parent).first()
        if isinstance(task_uid, str) and task_uid
        else None
    )
    if task is None:
        raise ApiError('NOT_FOUND', 'La tarea no existe o ya se borró.')
    if task.completed:
        raise ApiError('INVALID', 'Esa tarea ya está marcada como hecha.')
    if not task.pending_confirm:
        raise ApiError('INVALID', 'Esa tarea no está esperando confirmación.')
    task.pending_confirm = False
    task.requested_at = None
    task.updated_at = now
    task.save()
    return {'task': serialize_task(task)}


ACTIONS: dict[str, Callable[[Payload, int, str], dict[str, Any]]] = {
    'login': action_login,
    'registerParent': action_register_parent,
    'addChild': action_add_child,
    'sync': action_sync,
    'createTask': action_create_task,
    'updateTask': action_update_task,
    'deleteTask': action_delete_task,
    'timer': action_timer,
    'complete': action_complete,
    'uncomplete': action_uncomplete,
    'confirmTask': action_confirm,
    'rejectTask': action_reject,
}


def execute(action: str, payload: Payload, now: int | None = None) -> tuple[dict[str, Any], int]:
    """Ejecuta una acción dentro de una transacción y devuelve (datos, now)."""
    now = now_ms() if now is None else int(now)
    today = day_of(now)
    handler = ACTIONS.get(action)
    with transaction.atomic():
        if handler is None:
            raise ApiError('UNKNOWN_ACTION', f'Acción desconocida: {action}')
        data = handler(payload, now, today)
    return data, now
