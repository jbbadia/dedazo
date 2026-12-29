/** Partida de principio a fin en navegadores reales. Requiere `npm run build` y Microsoft Edge o Chrome. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium, devices, webkit, type Page } from 'playwright-core';
import { createApp } from '../server/src/app.ts';
import { loadConfig } from '../server/src/config.ts';

const shots = new URL('./screenshots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(shots, { recursive: true });

// E2E_URL permite probar una web ya desplegada en lugar de levantar una local.
const external = process.env.E2E_URL?.replace(/\/$/, '');
const app = createApp({ ...loadConfig(), databaseFile: ':memory:' });
await new Promise<void>((resolve) => app.server.listen(0, resolve));
const url = external ?? `http://localhost:${(app.server.address() as AddressInfo).port}`;

const browser = process.env.BROWSER_CHANNEL === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
const problems: string[] = [];

async function phone(name: string, viewport = { width: 390, height: 844 }): Promise<Page> {
  // DEVICE="iPhone 13" o DEVICE="Pixel 7" imita ese móvil.
  const context = await browser.newContext(process.env.DEVICE && viewport.width < 500
    ? devices[process.env.DEVICE]!
    : { viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 500 });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`${name}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  return page;
}

const shot = async (page: Page, file: string) => {
  await page.waitForTimeout(700); // deja terminar las animaciones
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) problems.push(`${file}: desbordamiento horizontal de ${overflow}px`);
  await page.screenshot({ path: `${shots}${file}.png` });
};

try {
  const host = await phone('host');
  await host.goto(`${url}/`);
  await shot(host, '01-inicio');
  const rocio = await phone('rocio');
  await rocio.goto(`${url}/#crear`);
  await rocio.getByLabel('Tu nombre').fill('Rocío');
  await rocio.getByRole('button', { name: 'Crear sala privada' }).click();
  await shot(rocio, '21-rocio');
  await rocio.getByRole('button', { name: 'Perra' }).click();
  await rocio.locator('.lobby').waitFor();
  assert.match(await rocio.locator('.lobby').textContent() ?? '', /Rocío \(perra\)/);
  await host.getByRole('tab', { name: 'Crear sala' }).click();
  await host.getByLabel('Tu nombre').fill('Carlos');
  await host.getByRole('button', { name: 'Crear sala privada' }).click();
  const code = await host.locator('.key').nth(0).locator('strong').innerText();
  const password = await host.locator('.key').nth(1).locator('strong').innerText();

  const guests: Page[] = [];
  for (const name of ['Pablo', 'Marcos']) {
    const page = await phone(name);
    await page.goto(`${url}/?sala=${code}#clave=${password}`);
    await page.getByLabel('Tu nombre').fill(name);
    await page.getByRole('button', { name: 'Entrar en la sala' }).click();
    await page.getByRole('button', { name: /Preguntas/ }).or(page.getByRole('tab', { name: /Preguntas/ })).waitFor();
    guests.push(page);
  }
  const [pablo, marcos] = guests as [Page, Page];
  const all = [host, pablo, marcos];

  const questions = ['se case primero', 'acabe detenido', 'se haga millonario', 'desaparezca durante una fiesta'];
  for (const [i, page] of all.entries()) {
    for (const [n, q] of questions.entries()) {
      await page.locator('textarea').fill(i ? `${q} antes de ${2030 + i}` : q);
      await page.getByRole('button', { name: 'Añadir pregunta' }).click();
      await page.locator('.question-list li').nth(n).waitFor();
    }
  }
  await pablo.getByLabel('Tipo de pregunta al azar').selectOption('picante');
  await pablo.getByRole('button', { name: /Dame una/ }).click();
  assert.notEqual(await pablo.locator('textarea').inputValue(), '');
  await shot(pablo, '02-lobby-preguntas');
  await pablo.locator('textarea').fill('');
  await host.getByRole('tab', { name: /Jugadores/ }).click();
  await shot(host, '03-lobby-jugadores');
  await host.getByRole('tab', { name: 'Ajustes' }).click();
  await shot(host, '04-lobby-ajustes');
  // Sin sorpresas al azar, para que el recorrido sea siempre igual.
  await host.getByRole('switch', { name: /Eventos sorpresa/ }).click();
  await host.setViewportSize({ width: 1280, height: 800 });
  await shot(host, '05-lobby-escritorio');
  await host.setViewportSize({ width: 390, height: 844 });

  await host.getByRole('button', { name: 'Empezar partida' }).click();

  const vote = async (page: Page, target: string) => {
    await page.locator('.candidate', { hasText: target }).click();
    await page.getByRole('button', { name: `Señalar a ${target}` }).click();
  };

  // Un poder en directo: se busca a quien le haya tocado algo que salte a todos.
  for (const page of all) await page.locator('.reveal').waitFor();
  await shot(host, '15-te-ha-tocado');
  for (const page of all) await page.getByRole('button', { name: 'Entendido' }).click();
  for (const page of all) await page.locator('.power').first().waitFor();
  await shot(host, '13-poder');

  await vote(host, 'Pablo');
  await marcos.locator('.candidate', { hasText: 'Pablo' }).click();
  await shot(marcos, '06-votacion');
  await marcos.getByRole('button', { name: 'Señalar a Pablo' }).click();
  await vote(pablo, 'Carlos');
  await host.locator('.winner').waitFor();
  await host.getByText('Pablo bebe 1 trago').waitFor();
  await pablo.getByText('¡Te toca!').waitFor();
  await shot(host, '07-resultados');

  // Recargar a mitad de partida devuelve al mismo sitio.
  await pablo.reload();
  await pablo.locator('.winner').waitFor();

  await host.getByRole('button', { name: 'Siguiente pregunta' }).click();
  const hands = await Promise.all(all.map((p) => p.locator('.power strong').allInnerTexts()));
  const wanted = ['Botón de emergencia', 'La orden'].find((name) => hands.some((h) => h.includes(name)));
  if (wanted) {
    const user = all[hands.findIndex((h) => h.includes(wanted))]!;
    const isButton = wanted === 'Botón de emergencia';
    await user.locator('.power', { hasText: wanted }).click();
    await user.getByRole('button', { name: isButton ? '¡Usar ahora!' : /Que beba/ }).first().click();
    const others = all.filter((p) => p !== user);
    if (isButton) {
      await others[0]!.locator('.big-red').waitFor();
      await shot(others[0]!, '14-boton');
      for (const page of others) await page.locator('.big-red').click();
    }
    for (const page of all) await page.getByRole('button', { name: 'Vale' }).click();
  }
  await host.getByRole('button', { name: /Control/ }).click();
  await shot(host, '08-control');
  await host.getByRole('button', { name: /Pausar/ }).click();
  await host.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await marcos.getByText('Partida en pausa').waitFor();
  for (const pose of [
    'brindis', 'campeona', 'dormida', 'olfateando', 'boton', 'patata', 'hueso', 'duelo', 'reloj',
    'interrogatorio', 'trampa', 'ruleta', 'caos', 'bomba', 'reves', 'bano', 'premio',
  ]) {
    const width = await marcos.evaluate(async (name) => {
      const img = new Image();
      img.src = new URL(`rocio/${name}.webp`, document.baseURI).href;
      await img.decode();
      return img.naturalWidth;
    }, pose);
    assert.ok(width > 0, `falta la imagen ${pose}`);
  }
  await shot(marcos, '09-pausa');
  await host.getByRole('button', { name: 'Reanudar' }).click();

  // Segunda ronda con empate a tres.
  await vote(host, 'Pablo');
  await vote(pablo, 'Marcos');
  await vote(marcos, 'Carlos');
  await host.getByText('¡Empate!').waitFor();
  for (const page of all) assert.equal(await page.locator('.question-card').count(), 1, 'solo la pregunta actual');
  await shot(host, '10-empate');

  await host.getByRole('button', { name: /Control/ }).click();
  await host.getByRole('button', { name: 'Finalizar partida' }).click();
  await host.getByRole('button', { name: 'Finalizar', exact: true }).click();
  await pablo.getByText('¡Se acabó!').waitFor();
  await pablo.waitForTimeout(3500);
  await shot(pablo, '11-final');
  await pablo.screenshot({ path: `${shots}12-final-completo.png`, fullPage: true });

  await host.getByRole('button', { name: 'Volver al lobby' }).click();
  await marcos.locator('.lobby').waitFor();

  // Salir desde otra partida terminada abre directamente «Crear sala».
  await host.getByRole('button', { name: 'Empezar partida' }).waitFor();
  for (const page of all) {
    for (const n of [0, 1, 2, 3]) {
      await page.getByRole('tab', { name: /Preguntas/ }).click();
      await page.locator('textarea').fill(`repita ${await page.title()} ${all.indexOf(page)}-${n}`);
      await page.getByRole('button', { name: 'Añadir pregunta' }).click();
      await page.locator('.question-list li').nth(n).waitFor();
    }
  }
  await host.getByRole('button', { name: 'Empezar partida' }).click();
  // En una partida nueva se vuelve a avisar del poder.
  for (const page of all) await page.getByRole('button', { name: 'Entendido' }).click();
  await host.getByRole('button', { name: /Control/ }).click();
  await host.getByRole('button', { name: 'Finalizar partida' }).click();
  await host.getByRole('button', { name: 'Finalizar', exact: true }).click();
  await marcos.getByRole('button', { name: 'Salir y crear una partida nueva' }).click();
  await marcos.getByRole('button', { name: 'Crear sala privada' }).waitFor();

  assert.deepEqual(problems, []);
  console.log(`✔ Partida completa en navegador. Capturas en ${shots}`);
} finally {
  if (problems.length) console.error(problems);
  await browser.close();
  await app.close();
}
