const { test, expect } = require('@playwright/test');

const fakePeer = () => {
  class FakeConnection {
    constructor(target) {
      this.peer = target;
      this.open = false;
      this.listeners = {};
      setTimeout(() => {
        this.open = true;
        this.emit('open');
      }, 10);
    }
    on(name, callback) {
      (this.listeners[name] ||= []).push(callback);
      return this;
    }
    emit(name, value) {
      (this.listeners[name] || []).forEach(callback => callback(value));
    }
    send() {}
    close() {
      this.open = false;
      this.emit('close');
    }
  }

  window.Peer = class FakePeer {
    constructor(id) {
      this.id = id || 'browser-test-peer';
      this.listeners = {};
      setTimeout(() => this.emit('open', this.id), 10);
    }
    on(name, callback) {
      (this.listeners[name] ||= []).push(callback);
      return this;
    }
    emit(name, value) {
      (this.listeners[name] || []).forEach(callback => callback(value));
    }
    connect(id) {
      return new FakeConnection(id);
    }
    destroy() {}
  };
};

test('Desktop Chromium: ServerWizard undo, multiplayer and cable menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(fakePeer);
  await page.goto('/server.html');

  const undo = page.locator('#wwUndoButton');
  const panel = page.locator('#wwMultiplayerPanel');
  await expect(undo).toBeVisible();
  await expect(undo).toBeDisabled();
  await expect(panel).toBeVisible();

  await panel.locator('summary').click();
  await expect(page.locator('.ww-mp-panel')).toBeVisible();
  await page.locator('#wwCreateRoom').click();
  await expect(page.locator('#wwRoomCodeRow')).toBeVisible();
  const roomCode = await page.locator('#wwRoomCode').textContent();
  expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

  await page.evaluate(() => {
    state.cables.set('browser-test-cable', {
      id: 'browser-test-cable',
      type: 'LAN',
      color: '#336699',
      fromDeviceId: 'missing-a',
      fromPortId: 'port-a',
      toDeviceId: 'missing-b',
      toPortId: 'port-b'
    });
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M 10 10 L 90 90');
    path.setAttribute('stroke', '#336699');
    path.setAttribute('stroke-width', '4');
    path.setAttribute('class', 'cable-path');
    path.dataset.cableId = 'browser-test-cable';
    path.style.pointerEvents = 'auto';
    document.getElementById('cableLayer').appendChild(path);
  });

  await page.locator('#cableLayer path[data-cable-id="browser-test-cable"]').click({ button: 'right' });
  await expect(page.locator('#wwCableMenu')).toBeVisible();
  await expect(page.locator('#wwCableColor')).toBeVisible();
  await page.locator('#wwCableShape').selectOption('orthogonal');
  await page.locator('#wwCableWidth').fill('7');
  await page.locator('#wwCableLabel').fill('Core link');
  await page.locator('#wwCableLabel').press('Tab');

  await expect.poll(() => page.evaluate(() => {
    const cable = state.cables.get('browser-test-cable');
    return [cable.shape, cable.width, cable.label];
  })).toEqual(['orthogonal', 7, 'Core link']);
  await expect(undo).toBeEnabled();

  await page.locator('#wwCableDelete').click();
  await expect.poll(() => page.evaluate(() => state.cables.has('browser-test-cable'))).toBe(false);
  await undo.click();
  await expect.poll(() => page.evaluate(() => {
    const cable = state.cables.get('browser-test-cable');
    return cable && [cable.shape, cable.width, cable.label];
  })).toEqual(['orthogonal', 7, 'Core link']);
  // Ten repeatable edit/undo debug rounds against the real browser app.
  for (let round = 0; round < 10; round += 1) {
    const before = await page.evaluate(() => {
      const cable = state.cables.get('browser-test-cable');
      return { color: cable.color, width: cable.width, shape: cable.shape, label: cable.label };
    });
    await page.evaluate(roundNumber => {
      const cable = state.cables.get('browser-test-cable');
      cable.color = roundNumber % 2 ? '#0f766e' : '#7c3aed';
      cable.width = roundNumber % 12 + 1;
      cable.shape = roundNumber % 2 ? 'straight' : 'curve';
      cable.label = 'Debug ' + (roundNumber + 1);
      saveState();
    }, round);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect.poll(() => page.evaluate(() => {
      const cable = state.cables.get('browser-test-cable');
      return { color: cable.color, width: cable.width, shape: cable.shape, label: cable.label };
    })).toEqual(before);
  }
});

test('Mobile Chromium: WireWizard panel fits and room code input is usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(fakePeer);
  await page.goto('/wire.html');

  await expect(page.locator('#wwUndoButton')).toBeVisible();
  const panel = page.locator('#wwMultiplayerPanel');
  await expect(panel).toBeVisible();
  await panel.locator('summary').click();
  const dropdown = page.locator('.ww-mp-panel');
  await expect(dropdown).toBeVisible();

  const bounds = await dropdown.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.width).toBeLessThanOrEqual(310);

  const joinCode = page.locator('#wwJoinCode');
  await joinCode.fill('ab12c3-xyz');
  await expect(joinCode).toHaveValue('AB12C3');

  await page.locator('#wwCreateRoom').click();
  await expect(page.locator('#wwRoomCodeRow')).toBeVisible();
  await expect(page.locator('#wwRoomCode')).toHaveText(/^[A-Z0-9]{6}$/);
});
test('App entry: enhancements load inside the main iframe', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/');
  const planner = page.frameLocator('#planner');
  await expect(planner.locator('#wwUndoButton')).toBeVisible();
  await expect(planner.locator('#wwMultiplayerPanel')).toBeVisible();
});

test('Multiplayer panel stays inside the viewport on tablet widths', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await page.goto('/wire.html');
  const panel = page.locator('#wwMultiplayerPanel');
  await expect(panel).toBeVisible();
  await panel.locator('summary').click();
  const box = page.locator('.ww-mp-panel');
  await expect(box).toBeVisible();
  const rect = await box.boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(820);
  expect(rect.y + rect.height).toBeLessThanOrEqual(900);
});

test('Multiplayer flyout opens on the right side of the work area', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto('/server.html');
  const toggle = page.locator('#wwMultiplayerPanel > summary');
  await toggle.click();
  const flyout = page.locator('#wwMultiplayerFlyout');
  await expect(flyout).toBeVisible();
  const rect = await flyout.boundingBox();
  expect(rect.x).toBeGreaterThan(800);
  expect(rect.x + rect.width).toBeLessThanOrEqual(1400);
  expect(rect.y).toBeGreaterThan(100);
  await page.locator('#wwCloseMp').click();
  await expect(flyout).toBeHidden();
});

test('Multiplayer flyout is anchored inside the canvas workspace', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  for (const route of ['/wire.html', '/server.html']) {
    await page.goto(route);
    await page.locator('#wwMultiplayerPanel > summary').click();
    const flyout = page.locator('#wwMultiplayerFlyout');
    await expect(flyout).toBeVisible();
    const box = await flyout.boundingBox();
    const area = await page.locator('.canvas-shell').boundingBox();
    expect(box.x).toBeGreaterThan(area.x + area.width * 0.55);
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
    expect(box.y).toBeGreaterThanOrEqual(area.y);
  }
});
