// Utilidad de desarrollo: hace capturas de pantalla de la app con el Edge instalado.
// Uso: node scripts/screenshots.mjs [urlBase]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await chromium.launch({ executablePath: EDGE, headless: true });

async function newPage(viewport = { width: 1440, height: 950 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'es-ES' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('  [console.error]', m.text());
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return { ctx, page };
}

async function shot(page, name, opts = {}) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
  console.log('  ✓', name);
}

async function loginAsDemoParent(page) {
  await page.evaluate(() => {
    localStorage.removeItem('mi-libreta-demo-v1');
    sessionStorage.clear();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Cargar ejemplo/ }).click();
  await page.getByRole('heading', { name: /Tareas de/ }).first().waitFor({ timeout: 8000 });
}

async function loginVia(childPage, gmail) {
  await childPage.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await childPage.getByLabel('Tu Gmail').fill(gmail);
  await childPage.getByRole('button', { name: 'Entrar como hijo/hija', exact: true }).click();
  await childPage.getByRole('heading', { name: /Tareas de/ }).waitFor({ timeout: 8000 });
}

/* 1) Entrada (escritorio) */
{
  const { ctx, page } = await newPage();
  await shot(page, '01-login-desktop');
  await shot(page, '01b-login-desktop-full', { fullPage: true });
  await page.getByRole('tab', { name: 'Hijo / Hija' }).click();
  await shot(page, '01c-login-hijo-desktop');
  await page.getByRole('tab', { name: 'Crear cuenta' }).click();
  await shot(page, '02-register-desktop');
  await ctx.close();
}

/* 2) Panel del padre/madre (escritorio) */
{
  const { ctx, page } = await newPage();
  await loginAsDemoParent(page);
  await shot(page, '03-parent-desktop');
  await shot(page, '03b-parent-desktop-full', { fullPage: true });
  await ctx.close();
}

/* 3) Hoja del hijo/hija (escritorio + móvil) y sincronía */
{
  const { ctx, page } = await newPage();
  await loginAsDemoParent(page);
  // Otra pestaña = otra sesión (sessionStorage), como si fuera el dispositivo de Lucía
  const childPage = await ctx.newPage();
  await childPage.goto(BASE, { waitUntil: 'networkidle' });
  await childPage.evaluate(() => document.fonts.ready);
  await loginVia(childPage, 'lucia@demo.com');
  await shot(childPage, '04-child-desktop');
  await shot(childPage, '04b-child-desktop-full', { fullPage: true });

  // Lucía inicia el temporizador de "Ordenar la habitación"
  const roomRow = childPage.locator('.task-row', { hasText: 'Ordenar la habitación' });
  await roomRow.getByRole('button', { name: /Iniciar/ }).click();
  await childPage.waitForTimeout(1600);
  await shot(childPage, '05-child-running');
  await page.waitForTimeout(2600);
  await shot(page, '06-parent-sees-running');

  // Lucía marca "Hacer la cama" como hecha
  const bedRow = childPage.locator('.task-row', { hasText: 'Hacer la cama' });
  await bedRow.getByRole('checkbox').click();
  await childPage.waitForTimeout(900);
  await shot(childPage, '07-child-after-done');
  await ctx.close();
}

/* 4) Móvil */
{
  const { ctx, page } = await newPage({ width: 390, height: 844 });
  await shot(page, '10-login-mobile');
  await loginAsDemoParent(page);
  await shot(page, '11-parent-mobile');
  await shot(page, '11b-parent-mobile-full', { fullPage: true });

  const childPage = await ctx.newPage();
  await childPage.setViewportSize({ width: 390, height: 844 });
  await childPage.goto(BASE, { waitUntil: 'networkidle' });
  await childPage.evaluate(() => document.fonts.ready);
  await loginVia(childPage, 'lucia@demo.com');
  await shot(childPage, '12-child-mobile');
  await shot(childPage, '12b-child-mobile-full', { fullPage: true });
  await ctx.close();
}

await browser.close();
console.log('Listo.');
