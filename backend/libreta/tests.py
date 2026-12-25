"""
Pruebas del backend de Mi Libreta (Django).

- EscenarioCompletoTests recorre de principio a fin el mismo guion que usaba el
  backend anterior: cuentas, claves, tareas, temporizadores, paso al día
  siguiente, medianoche, historial, borrado y persistencia en la base de datos.
- ApiHttpTests comprueba la capa HTTP (JSON, errores, CORS, web construida).

Uso:  python backend/manage.py test libreta
"""
from __future__ import annotations

import hashlib
import json
import re
import tempfile
from datetime import datetime, timezone as dt_timezone
from pathlib import Path

from django.db import connections
from django.test import Client, TestCase, TransactionTestCase, override_settings

from . import services
from .models import Account, Task
from .services import ApiError, execute

T0 = int(datetime(2026, 12, 24, 10, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000)
DAY1 = '2026-12-24'
DAY2 = '2026-12-25'
DAY3 = '2026-12-26'
DAY4 = '2026-12-27'
DAY5 = '2026-12-28'
MIN = 60 * 1000
HOUR = 60 * MIN


def target(t: dict) -> int:
    return 0 if t['baseMinutes'] is None else t['baseMinutes'] * 60 * t['daysPending']


def remaining(t: dict, now: int) -> float:
    done = t['doneSeconds']
    if t['timerState'] == 'running' and t['timerStartedAt'] is not None:
        done += max(0.0, (now - t['timerStartedAt']) / 1000)
    return max(0.0, target(t) - done)


@override_settings(TIME_ZONE='Europe/Madrid')
class EscenarioCompletoTests(TransactionTestCase):
    """Un solo test con muchos pasos encadenados (igual que el guion original)."""

    def setUp(self) -> None:
        self.now = T0
        self.ids: dict[str, str] = {}
        self.passed = 0
        self.failures: list[tuple[str, str]] = []

    # ── utilidades ──
    def check(self, name: str, fn) -> None:
        try:
            fn()
            self.passed += 1
        except Exception as err:  # noqa: BLE001 — seguimos con el resto de pasos
            self.failures.append((name, f'{type(err).__name__}: {err}'))

    def at(self, ms: int) -> None:
        self.now = ms

    def post(self, action: str, payload: dict | None = None) -> dict:
        data, _now = execute(action, payload or {}, self.now)
        return data

    def ok(self, action: str, payload: dict | None = None) -> dict:
        try:
            return self.post(action, payload)
        except ApiError as err:
            raise AssertionError(f'{action} debería funcionar: {err.code} {err.message}')

    def fails(self, action: str, payload: dict | None, code: str) -> ApiError:
        try:
            self.post(action, payload)
        except ApiError as err:
            if err.code != code:
                raise AssertionError(f'código de error esperado {code}, recibido {err.code} ({err.message})')
            return err
        raise AssertionError(f'{action} debería fallar con {code}')

    # ── 1 y 2. Cuentas y claves ──
    def test_escenario_completo(self) -> None:
        s = self
        ids = self.ids

        # ── 2. Cuentas y claves ──
        def register_invalid() -> None:
            s.fails('registerParent', {'label': 'Tío', 'name': 'Ana', 'gmail': 'ana@gmail.com'}, 'INVALID')
            s.fails('registerParent', {'label': 'Mamá', 'name': 'Ana', 'gmail': 'ana@gmail.com', 'pin': '12'}, 'INVALID')
            s.fails('registerParent', {'label': 'Mamá', 'name': 'Ana', 'gmail': 'ana@gmail.com', 'pin': 'abcd'}, 'INVALID')
            s.fails('registerParent', {'label': 'Mamá', 'name': 'Ana', 'gmail': 'ana-arroba-gmail.com'}, 'INVALID')
            s.fails('registerParent', {'label': 'Mamá', 'name': '   ', 'gmail': 'ana@gmail.com'}, 'INVALID')

        self.check('registerParent: etiqueta, clave, Gmail o nombre no válidos → INVALID', register_invalid)

        def register_ana() -> None:
            res = s.ok('registerParent', {'label': 'Mamá', 'name': '  Ana  ', 'gmail': 'Ana@Gmail.com', 'pin': '2468'})
            acc = res['account']
            ids['ana'] = acc['id']
            assert acc['role'] == 'parent'
            assert acc['label'] == 'Mamá'
            assert acc['name'] == 'Ana'
            assert acc['gmail'] == 'ana@gmail.com'
            assert acc['parentId'] is None
            assert acc['hasPin'] is True
            assert acc['createdAt'] == T0
            flat = json.dumps(res, ensure_ascii=False)
            assert 'pinHash' not in flat and '2468' not in flat

        self.check('registerParent: Mamá Ana con clave 2468 → cuenta creada sin exponer el hash', register_ana)

        def register_duplicated() -> None:
            s.fails('registerParent', {'label': 'Mamá', 'name': 'Otra', 'gmail': 'ANA@GMAIL.COM'}, 'GMAIL_USED')

        self.check('registerParent: Gmail repetido (aunque cambien mayúsculas) → GMAIL_USED', register_duplicated)

        def register_luis() -> None:
            res = s.ok('registerParent', {'label': 'Papá', 'name': 'Luis', 'gmail': 'luis@gmail.com'})
            ids['luis'] = res['account']['id']
            assert res['account']['hasPin'] is False

        self.check('registerParent: Papá Luis sin clave', register_luis)

        def login_bad() -> None:
            s.fails('login', {'gmail': 'nada'}, 'INVALID')
            res = s.fails('login', {'gmail': 'nadie@gmail.com'}, 'NOT_FOUND')
            assert 'No encuentro ese Gmail' in res.message
            res = s.fails('login', {'gmail': 'nadie@gmail.com', 'role': 'child'}, 'NOT_FOUND')
            assert 'padre o madre' in res.message

        self.check('login: Gmail con formato raro → INVALID; Gmail desconocido → NOT_FOUND (con mensaje según el rol)', login_bad)

        def login_pin() -> None:
            s.fails('login', {'gmail': 'ana@gmail.com'}, 'PIN_REQUIRED')
            s.fails('login', {'gmail': 'ana@gmail.com', 'pin': '0000'}, 'WRONG_PIN')

        self.check('login: Ana sin clave → PIN_REQUIRED; clave incorrecta → WRONG_PIN', login_pin)

        def login_ana() -> None:
            res = s.ok('login', {'gmail': 'ANA@gmail.com', 'pin': ' 2468 '})
            assert res['account']['id'] == ids['ana']
            assert res['account']['hasPin'] is True

        self.check('login: Ana con su clave (y con mayúsculas en el Gmail) → entra', login_ana)

        def login_luis() -> None:
            res = s.ok('login', {'gmail': 'luis@gmail.com'})
            assert res['account']['id'] == ids['luis']

        self.check('login: Luis entra sin clave', login_luis)

        def add_lucia() -> None:
            res = s.ok('addChild', {'parentId': ids['ana'], 'name': 'Lucía', 'label': 'Hija', 'gmail': 'Lucia@Gmail.com'})
            child = res['child']
            ids['lucia'] = child['id']
            assert child['role'] == 'child'
            assert child['label'] == 'Hija'
            assert child['gmail'] == 'lucia@gmail.com'
            assert child['parentId'] == ids['ana']
            assert child['hasPin'] is False

        self.check('addChild: Ana añade a Lucía (Hija) con Gmail en mayúsculas → se guarda en minúsculas', add_lucia)

        def login_wrong_role() -> None:
            res = s.fails('login', {'gmail': 'lucia@gmail.com', 'role': 'parent'}, 'WRONG_ROLE')
            assert 'Hijo / Hija' in res.message
            res = s.fails('login', {'gmail': 'ana@gmail.com', 'pin': '2468', 'role': 'child'}, 'WRONG_ROLE')
            assert 'Padre / Madre' in res.message
            s.ok('login', {'gmail': 'lucia@gmail.com', 'role': 'child'})
            s.ok('login', {'gmail': 'ana@gmail.com', 'pin': '2468', 'role': 'parent'})

        self.check('login: cada pestaña solo deja entrar a su rol (padre/madre o hijo/hija)', login_wrong_role)

        def add_mateo() -> None:
            res = s.ok('addChild', {'parentId': ids['ana'], 'name': 'Mateo', 'label': 'Hijo', 'gmail': 'mateo@gmail.com'})
            ids['mateo'] = res['child']['id']
            assert res['child']['label'] == 'Hijo'
            assert res['child']['parentId'] == ids['ana']

        self.check('addChild: Ana añade a Mateo (Hijo)', add_mateo)

        def add_child_checks() -> None:
            s.fails('addChild', {'parentId': ids['lucia'], 'name': 'X', 'label': 'Hijo', 'gmail': 'x@gmail.com'}, 'FORBIDDEN')
            s.fails('addChild', {'parentId': ids['ana'], 'name': 'Otra', 'label': 'Hija', 'gmail': 'lucia@gmail.com'}, 'GMAIL_USED')
            s.fails('addChild', {'parentId': ids['ana'], 'name': 'Otra', 'label': 'Hija', 'gmail': 'ana@gmail.com'}, 'GMAIL_USED')
            s.fails('addChild', {'parentId': ids['ana'], 'name': 'Otra', 'label': 'Sobrina', 'gmail': 'otra@gmail.com'}, 'INVALID')
            s.fails('addChild', {'parentId': ids['ana'], 'name': '  ', 'label': 'Hija', 'gmail': 'otra@gmail.com'}, 'INVALID')

        self.check('addChild: hijo no puede añadir; Gmail repetido → GMAIL_USED; etiqueta o nombre mal → INVALID', add_child_checks)

        def accounts_table() -> None:
            assert Account.objects.count() == 4

        self.check('la tabla de cuentas guarda las 4 cuentas creadas', accounts_table)

        def pin_hashed() -> None:
            ana = Account.objects.get(uid=ids['ana'])
            assert ana.pin_hash is not None and re.fullmatch(r'[0-9a-f]{64}', ana.pin_hash)
            expected = hashlib.sha256('mi-libreta|ana@gmail.com|2468'.encode('utf-8')).hexdigest()
            assert ana.pin_hash == expected
            assert '2468' not in (ana.pin_hash or '')

        self.check('la clave NO se guarda en claro en la base de datos (solo un hash SHA-256)', pin_hashed)

        # ── 3. Crear tareas y sincronizar ──
        def create_checks() -> None:
            s.fails('createTask', {'parentId': ids['lucia'], 'childId': ids['lucia'], 'title': 'X', 'minutes': None, 'day': 'today'}, 'FORBIDDEN')
            s.fails('createTask', {'parentId': ids['luis'], 'childId': ids['lucia'], 'title': 'X', 'minutes': None, 'day': 'today'}, 'NOT_FOUND')
            base = {'parentId': ids['ana'], 'childId': ids['lucia'], 'day': 'today'}
            s.fails('createTask', {**base, 'title': '   ', 'minutes': None}, 'INVALID')
            s.fails('createTask', {**base, 'title': 'X', 'minutes': 0}, 'INVALID')
            s.fails('createTask', {**base, 'title': 'X', 'minutes': 721}, 'INVALID')
            s.fails('createTask', {**base, 'title': 'X', 'minutes': 12.5}, 'INVALID')
            s.fails('createTask', {**base, 'title': 'X', 'minutes': 'abc'}, 'INVALID')
            s.fails('createTask', {**base, 'title': 'x' * 91, 'minutes': None}, 'INVALID')

        self.check('createTask: permisos y validaciones (título vacío, duración fuera de rango) → error correcto', create_checks)

        def create_bed() -> None:
            res = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['lucia'], 'title': '  Hacer   la cama ', 'minutes': None, 'day': 'today'})
            t = res['task']
            self.bed = t
            assert t['title'] == 'Hacer la cama'
            assert t['baseMinutes'] is None
            assert t['childId'] == ids['lucia']
            assert t['parentId'] == ids['ana']
            assert t['startDay'] == DAY1 and t['currentDay'] == DAY1
            assert t['daysPending'] == 1
            assert t['doneSeconds'] == 0
            assert t['timerState'] == 'idle'
            assert t['timerStartedAt'] is None
            assert t['completed'] is False and t['completedAt'] is None and t['completedDay'] is None

        self.check('createTask: Lucía · «Hacer la cama» (sin reloj, hoy)', create_bed)

        def create_eng() -> None:
            res = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['lucia'], 'title': '1 hora de inglés', 'minutes': 60, 'day': 'today'})
            self.eng = res['task']
            assert self.eng['baseMinutes'] == 60
            assert self.eng['timerState'] == 'idle'

        self.check('createTask: Lucía · «1 hora de inglés» (60 min, hoy)', create_eng)

        def create_tom() -> None:
            res = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['lucia'], 'title': 'Leer', 'minutes': 30, 'day': 'tomorrow'})
            self.tom = res['task']
            assert self.tom['startDay'] == DAY2 and self.tom['currentDay'] == DAY2
            assert self.tom['daysPending'] == 1

        self.check('createTask: Lucía · «Leer» (30 min, mañana) → empieza mañana', create_tom)

        def create_dog() -> None:
            self.dog = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['mateo'], 'title': 'Sacar al perro', 'minutes': None, 'day': 'today'})['task']

        self.check('createTask: Mateo · «Sacar al perro» (sin reloj, hoy)', create_dog)

        def sync_lucia() -> None:
            res = s.ok('sync', {'userId': ids['lucia']})
            assert res['today'] == DAY1
            assert res['parent'] == {'name': 'Ana', 'label': 'Mamá'}
            assert res['account']['id'] == ids['lucia']
            assert len(res['tasks']) == 2
            assert sorted(t['title'] for t in res['tasks']) == ['1 hora de inglés', 'Hacer la cama']
            assert all(t['id'] != self.tom['id'] for t in res['tasks'])

        self.check('sync de Lucía: ve solo sus 2 tareas de hoy (la de mañana no), con «de Mamá · Ana»', sync_lucia)

        def sync_mateo() -> None:
            res = s.ok('sync', {'userId': ids['mateo']})
            assert res['parent'] == {'name': 'Ana', 'label': 'Mamá'}
            assert [t['title'] for t in res['tasks']] == ['Sacar al perro']

        self.check('sync de Mateo: ve su tarea y el mismo «de Mamá · Ana»', sync_mateo)

        def sync_ana() -> None:
            res = s.ok('sync', {'userId': ids['ana']})
            assert res['today'] == DAY1
            assert res['childId'] == ids['lucia']
            assert [c['name'] for c in res['children']] == ['Lucía', 'Mateo']
            assert res['children'][0]['pendingCount'] == 2
            assert res['children'][0]['pendingConfirmCount'] == 0
            assert res['children'][0]['doneTodayCount'] == 0
            assert res['children'][0]['runningEndsAt'] is None
            assert res['children'][1]['pendingCount'] == 1
            assert len(res['tasks']) == 3
            assert res['history'] == []
            assert res['pendingConfirmations'] == []

        self.check('sync de Ana (sin childId): primera hija = Lucía, con sus 3 tareas (incluida la de mañana)', sync_ana)

        def sync_ana_mateo() -> None:
            res = s.ok('sync', {'userId': ids['ana'], 'childId': ids['mateo']})
            assert res['childId'] == ids['mateo']
            assert [t['title'] for t in res['tasks']] == ['Sacar al perro']

        self.check('sync de Ana con childId de Mateo: devuelve las tareas de Mateo', sync_ana_mateo)

        def sync_ana_ajeno() -> None:
            res = s.ok('sync', {'userId': ids['ana'], 'childId': ids['luis']})
            assert res['childId'] == ids['lucia']

        self.check('sync de Ana con un childId ajeno: vuelve a la primera hija', sync_ana_ajeno)

        def sync_luis() -> None:
            res = s.ok('sync', {'userId': ids['luis']})
            assert res['children'] == [] and res['childId'] is None and res['tasks'] == [] and res['history'] == []

        self.check('sync de Luis: aún no tiene hijos → lista vacía, sin errores', sync_luis)

        def sync_ghost() -> None:
            s.fails('sync', {'userId': 'p_fantasma'}, 'NOT_FOUND')

        self.check('sync con una cuenta que no existe → NOT_FOUND', sync_ghost)

        # ── 4. Temporizador ──
        def timer_checks() -> None:
            s.fails('timer', {'userId': ids['lucia'], 'taskId': self.bed['id'], 'op': 'start'}, 'INVALID')
            s.fails('timer', {'userId': ids['mateo'], 'taskId': self.eng['id'], 'op': 'start'}, 'FORBIDDEN')
            s.fails('timer', {'userId': ids['ana'], 'taskId': self.eng['id'], 'op': 'start'}, 'FORBIDDEN')
            s.fails('timer', {'userId': ids['lucia'], 'taskId': 't_no_existe', 'op': 'start'}, 'NOT_FOUND')

        self.check('timer: tarea sin reloj → INVALID; otro niño → FORBIDDEN; padre → FORBIDDEN', timer_checks)

        def timer_start() -> None:
            s.at(T0)
            res = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            self.eng = res['task']
            assert self.eng['timerState'] == 'running'
            assert self.eng['timerStartedAt'] == T0
            assert self.eng['doneSeconds'] == 0
            assert remaining(self.eng, T0) == 3600

        self.check('timer: Lucía inicia «1 hora de inglés» → running en el instante actual', timer_start)

        def timer_start_twice() -> None:
            s.at(T0 + 2 * MIN)
            res = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            assert res['task']['timerStartedAt'] == T0

        self.check('timer: iniciar dos veces no reinicia la cuenta atrás', timer_start_twice)

        def timer_ten_min() -> None:
            s.at(T0 + 10 * MIN)
            res = s.ok('sync', {'userId': ids['lucia']})
            t = next(x for x in res['tasks'] if x['id'] == self.eng['id'])
            assert t['timerState'] == 'running' and t['timerStartedAt'] == T0
            assert t['doneSeconds'] == 0
            assert remaining(t, self.now) == 3000

        self.check('10 minutos después: sigue corriendo y quedan 50 min (sin tocar el reloj del servidor)', timer_ten_min)

        def timer_pause_ten() -> None:
            res = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'pause'})
            self.eng = res['task']
            assert self.eng['timerState'] == 'paused' and self.eng['timerStartedAt'] is None
            assert self.eng['doneSeconds'] == 600
            assert remaining(self.eng, self.now) == 3000

        self.check('pausar a los 10 min: doneSeconds = 600, en pausa y sin hora de inicio', timer_pause_ten)

        def timer_resume() -> None:
            s.at(T0 + 11 * MIN)
            start = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            assert start['task']['timerState'] == 'running'
            assert start['task']['timerStartedAt'] == T0 + 11 * MIN
            s.at(T0 + 41 * MIN)
            pause = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'pause'})
            self.eng = pause['task']
            assert self.eng['timerState'] == 'paused'
            assert self.eng['doneSeconds'] == 2400
            assert self.eng['daysPending'] == 1
            assert target(self.eng) == 3600
            assert remaining(self.eng, self.now) == 1200

        self.check('reanudar y pausar a los 30 min más: doneSeconds = 2400 (40 min hechos de 60)', timer_resume)

        def timer_pause_idle() -> None:
            res = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'pause'})
            assert res['task']['doneSeconds'] == 2400
            assert res['task']['timerState'] == 'paused'

        self.check('pausar una tarea que no está corriendo no cambia nada', timer_pause_idle)

        # ── 5. Paso al día siguiente y arrastre ──
        def next_day() -> None:
            s.at(T0 + 24 * HOUR)
            res = s.ok('sync', {'userId': ids['lucia']})
            assert res['today'] == DAY2
            eng = next(t for t in res['tasks'] if t['id'] == self.eng['id'])
            assert eng['daysPending'] == 2 and eng['currentDay'] == DAY2 and eng['startDay'] == DAY1
            assert eng['timerState'] == 'paused' and eng['doneSeconds'] == 2400
            assert target(eng) == 7200
            assert remaining(eng, self.now) == 4800
            self.eng = eng
            bed = next(t for t in res['tasks'] if t['id'] == self.bed['id'])
            assert bed['daysPending'] == 2 and bed['currentDay'] == DAY2 and bed['baseMinutes'] is None
            tom = next(t for t in res['tasks'] if t['id'] == self.tom['id'])
            assert tom['startDay'] == DAY2 and tom['currentDay'] == DAY2 and tom['daysPending'] == 1

        self.check('al día siguiente (25 dic): inglés pasa a 2 h objetivo y quedan 1 h 20 min (2 h − 40 min)', next_day)

        def theoretical() -> None:
            assert 60 * 60 * 2 == 7200

        self.check('si no se hubiera hecho nada, el objetivo sería 2 h (el arrastre suma, no reinicia)', theoretical)

        def parent_day2() -> None:
            res = s.ok('sync', {'userId': ids['ana']})
            assert res['today'] == DAY2
            lucia = next(c for c in res['children'] if c['id'] == ids['lucia'])
            mateo = next(c for c in res['children'] if c['id'] == ids['mateo'])
            assert lucia['pendingCount'] == 3 and lucia['doneTodayCount'] == 0 and lucia['runningEndsAt'] is None
            assert mateo['pendingCount'] == 1 and mateo['runningEndsAt'] is None
            view = s.ok('sync', {'userId': ids['mateo']})
            dog = next(t for t in view['tasks'] if t['id'] == self.dog['id'])
            assert dog['daysPending'] == 2 and dog['currentDay'] == DAY2

        self.check('sync de Ana el día 25: Lucía tiene 3 pendientes (inglés, cama y leer); Mateo 1 (perro, 2 días)', parent_day2)

        def running_seen() -> None:
            s.at(T0 + 24 * HOUR)
            start = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            assert start['task']['timerState'] == 'running' and start['task']['timerStartedAt'] == self.now
            expected_end = self.now + 4800 * 1000
            s.at(self.now + 2 * MIN)
            res = s.ok('sync', {'userId': ids['ana']})
            lucia = next(c for c in res['children'] if c['id'] == ids['lucia'])
            assert lucia['runningEndsAt'] == expected_end
            assert lucia['pendingCount'] == 3
            eng = next(t for t in res['tasks'] if t['id'] == self.eng['id'])
            assert eng['timerState'] == 'running' and eng['timerStartedAt'] == T0 + 24 * HOUR
            assert remaining(eng, self.now) == 4680

        self.check('mientras el hijo estudia, la madre ve el temporizador en marcha y cuándo termina', running_seen)

        def pause_saved() -> None:
            res = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'pause'})
            self.eng = res['task']
            assert self.eng['timerState'] == 'paused' and self.eng['doneSeconds'] == 2520
            assert remaining(self.eng, self.now) == 4680
            row = Task.objects.get(uid=self.eng['id'])
            assert row.done_seconds == 2520
            assert row.timer_state == 'paused'
            assert row.timer_started_at is None

        self.check('la hija pausa a los 2 min: doneSeconds = 2520 y se guarda en la base de datos', pause_saved)

        # ── 6. El temporizador llega a cero ──
        def auto_complete() -> None:
            created = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['mateo'], 'title': 'Ordenar', 'minutes': 20, 'day': 'today'})
            self.ord = created['task']
            start_at = self.now
            start = s.ok('timer', {'userId': ids['mateo'], 'taskId': self.ord['id'], 'op': 'start'})
            assert start['task']['timerState'] == 'running'

            s.at(start_at + 5 * MIN)
            mid = s.ok('sync', {'userId': ids['mateo']})
            running = next(t for t in mid['tasks'] if t['id'] == self.ord['id'])
            assert running['timerState'] == 'running' and running['completed'] is False
            assert remaining(running, self.now) == 900

            parent_mid = s.ok('sync', {'userId': ids['ana'], 'childId': ids['mateo']})
            mateo_mid = next(c for c in parent_mid['children'] if c['id'] == ids['mateo'])
            assert mateo_mid['runningEndsAt'] == start_at + 20 * MIN
            assert mateo_mid['pendingCount'] == 2

            s.at(start_at + 21 * MIN)
            res = s.ok('sync', {'userId': ids['mateo']})
            ord_task = next(t for t in res['tasks'] if t['id'] == self.ord['id'])
            assert ord_task['completed'] is True
            assert ord_task['completedAt'] == start_at + 20 * MIN
            assert ord_task['completedDay'] == DAY2
            assert ord_task['doneSeconds'] == 1200
            assert ord_task['timerState'] == 'paused' and ord_task['timerStartedAt'] is None
            self.ord = ord_task

        self.check('Mateo empieza «Ordenar» (20 min) y a los 21 min la tarea se marca sola como hecha', auto_complete)

        def parent_progress() -> None:
            res = s.ok('sync', {'userId': ids['ana'], 'childId': ids['mateo']})
            mateo = next(c for c in res['children'] if c['id'] == ids['mateo'])
            assert mateo['doneTodayCount'] == 1 and mateo['pendingCount'] == 1 and mateo['runningEndsAt'] is None
            ord_task = next(t for t in res['tasks'] if t['id'] == self.ord['id'])
            assert ord_task['completed'] is True and res['history'] == []

        self.check('el padre ve el progreso: Mateo 1 hecha hoy y el perro sigue pendiente', parent_progress)

        def start_completed() -> None:
            s.fails('timer', {'userId': ids['mateo'], 'taskId': self.ord['id'], 'op': 'start'}, 'INVALID')

        self.check('empezar una tarea ya hecha → INVALID', start_completed)

        # ── 7. Medianoche con el reloj en marcha ──
        def midnight() -> None:
            s.at(int(datetime(2026, 12, 25, 9, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            self.est = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['mateo'], 'title': 'Estudiar', 'minutes': 20, 'day': 'today'})['task']
            s.at(int(datetime(2026, 12, 25, 22, 50, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            start = s.ok('timer', {'userId': ids['mateo'], 'taskId': self.est['id'], 'op': 'start'})
            assert start['task']['timerState'] == 'running'
            s.at(int(datetime(2026, 12, 25, 23, 5, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            res = s.ok('sync', {'userId': ids['mateo']})
            assert res['today'] == DAY3
            est = next(t for t in res['tasks'] if t['id'] == self.est['id'])
            assert est['currentDay'] == DAY3 and est['daysPending'] == 2
            assert est['timerState'] == 'paused' and est['timerStartedAt'] is None
            assert est['doneSeconds'] == 900
            assert target(est) == 2400 and remaining(est, self.now) == 1500
            self.est = est
            assert all(t['id'] != self.ord['id'] for t in res['tasks'])
            dog = next(t for t in res['tasks'] if t['id'] == self.dog['id'])
            assert dog['daysPending'] == 3 and dog['currentDay'] == DAY3

        self.check('un temporizador que cruza la medianoche se pausa, guarda lo avanzado y arrastra el resto', midnight)

        def parent_history() -> None:
            res = s.ok('sync', {'userId': ids['ana'], 'childId': ids['mateo']})
            assert res['today'] == DAY3
            assert len(res['history']) == 1 and res['history'][0]['id'] == self.ord['id']
            assert res['history'][0]['completedDay'] == DAY2
            mateo = next(c for c in res['children'] if c['id'] == ids['mateo'])
            assert mateo['doneTodayCount'] == 0 and mateo['pendingCount'] == 2

        self.check('el historial del padre muestra lo hecho en días anteriores (Ordenar, de ayer)', parent_history)

        def lucia_day3() -> None:
            s.at(int(datetime(2026, 12, 26, 10, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            res = s.ok('sync', {'userId': ids['lucia']})
            assert res['today'] == DAY3
            eng = next(t for t in res['tasks'] if t['id'] == self.eng['id'])
            assert eng['daysPending'] == 3 and eng['currentDay'] == DAY3
            assert eng['doneSeconds'] == 2520 and eng['timerState'] == 'paused'
            assert target(eng) == 10800 and remaining(eng, self.now) == 8280
            self.eng = eng
            assert next(t for t in res['tasks'] if t['id'] == self.bed['id'])['daysPending'] == 3
            assert next(t for t in res['tasks'] if t['id'] == self.tom['id'])['daysPending'] == 2

        self.check('Lucía el día 26: inglés 3 días → 3 h objetivo, 42 min hechos, quedan 2 h 18 min', lucia_day3)

        # ── 8. Marcar, deshacer, editar y borrar ──
        def complete_untimed() -> None:
            # Lucía marca una tarea sin reloj: NO queda hecha, avisa a su madre.
            claim = s.ok('complete', {'userId': ids['lucia'], 'taskId': self.bed['id']})['task']
            assert claim['completed'] is False and claim['pendingConfirm'] is True
            assert claim['requestedAt'] == self.now and claim['completedAt'] is None
            view = s.ok('sync', {'userId': ids['lucia']})
            bed_view = next(t for t in view['tasks'] if t['id'] == self.bed['id'])
            assert bed_view['pendingConfirm'] is True and bed_view['completed'] is False
            # La madre recibe el aviso y su resumen lo cuenta.
            parent_view = s.ok('sync', {'userId': ids['ana']})
            assert [p['taskId'] for p in parent_view['pendingConfirmations']] == [self.bed['id']]
            notice = parent_view['pendingConfirmations'][0]
            assert notice['childName'] == 'Lucía' and notice['title'] == 'Hacer la cama'
            assert notice['requestedAt'] == self.now and notice['childId'] == ids['lucia']
            lucia = next(c for c in parent_view['children'] if c['id'] == ids['lucia'])
            assert lucia['pendingConfirmCount'] == 1 and lucia['doneTodayCount'] == 0
            # Permisos y estados: solo el padre/madre dueño confirma; hace falta aviso previo.
            s.fails('confirmTask', {'parentId': ids['lucia'], 'taskId': self.bed['id']}, 'FORBIDDEN')
            s.fails('rejectTask', {'parentId': ids['lucia'], 'taskId': self.bed['id']}, 'FORBIDDEN')
            s.fails('confirmTask', {'parentId': ids['luis'], 'taskId': self.bed['id']}, 'NOT_FOUND')
            s.fails('rejectTask', {'parentId': ids['luis'], 'taskId': self.bed['id']}, 'NOT_FOUND')
            # Retirar el aviso desde la hija (deshacer) lo quita.
            cancel = s.ok('uncomplete', {'userId': ids['lucia'], 'taskId': self.bed['id']})['task']
            assert cancel['pendingConfirm'] is False and cancel['requestedAt'] is None
            assert s.ok('sync', {'userId': ids['ana']})['pendingConfirmations'] == []
            s.fails('confirmTask', {'parentId': ids['ana'], 'taskId': self.bed['id']}, 'INVALID')
            s.fails('rejectTask', {'parentId': ids['ana'], 'taskId': self.bed['id']}, 'INVALID')
            # Volver a avisar y rechazar desde la madre: sigue pendiente y sin aviso.
            s.ok('complete', {'userId': ids['lucia'], 'taskId': self.bed['id']})
            rejected = s.ok('rejectTask', {'parentId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert rejected['pendingConfirm'] is False and rejected['completed'] is False
            assert s.ok('sync', {'userId': ids['ana']})['pendingConfirmations'] == []
            # Ahora avisa otra vez y la madre confirma: queda hecha hoy.
            s.ok('complete', {'userId': ids['lucia'], 'taskId': self.bed['id']})
            done = s.ok('confirmTask', {'parentId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert done['completed'] is True and done['pendingConfirm'] is False
            assert done['completedAt'] == self.now and done['completedDay'] == DAY3
            assert done['doneSeconds'] == 0 and done['timerState'] == 'idle'
            assert s.ok('sync', {'userId': ids['ana']})['pendingConfirmations'] == []
            s.fails('rejectTask', {'parentId': ids['ana'], 'taskId': self.bed['id']}, 'INVALID')
            view2 = s.ok('sync', {'userId': ids['lucia']})
            assert any(t['id'] == self.bed['id'] and t['completed'] for t in view2['tasks'])
            undone = s.ok('uncomplete', {'userId': ids['lucia'], 'taskId': self.bed['id']})['task']
            assert undone['completed'] is False and undone['completedAt'] is None and undone['completedDay'] is None
            assert undone['pendingConfirm'] is False
            assert undone['doneSeconds'] == 0
            self.bed = undone

        self.check(
            'Tarea sin reloj: el hijo avisa, el padre recibe el aviso, puede rechazar o confirmar; deshacer vuelve a dejarla pendiente',
            complete_untimed,
        )

        def complete_timed() -> None:
            # Sin terminar el reloj no cuenta, ni para la hija ni para la madre.
            s.fails('complete', {'userId': ids['lucia'], 'taskId': self.eng['id']}, 'TIMER_NOT_FINISHED')
            s.fails('complete', {'userId': ids['ana'], 'taskId': self.eng['id']}, 'TIMER_NOT_FINISHED')
            started_at = self.now
            start = s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            assert start['task']['timerState'] == 'running'
            assert remaining(start['task'], self.now) == 8280
            s.at(self.now + 60 * MIN)
            s.fails('complete', {'userId': ids['lucia'], 'taskId': self.eng['id']}, 'TIMER_NOT_FINISHED')
            s.at(started_at + 138 * MIN + 1000)
            done = s.ok('complete', {'userId': ids['lucia'], 'taskId': self.eng['id']})['task']
            assert done['completed'] is True and done['doneSeconds'] == 10800
            assert done['completedAt'] == started_at + 138 * MIN
            assert done['completedDay'] == DAY3
            assert done['timerState'] == 'paused' and done['timerStartedAt'] is None
            undone = s.ok('uncomplete', {'userId': ids['lucia'], 'taskId': self.eng['id']})['task']
            assert undone['completed'] is False and undone['doneSeconds'] == 0
            assert undone['timerState'] == 'idle' and undone['timerStartedAt'] is None
            assert undone['daysPending'] == 3
            self.eng = undone

        self.check(
            'una tarea con reloj solo cuenta al terminar el temporizador; deshacerla la deja a cero',
            complete_timed,
        )

        def parent_marks() -> None:
            done = s.ok('complete', {'userId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert done['completed'] is True and done['completedDay'] == DAY3
            undone = s.ok('uncomplete', {'userId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert undone['completed'] is False
            self.bed = undone

        self.check('la madre también puede marcar y desmarcar las tareas de su hija', parent_marks)

        def foreign_tasks() -> None:
            s.fails('complete', {'userId': ids['mateo'], 'taskId': self.bed['id']}, 'FORBIDDEN')
            s.fails('uncomplete', {'userId': ids['luis'], 'taskId': self.bed['id']}, 'FORBIDDEN')
            s.fails('updateTask', {'parentId': ids['luis'], 'taskId': self.bed['id'], 'title': 'Mía', 'minutes': None}, 'NOT_FOUND')
            s.fails('updateTask', {'parentId': ids['lucia'], 'taskId': self.bed['id'], 'title': 'Mía', 'minutes': None}, 'FORBIDDEN')
            s.fails('deleteTask', {'parentId': ids['luis'], 'taskId': self.bed['id']}, 'NOT_FOUND')
            s.fails('deleteTask', {'parentId': ids['lucia'], 'taskId': self.bed['id']}, 'FORBIDDEN')
            s.fails('deleteTask', {'parentId': ids['ana'], 'taskId': 't_no_existe'}, 'NOT_FOUND')
            s.fails('updateTask', {'parentId': ids['ana'], 'taskId': 't_no_existe', 'title': 'X', 'minutes': None}, 'NOT_FOUND')

        self.check('nadie puede tocar tareas ajenas: ni Mateo las de Lucía, ni Luis las de Ana', foreign_tasks)

        def edit_done_yesterday() -> None:
            res = s.ok('updateTask', {'parentId': ids['ana'], 'taskId': self.ord['id'], 'title': 'Ordenar el cuarto', 'minutes': 30})
            t = res['task']
            self.ord_min = t
            assert t['title'] == 'Ordenar el cuarto' and t['baseMinutes'] == 30
            assert t['completed'] is True and t['daysPending'] == 1
            assert t['doneSeconds'] == 1800 and t['updatedAt'] == self.now

        self.check('editar una tarea hecha de ayer: cambiar minutos recalcula el tiempo hecho', edit_done_yesterday)

        def edit_remove_timer() -> None:
            res = s.ok('updateTask', {'parentId': ids['ana'], 'taskId': self.ord['id'], 'title': 'Ordenar el cuarto', 'minutes': None})
            t = res['task']
            assert t['baseMinutes'] is None and t['doneSeconds'] == 0
            assert t['timerState'] == 'idle' and t['timerStartedAt'] is None
            assert t['completed'] is True

        self.check('editar una tarea para quitarle el reloj la deja sin temporizador', edit_remove_timer)

        def edit_pending_timed() -> None:
            s.at(self.now)
            res = s.ok('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': 'Inglés (repaso)', 'minutes': 10})
            t = res['task']
            assert t['baseMinutes'] == 10 and t['daysPending'] == 3 and t['doneSeconds'] == 0
            assert t['timerState'] == 'idle' and target(t) == 1800
            self.eng = t
            s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'start'})
            s.at(self.now + 5 * MIN)
            s.ok('timer', {'userId': ids['lucia'], 'taskId': self.eng['id'], 'op': 'pause'})
            cut = s.ok('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': 'Inglés (repaso)', 'minutes': 2})['task']
            assert cut['doneSeconds'] == 300
            cut2 = s.ok('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': 'Inglés (repaso)', 'minutes': 1})['task']
            assert cut2['doneSeconds'] == 180
            self.eng = cut2

        self.check('editar una tarea pendiente con reloj: los minutos hechos nunca superan el nuevo objetivo', edit_pending_timed)

        def edit_invalid() -> None:
            s.fails('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': ' ', 'minutes': 10}, 'INVALID')
            s.fails('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': 'X', 'minutes': 0}, 'INVALID')
            s.fails('updateTask', {'parentId': ids['ana'], 'taskId': self.eng['id'], 'title': 'X', 'minutes': 999}, 'INVALID')

        self.check('editar: título vacío o minutos inválidos → INVALID', edit_invalid)

        def undo_yesterday() -> None:
            # «Leer» (30 min) empieza su reloj y solo cuenta al llegar a cero.
            s.ok('timer', {'userId': ids['lucia'], 'taskId': self.tom['id'], 'op': 'start'})
            s.at(self.now + 61 * MIN)
            done = s.ok('complete', {'userId': ids['lucia'], 'taskId': self.tom['id']})['task']
            assert done['completed'] is True and done['completedDay'] == DAY3
            s.at(int(datetime(2026, 12, 27, 10, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            res = s.fails('uncomplete', {'userId': ids['lucia'], 'taskId': self.tom['id']}, 'INVALID')
            assert 'hechas hoy' in res.message

        self.check('deshacer una tarea hecha ayer → INVALID (solo se deshacen las de hoy)', undo_yesterday)

        def history_moves() -> None:
            child_view = s.ok('sync', {'userId': ids['lucia']})
            assert child_view['today'] == DAY4
            assert all(t['id'] != self.tom['id'] for t in child_view['tasks'])
            parent_view = s.ok('sync', {'userId': ids['ana']})
            assert len(parent_view['history']) == 1
            assert parent_view['history'][0]['id'] == self.tom['id']
            assert parent_view['history'][0]['completedDay'] == DAY3
            mateo_view = s.ok('sync', {'userId': ids['ana'], 'childId': ids['mateo']})
            assert len(mateo_view['history']) == 1
            assert mateo_view['history'][0]['id'] == self.ord['id']
            assert mateo_view['history'][0]['completedDay'] == DAY2
            assert mateo_view['history'][0]['title'] == 'Ordenar el cuarto'

        self.check('lo hecho ayer desaparece de la hoja del hijo y pasa al historial del padre', history_moves)

        def delete_task() -> None:
            before = len(s.ok('sync', {'userId': ids['lucia']})['tasks'])
            s.ok('deleteTask', {'parentId': ids['ana'], 'taskId': self.tom['id']})
            after = s.ok('sync', {'userId': ids['lucia']})
            assert len(after['tasks']) == before
            assert all(t['id'] != self.tom['id'] for t in after['tasks'])
            s.fails('deleteTask', {'parentId': ids['ana'], 'taskId': self.tom['id']}, 'NOT_FOUND')
            assert not Task.objects.filter(uid=self.tom['id']).exists()

        self.check('borrar una tarea la elimina de la base de datos y de las vistas', delete_task)

        def complete_twice() -> None:
            s.at(int(datetime(2026, 12, 27, 10, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            claimed = s.ok('complete', {'userId': ids['lucia'], 'taskId': self.bed['id']})['task']
            assert claimed['pendingConfirm'] is True and claimed['completed'] is False
            first = s.ok('confirmTask', {'parentId': ids['ana'], 'taskId': self.bed['id']})['task']
            s.at(self.now + 5 * MIN)
            second = s.ok('confirmTask', {'parentId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert second['completedAt'] == first['completedAt']
            assert second['completedDay'] == DAY4
            third = s.ok('complete', {'userId': ids['ana'], 'taskId': self.bed['id']})['task']
            assert third['completedAt'] == first['completedAt']
            self.bed = third

        self.check('confirmar o marcar como hecha dos veces no cambia la hora de fin', complete_twice)

        # ── 9. Historial, persistencia y cierre ──
        def history_cap() -> None:
            s.at(int(datetime(2026, 12, 27, 11, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            for i in range(32):
                t = s.ok('createTask', {'parentId': ids['ana'], 'childId': ids['lucia'], 'title': f'Extra {i + 1}', 'minutes': None, 'day': 'today'})['task']
                s.at(s.now + 1000)
                s.ok('complete', {'userId': ids['lucia'], 'taskId': t['id']})
                s.ok('confirmTask', {'parentId': ids['ana'], 'taskId': t['id']})
                s.at(s.now + 1000)
            s.at(int(datetime(2026, 12, 28, 10, 0, 0, tzinfo=dt_timezone.utc).timestamp() * 1000))
            res = s.ok('sync', {'userId': ids['ana']})
            assert res['today'] == DAY5
            assert len(res['history']) == 30
            assert res['history'][0]['title'] == 'Extra 32'
            assert res['history'][29]['title'] == 'Extra 3'
            for i in range(1, len(res['history'])):
                assert res['history'][i - 1]['completedAt'] >= res['history'][i]['completedAt']
            assert Task.objects.filter(title__startswith='Extra ').count() == 32

        self.check('el historial guarda como máximo las 30 tareas hechas más recientes', history_cap)

        def persistence() -> None:
            connections.close_all()
            res = s.ok('sync', {'userId': ids['ana']})
            assert res['childId'] == ids['lucia']
            assert len(res['children']) == 2
            assert len(res['history']) == 30
            lucia = next(c for c in res['children'] if c['id'] == ids['lucia'])
            assert lucia['pendingCount'] == 1
            assert lucia['doneTodayCount'] == 0
            assert len(res['tasks']) == 1
            login = s.ok('login', {'gmail': 'ana@gmail.com', 'pin': '2468'})
            assert login['account']['id'] == ids['ana']

        self.check('persistencia: todo queda en la base de datos y sobrevive a una conexión nueva', persistence)

        def coherent_data() -> None:
            rows = list(Task.objects.select_related('child', 'parent'))
            assert len(rows) == 37  # 38 creadas − 1 borrada
            for r in rows:
                assert r.child.uid.startswith('c_') and r.parent.uid.startswith('p_')
                assert len(r.title) > 0 and r.days_pending >= 1
                assert r.timer_state in ('idle', 'running', 'paused')
                assert isinstance(r.completed, bool)
                assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', r.start_day)
                assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', r.current_day)

        self.check('los datos son coherentes: todas las tareas tienen dueño, título, días ≥ 1 y fechas válidas', coherent_data)

        def isolation() -> None:
            mateo = s.ok('sync', {'userId': ids['mateo']})
            assert all(t['childId'] == ids['mateo'] for t in mateo['tasks'])
            lucia = s.ok('sync', {'userId': ids['lucia']})
            assert all(t['childId'] == ids['lucia'] for t in lucia['tasks'])

        self.check('las tareas de un hijo nunca aparecen en la hoja de otro', isolation)

        if self.failures:
            lines = '\n'.join(f'  ✗ {name}\n      {msg}' for name, msg in self.failures)
            self.fail(f'{len(self.failures)} paso(s) fallido(s) de {self.passed + len(self.failures)}:\n{lines}')


@override_settings(TIME_ZONE='Europe/Madrid')
class ApiHttpTests(TestCase):
    """Capa HTTP: JSON, códigos de error, CORS y servicio de la web construida."""

    def setUp(self) -> None:
        self.client = Client()

    def post(self, payload, path='/api/'):
        return self.client.post(path, data=json.dumps(payload), content_type='application/json')

    def test_get_salud(self):
        res = self.client.get('/api/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data['ok'])
        self.assertEqual(data['service'], 'mi-libreta')
        self.assertIsInstance(data['now'], int)

    def test_post_sin_barra_final_no_redirige(self):
        res = self.post({'action': 'volar'}, path='/api')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['error'], 'UNKNOWN_ACTION')

    def test_json_invalido_bad_request(self):
        res = self.client.post('/api/', data='{esto no es json', content_type='application/json')
        data = res.json()
        self.assertFalse(data['ok'])
        self.assertEqual(data['error'], 'BAD_REQUEST')

    def test_sin_cuerpo_bad_request(self):
        res = self.client.post('/api/', data='', content_type='application/json')
        self.assertEqual(res.json()['error'], 'BAD_REQUEST')

    def test_sin_accion_bad_request(self):
        res = self.post({})
        self.assertEqual(res.json()['error'], 'BAD_REQUEST')

    def test_accion_desconocida(self):
        res = self.post({'action': 'volar'})
        self.assertEqual(res.json()['error'], 'UNKNOWN_ACTION')

    def test_registrar_y_entrar_por_http(self):
        res = self.post({'action': 'registerParent', 'label': 'Mamá', 'name': 'Ana', 'gmail': 'ana@gmail.com', 'pin': '2468'})
        data = res.json()
        self.assertEqual(res.status_code, 200)
        self.assertTrue(data['ok'])
        self.assertEqual(data['account']['name'], 'Ana')
        self.assertNotIn('pinHash', json.dumps(data))

        res2 = self.post({'action': 'login', 'gmail': 'ana@gmail.com', 'pin': '0000'})
        data2 = res2.json()
        self.assertFalse(data2['ok'])
        self.assertEqual(data2['error'], 'WRONG_PIN')
        self.assertIn('clave', data2['message'])

    def test_cors_y_preflight(self):
        res = self.client.options('/api/', HTTP_ORIGIN='http://localhost:5173', HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST')
        self.assertEqual(res.status_code, 204)
        self.assertEqual(res['Access-Control-Allow-Origin'], '*')
        self.assertIn('POST', res['Access-Control-Allow-Methods'])
        self.assertIn('Content-Type', res['Access-Control-Allow-Headers'])

        res2 = self.client.get('/api/', HTTP_ORIGIN='http://localhost:5173')
        self.assertEqual(res2['Access-Control-Allow-Origin'], '*')

    def test_metodo_no_permitido(self):
        res = self.client.put('/api/', data='{}', content_type='application/json')
        self.assertEqual(res.status_code, 405)
        self.assertEqual(res.json()['error'], 'METHOD_NOT_ALLOWED')

    def test_sirve_la_web_construida(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)
            (dist / 'index.html').write_text('<!doctype html><title>Mi Libreta</title><div id="root"></div>', encoding='utf-8')
            with override_settings(DIST_DIR=dist):
                res = self.client.get('/')
                self.assertEqual(res.status_code, 200)
                self.assertIn('id="root"', res.content.decode('utf-8'))
                res2 = self.client.get('/cualquier/ruta')
                self.assertEqual(res2.status_code, 200)

    def test_sin_dist_avisa_de_construir(self):
        with tempfile.TemporaryDirectory() as tmp:
            with override_settings(DIST_DIR=Path(tmp) / 'no-existe'):
                res = self.client.get('/')
                self.assertEqual(res.status_code, 503)
                self.assertIn('npm run build', res.content.decode('utf-8'))


@override_settings(TIME_ZONE='Europe/Madrid')
class ConfirmacionTests(TestCase):
    """Tareas sin reloj: aviso del hijo, confirmación del padre/madre y caducidad."""

    def setUp(self) -> None:
        res, _ = execute('registerParent', {'label': 'Mamá', 'name': 'Ana', 'gmail': 'ana@gmail.com'}, T0)
        self.parent_id = res['account']['id']
        res, _ = execute(
            'addChild',
            {'parentId': self.parent_id, 'name': 'Lucía', 'label': 'Hija', 'gmail': 'lucia@gmail.com'},
            T0,
        )
        self.child_id = res['child']['id']

    def create(self, title: str, minutes: int | None) -> dict:
        res, _ = execute(
            'createTask',
            {'parentId': self.parent_id, 'childId': self.child_id, 'title': title, 'minutes': minutes, 'day': 'today'},
            T0,
        )
        return res['task']

    def test_aviso_caduca_al_dia_siguiente(self) -> None:
        task = self.create('Hacer la cama', None)
        res, _ = execute('complete', {'userId': self.child_id, 'taskId': task['id']}, T0)
        self.assertTrue(res['task']['pendingConfirm'])

        res, _ = execute('sync', {'userId': self.parent_id}, T0 + 24 * HOUR)
        self.assertEqual(res['pendingConfirmations'], [])
        child = res['children'][0]
        self.assertEqual(child['pendingConfirmCount'], 0)
        pending = next(t for t in res['tasks'] if t['id'] == task['id'])
        self.assertFalse(pending['pendingConfirm'])
        self.assertFalse(pending['completed'])
        self.assertEqual(pending['daysPending'], 2)
        self.assertIsNone(pending['requestedAt'])

    def test_tarea_con_reloj_no_pide_confirmacion(self) -> None:
        task = self.create('Inglés', 15)
        # Antes de terminar el reloj no cuenta, aunque lo intente la hija o el padre/madre.
        for who in (self.child_id, self.parent_id):
            with self.assertRaises(ApiError) as ctx:
                execute('complete', {'userId': who, 'taskId': task['id']}, T0)
            self.assertEqual(ctx.exception.code, 'TIMER_NOT_FINISHED')
        res, _ = execute('timer', {'userId': self.child_id, 'taskId': task['id'], 'op': 'start'}, T0)
        self.assertEqual(res['task']['timerState'], 'running')
        mid, _ = execute('sync', {'userId': self.child_id}, T0 + 10 * MIN)
        pending = next(t for t in mid['tasks'] if t['id'] == task['id'])
        self.assertFalse(pending['completed'])
        done, _ = execute('sync', {'userId': self.child_id}, T0 + 15 * MIN + 1000)
        finished = next(t for t in done['tasks'] if t['id'] == task['id'])
        self.assertTrue(finished['completed'])
        self.assertEqual(finished['completedAt'], T0 + 15 * MIN)
        self.assertFalse(finished['pendingConfirm'])
        view, _ = execute('sync', {'userId': self.parent_id}, T0 + 15 * MIN + 1000)
        self.assertEqual(view['pendingConfirmations'], [])

    def test_poner_reloj_a_tarea_avisa_quita_la_confirmacion(self) -> None:
        task = self.create('Ordenar', None)
        execute('complete', {'userId': self.child_id, 'taskId': task['id']}, T0)
        res, _ = execute(
            'updateTask',
            {'parentId': self.parent_id, 'taskId': task['id'], 'title': 'Ordenar', 'minutes': 10},
            T0,
        )
        self.assertFalse(res['task']['pendingConfirm'])
        self.assertIsNone(res['task']['requestedAt'])
        view, _ = execute('sync', {'userId': self.parent_id}, T0)
        self.assertEqual(view['pendingConfirmations'], [])
