(() => {
  'use strict';

  if (window.__wireWizardEnhancementsReady) return;

  const MAX_HISTORY = 80;
  const PEER_PREFIX = 'ww-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const undoHistory = [];
  let applyingRemote = false;
  let lastSnapshot = '';
  let peer = null;
  let hostMode = false;
  let roomCode = '';
  let hostConnection = null;
  let syncedFromHost = false;
  const connections = new Map();

  const language = (de, en) => state.lang === 'en' ? en : de;
  const deepCopy = value => JSON.parse(JSON.stringify(value));
  const snapshotObject = () => ({
    lang: state.lang,
    theme: state.theme,
    zoom: state.zoom,
    devices: Array.from(state.devices.values()),
    cables: Array.from(state.cables.values()),
    selectedCableType: state.selectedCableType,
    nextCounter: state.nextCounter
  });
  const serialize = () => JSON.stringify(snapshotObject());

  const style = document.createElement('style');
  style.textContent = [
    '.ww-undo{white-space:nowrap}',
    '.ww-undo:disabled{opacity:.42;cursor:not-allowed}',
    '.ww-mp{position:relative;display:inline-flex;align-items:center;font:inherit;z-index:80}',
    '.ww-mp>summary{list-style:none;display:flex;align-items:center;gap:7px;cursor:pointer;min-height:34px;padding:0 10px;border:1px solid var(--border,#d8deea);border-radius:8px;background:var(--panel,#fff);color:var(--text,#1d2735);font-size:12px;font-weight:600;white-space:nowrap}',
    '.ww-mp>summary::-webkit-details-marker{display:none}',
    '.ww-mp>summary:after{content:"▾";opacity:.65}',
    '.ww-mp[open]>summary:after{content:"▴"}',
    '.ww-mp-status{width:7px;height:7px;border-radius:50%;background:#9ca3af}',
    '.ww-mp[data-connected="true"] .ww-mp-status{background:#16a34a}',
    '.ww-mp:not([open])>.ww-mp-panel{display:none}',
    '.ww-mp-panel[hidden]{display:none}',
    '.ww-mp-panel{position:fixed;left:auto;right:18px;top:28vh;width:min(320px,calc(100vw - 28px));max-height:calc(100dvh - 170px);overflow:auto;padding:12px;border:1px solid var(--border,#d8deea);border-radius:11px;background:var(--panel,#fff);color:var(--text,#1d2735);box-shadow:0 12px 32px #0003;display:grid;gap:10px;z-index:99999}',
    '.ww-mp-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;font-weight:700}',
    '.ww-mp-head button{width:30px;min-width:30px;padding:0;font-size:18px}',
    '.ww-mp-panel button,.ww-cable-menu button{min-height:32px;padding:6px 9px;border:1px solid var(--border,#d8deea);border-radius:7px;background:var(--panel-soft,#f5f7fb);color:var(--text,#1d2735);font:600 12px Arial,sans-serif;cursor:pointer}',
    '.ww-mp-panel button.primary{background:var(--primary,#316be8);border-color:var(--primary,#316be8);color:#fff}',
    '.ww-mp-row{display:flex;align-items:center;gap:7px;min-width:0}',
    '.ww-mp-row>*{min-width:0}',
    '.ww-mp-row input{width:100%;height:34px;padding:5px 8px;border:1px solid var(--border,#d8deea);border-radius:7px;background:var(--panel-soft,#f5f7fb);color:var(--text,#1d2735);font:13px inherit}',
    '.ww-mp-code{font:700 19px ui-monospace,monospace;letter-spacing:3px;padding:7px 10px;border-radius:7px;background:var(--panel-soft,#f5f7fb);text-align:center;flex:1}',
    '.ww-mp-note{font-size:11px;line-height:1.4;color:var(--muted,#6b7280)}',
    '.ww-mp-status-text{font-size:12px;color:var(--muted,#6b7280)}',
    '.ww-cable-menu{position:fixed;z-index:100000;width:244px;padding:12px;display:grid;gap:9px;border:1px solid var(--border,#d8deea);border-radius:10px;background:var(--panel,#fff);color:var(--text,#1d2735);box-shadow:0 14px 40px #0003;font:12px Arial,sans-serif}',
    '.ww-cable-menu h3{margin:0;font-size:13px}',
    '.ww-cable-field{display:grid;gap:4px}',
    '.ww-cable-field label{font-size:11px;color:var(--muted,#6b7280)}',
    '.ww-cable-field input,.ww-cable-field select{width:100%;min-height:32px;padding:5px 7px;border:1px solid var(--border,#d8deea);border-radius:6px;background:var(--panel-soft,#f5f7fb);color:var(--text,#1d2735);font:12px Arial,sans-serif}',
    '.ww-cable-actions{display:flex;justify-content:space-between;gap:7px}',
    '.ww-cable-menu .danger{color:#dc2626;border-color:#efb5b5}',
    '.ww-cable-label{font:600 11px Arial,sans-serif;fill:var(--text,#263346);stroke:var(--panel,#fff);stroke-width:3px;paint-order:stroke;pointer-events:none;text-anchor:middle}',
    '@media(max-width:700px){.ww-mp>summary{padding:0 8px}.ww-undo{padding:7px 9px;font-size:12px}}'
  ].join('\n');
  document.head.appendChild(style);

  function addControls() {
    const right = document.querySelector('.topbar-right');
    if (!right || document.getElementById('wwUndoButton')) return;

    const undo = document.createElement('button');
    undo.type = 'button';
    undo.id = 'wwUndoButton';
    undo.className = 'button ww-undo';
    undo.textContent = language('↶ Rückgängig', '↶ Undo');
    undo.title = language('Letzte Änderung rückgängig (Strg+Z)', 'Undo last change (Ctrl+Z)');
    undo.disabled = true;
    undo.addEventListener('click', undoLastChange);
    right.insertBefore(undo, right.firstChild);

    const panel = document.createElement('details');
    panel.className = 'ww-mp';
    panel.id = 'wwMultiplayerPanel';
    panel.innerHTML =
      '<summary><span class="ww-mp-status"></span><span>Multiplayer</span></summary>' +
      '<div class="ww-mp-panel" id="wwMultiplayerFlyout" hidden>' +
        '<div class="ww-mp-head"><span>Multiplayer</span><button type="button" id="wwCloseMp" aria-label="' + language('Schließen', 'Close') + '">×</button></div>' +
        '<div class="ww-mp-note">' + language('Teile das Projekt live mit anderen Geräten.', 'Share this project live with other devices.') + '</div>' +
        '<button type="button" class="primary" id="wwCreateRoom">' + language('Raum erstellen', 'Create room') + '</button>' +
        '<div id="wwRoomCodeRow" class="ww-mp-row" hidden><div id="wwRoomCode" class="ww-mp-code"></div><button type="button" id="wwCopyCode">' + language('Kopieren', 'Copy') + '</button></div>' +
        '<div class="ww-mp-row"><input id="wwJoinCode" maxlength="6" autocomplete="off" placeholder="' + language('6-stelliger Code', '6-character code') + '" aria-label="' + language('Beitrittscode', 'Join code') + '"><button type="button" id="wwJoinRoom">' + language('Beitreten', 'Join') + '</button></div>' +
        '<div class="ww-mp-row"><button type="button" id="wwLeaveRoom" hidden>' + language('Verbindung trennen', 'Disconnect') + '</button><span id="wwPeerCount" class="ww-mp-note"></span></div>' +
        '<div id="wwMpStatus" class="ww-mp-status-text" role="status">' + language('Nicht verbunden', 'Not connected') + '</div>' +
      '</div>';
    right.insertBefore(panel, undo.nextSibling);
    const flyout = panel.querySelector('.ww-mp-panel');
    // Keep the flyout out of the toolbar/sidebar layout and pin it to the viewport.
    document.body.appendChild(flyout);
    const placePanel = () => {
      if (!panel.open) return;
      flyout.hidden = false;
      flyout.style.setProperty('position', 'fixed', 'important');
      flyout.style.setProperty('left', 'auto', 'important');
      flyout.style.setProperty('right', '18px', 'important');
      flyout.style.setProperty('top', '28vh', 'important');
      flyout.style.setProperty('width', 'min(320px, calc(100vw - 28px))', 'important');
      flyout.style.setProperty('max-height', 'calc(100dvh - 170px)', 'important');
      flyout.style.setProperty('overflow', 'auto', 'important');
      flyout.style.setProperty('z-index', '999999', 'important');
    };
    panel.addEventListener('toggle', () => { flyout.hidden = !panel.open; placePanel(); });
    document.getElementById('wwCloseMp').addEventListener('click', () => { panel.open = false; flyout.hidden = true; });
    window.addEventListener('resize', placePanel);

    document.getElementById('wwCreateRoom').addEventListener('click', createRoom);
    document.getElementById('wwJoinRoom').addEventListener('click', joinRoom);
    document.getElementById('wwLeaveRoom').addEventListener('click', leaveRoom);
    document.getElementById('wwCopyCode').addEventListener('click', copyRoomCode);
    document.getElementById('wwJoinCode').addEventListener('input', event => {
      event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });
  }

  function updateUndoButton() {
    const button = document.getElementById('wwUndoButton');
    if (button) button.disabled = undoHistory.length === 0;
  }

  function updateMultiplayerUI(message) {
    const panel = document.getElementById('wwMultiplayerPanel');
    if (!panel) return;
    const connected = hostMode ? connections.size > 0 : Boolean(hostConnection && hostConnection.open);
    panel.dataset.connected = String(connected);
    const status = document.getElementById('wwMpStatus');
    const count = document.getElementById('wwPeerCount');
    const leave = document.getElementById('wwLeaveRoom');
    if (status && message) status.textContent = message;
    if (count) count.textContent = hostMode
      ? language(connections.size + ' verbunden', connections.size + ' connected')
      : (connected ? language('Verbunden', 'Connected') : '');
    if (leave) leave.hidden = !peer;
  }

  function makeCode() {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, value => CODE_CHARS[value % CODE_CHARS.length]).join('');
  }

  function loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    if (window.__wirePeerLoading) return window.__wirePeerLoading;
    window.__wirePeerLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('PeerJS konnte nicht geladen werden.'));
      document.head.appendChild(script);
    });
    return window.__wirePeerLoading;
  }

  function reportPeerError(error) {
    const message = error && (error.type === 'unavailable-id'
      ? language('Dieser Raumcode ist bereits vergeben. Erstelle einen neuen Raum.', 'That room code is already in use. Create a new room.')
      : error.type === 'peer-unavailable'
        ? language('Raum nicht gefunden. Prüfe den Code.', 'Room not found. Check the code.')
        : language('Verbindungsfehler: ' + (error.message || error.type || 'unbekannt'), 'Connection error: ' + (error.message || error.type || 'unknown')));
    updateMultiplayerUI(message);
    console.warn('[WireWizard Multiplayer]', error);
  }

  function openDataConnection(connection) {
    if (!connection) return;
    if (hostMode) connections.set(connection.peer, connection);
    else hostConnection = connection;

    connection.on('open', () => {
      if (hostMode) sendTo(connection, { type: 'project', project: snapshotObject() });
      updateMultiplayerUI(language('Verbunden – Änderungen werden live übertragen.', 'Connected – changes are syncing live.'));
    });
    connection.on('data', message => {
      if (!message || message.type !== 'project' || !message.project) return;
      if (hostMode) {
        if (JSON.stringify(message.project) !== lastSnapshot && lastSnapshot) {
          undoHistory.push(lastSnapshot);
          if (undoHistory.length > MAX_HISTORY) undoHistory.shift();
          updateUndoButton();
        }
        applyProject(message.project);
        broadcastProject(connection);
      } else {
        applyProject(message.project);
      }
    });
    connection.on('close', () => {
      connections.delete(connection.peer);
      if (hostConnection === connection) hostConnection = null;
      updateMultiplayerUI(language('Verbindung getrennt.', 'Connection closed.'));
    });
    connection.on('error', reportPeerError);
  }

  function sendTo(connection, message) {
    if (connection && connection.open) {
      try { connection.send(message); } catch (error) { reportPeerError(error); }
    }
  }

  function broadcastProject(exceptConnection) {
    const message = { type: 'project', project: snapshotObject() };
    if (hostMode) {
      connections.forEach(connection => {
        if (connection !== exceptConnection) sendTo(connection, message);
      });
    } else if (syncedFromHost) {
      sendTo(hostConnection, message);
    }
  }

  async function createRoom() {
    leaveRoom(false);
    updateMultiplayerUI(language('PeerJS wird geladen …', 'Loading PeerJS …'));
    try {
      await loadPeerJS();
      hostMode = true;
      syncedFromHost = true;
      roomCode = makeCode();
      const roomRow = document.getElementById('wwRoomCodeRow');
      document.getElementById('wwRoomCode').textContent = roomCode;
      roomRow.hidden = false;
      peer = new Peer(PEER_PREFIX + roomCode.toLowerCase(), { debug: 0 });
      peer.on('open', () => updateMultiplayerUI(language('Raum bereit. Teile den Code.', 'Room ready. Share the code.')));
      peer.on('connection', openDataConnection);
      peer.on('error', reportPeerError);
      peer.on('disconnected', () => updateMultiplayerUI(language('Verbindung zum Signaling getrennt.', 'Signaling connection lost.')));
    } catch (error) {
      reportPeerError(error);
    }
  }

  async function joinRoom() {
    const code = document.getElementById('wwJoinCode').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      updateMultiplayerUI(language('Bitte einen gültigen 6-stelligen Code eingeben.', 'Enter a valid 6-character code.'));
      return;
    }
    leaveRoom(false);
    updateMultiplayerUI(language('Verbinde mit Raum ' + code + ' …', 'Connecting to room ' + code + ' …'));
    try {
      await loadPeerJS();
      hostMode = false;
      syncedFromHost = false;
      roomCode = code;
      peer = new Peer(undefined, { debug: 0 });
      peer.on('open', () => {
        hostConnection = peer.connect(PEER_PREFIX + code.toLowerCase(), { reliable: true });
        openDataConnection(hostConnection);
      });
      peer.on('error', reportPeerError);
      peer.on('disconnected', () => updateMultiplayerUI(language('Verbindung zum Signaling getrennt.', 'Signaling connection lost.')));
    } catch (error) {
      reportPeerError(error);
    }
  }

  function leaveRoom(showMessage = true) {
    connections.forEach(connection => {
      try { connection.close(); } catch (_) {}
    });
    connections.clear();
    if (hostConnection) {
      try { hostConnection.close(); } catch (_) {}
    }
    hostConnection = null;
    if (peer) {
      try { peer.destroy(); } catch (_) {}
    }
    peer = null;
    hostMode = false;
    syncedFromHost = false;
    roomCode = '';
    const row = document.getElementById('wwRoomCodeRow');
    if (row) row.hidden = true;
    updateMultiplayerUI(showMessage ? language('Verbindung getrennt.', 'Disconnected.') : language('Nicht verbunden', 'Not connected'));
  }

  function copyRoomCode() {
    if (!roomCode) return;
    const clipboard = navigator.clipboard;
    if (clipboard && clipboard.writeText) {
      clipboard.writeText(roomCode).then(
        () => updateMultiplayerUI(language('Raumcode kopiert.', 'Room code copied.')),
        () => window.prompt(language('Raumcode kopieren:', 'Copy room code:'), roomCode)
      );
    } else {
      window.prompt(language('Raumcode kopieren:', 'Copy room code:'), roomCode);
    }
  }

  function applyProject(project) {
    if (!project || !Array.isArray(project.devices) || !Array.isArray(project.cables)) return;
    closeCableMenu();
    applyingRemote = true;
    try {
      if (!hostMode) syncedFromHost = true;
      state.lang = project.lang === 'en' ? 'en' : 'de';
      state.theme = project.theme === 'dark' ? 'dark' : 'light';
      state.zoom = Number.isFinite(Number(project.zoom)) ? clamp(Number(project.zoom), MIN_ZOOM, MAX_ZOOM) : 1;
      state.selectedCableType = project.selectedCableType || 'LAN';
      state.nextCounter = Math.max(1, Number(project.nextCounter) || 1);
      state.devices = new Map(project.devices.filter(item => item && item.id).map(item => [item.id, deepCopy(item)]));
      state.cables = new Map(project.cables.filter(item => item && item.id).map(item => [item.id, deepCopy(item)]));
      state.selectedDeviceId = null;
      state.selectedCableId = null;
      state.selectedPort = null;
      ensurePortCableIds();
      baseSaveState();
      applyZoom(false);
      render();
      lastSnapshot = serialize();
    } finally {
      applyingRemote = false;
    }
  }

  function decorateCablePaths() {
    const paths = Array.from(ui.cableLayer.querySelectorAll('path.cable-path'));
    const visible = [];
    state.cables.forEach(cable => {
      const a = getDeviceById(cable.fromDeviceId);
      const b = getDeviceById(cable.toDeviceId);
      const ap = a ? getPortById(cable.fromDeviceId, cable.fromPortId) : null;
      const bp = b ? getPortById(cable.toDeviceId, cable.toPortId) : null;
      if (a && b && ap && bp) visible.push({ cable, start: getPortWorldPosition(a, ap), end: getPortWorldPosition(b, bp) });
    });

    visible.forEach((item, index) => {
      const path = paths[index];
      if (!path) return;
      const cable = item.cable;
      const start = item.start;
      const end = item.end;
      const shape = cable.shape || 'curve';
      let d = pathBetweenPorts(start, end);
      if (shape === 'straight') d = 'M ' + start.x + ' ' + start.y + ' L ' + end.x + ' ' + end.y;
      if (shape === 'orthogonal') {
        const middle = (start.x + end.x) / 2;
        d = 'M ' + start.x + ' ' + start.y + ' L ' + middle + ' ' + start.y + ' L ' + middle + ' ' + end.y + ' L ' + end.x + ' ' + end.y;
      }
      path.dataset.cableId = cable.id;
      path.setAttribute('d', d);
      path.setAttribute('stroke', cable.color || getCableColor(cable.type));
      path.setAttribute('stroke-width', String(Math.max(1, Math.min(14, Number(cable.width) || (state.selectedCableId === cable.id ? 6 : 4)))));
      path.setAttribute('aria-label', cable.label || getCableTypeLabel(cable.type));
      const title = path.querySelector('title');
      if (title) title.textContent = cable.label || getCableTypeLabel(cable.type);

      if (cable.label) {
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('class', 'ww-cable-label');
        label.setAttribute('x', String((start.x + end.x) / 2));
        label.setAttribute('y', String((start.y + end.y) / 2 - 7));
        label.textContent = cable.label;
        ui.cableLayer.appendChild(label);
      }
    });
  }

  function openCableMenu(cable, x, y) {
    closeCableMenu();
    const menu = document.createElement('div');
    menu.className = 'ww-cable-menu';
    menu.id = 'wwCableMenu';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', language('Kabel bearbeiten', 'Edit cable'));
    const currentShape = cable.shape || 'curve';
    menu.innerHTML =
      '<h3>' + language('Kabel bearbeiten', 'Edit cable') + '</h3>' +
      '<div class="ww-cable-field"><label>' + language('Farbe', 'Color') + '</label><input id="wwCableColor" type="color"></div>' +
      '<div class="ww-cable-field"><label>' + language('Breite (1–12 px)', 'Width (1–12 px)') + '</label><input id="wwCableWidth" type="number" min="1" max="12" step="1"></div>' +
      '<div class="ww-cable-field"><label>' + language('Verlauf', 'Shape') + '</label><select id="wwCableShape"><option value="curve">' + language('Kurve', 'Curve') + '</option><option value="straight">' + language('Gerade', 'Straight') + '</option><option value="orthogonal">' + language('Rechtwinklig', 'Orthogonal') + '</option></select></div>' +
      '<div class="ww-cable-field"><label>' + language('Beschriftung', 'Label') + '</label><input id="wwCableLabel" type="text" maxlength="48" placeholder="' + language('Optionaler Text', 'Optional text') + '"></div>' +
      '<div class="ww-cable-actions"><button type="button" class="danger" id="wwCableDelete">' + language('Löschen', 'Delete') + '</button><button type="button" id="wwCableClose">' + language('Schließen', 'Close') + '</button></div>';
    document.body.appendChild(menu);
    menu.querySelector('#wwCableColor').value = cable.color || getCableColor(cable.type);
    menu.querySelector('#wwCableWidth').value = String(cable.width || 4);
    menu.querySelector('#wwCableShape').value = currentShape;
    menu.querySelector('#wwCableLabel').value = cable.label || '';
    const rect = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) + 'px';

    const commit = () => {
      cable.color = menu.querySelector('#wwCableColor').value;
      cable.width = Math.max(1, Math.min(12, Number(menu.querySelector('#wwCableWidth').value) || 4));
      cable.shape = menu.querySelector('#wwCableShape').value;
      cable.label = menu.querySelector('#wwCableLabel').value.trim();
      saveState();
      render();
    };
    ['change'].forEach(type => {
      menu.querySelector('#wwCableColor').addEventListener(type, commit);
      menu.querySelector('#wwCableWidth').addEventListener(type, commit);
      menu.querySelector('#wwCableShape').addEventListener(type, commit);
    });
    menu.querySelector('#wwCableLabel').addEventListener('change', commit);
    menu.querySelector('#wwCableDelete').addEventListener('click', () => {
      state.selectedCableId = cable.id;
      deleteSelectedCable();
      closeCableMenu();
    });
    menu.querySelector('#wwCableClose').addEventListener('click', closeCableMenu);
  }

  function closeCableMenu() {
    const menu = document.getElementById('wwCableMenu');
    if (menu) menu.remove();
  }

  function installCableMenu() {
    ui.cableLayer.addEventListener('contextmenu', event => {
      const path = event.target.closest && event.target.closest('path.cable-path');
      if (!path || !path.dataset.cableId) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const cable = state.cables.get(path.dataset.cableId);
      if (!cable) return;
      state.selectedCableId = cable.id;
      openCableMenu(cable, event.clientX, event.clientY);
    }, true);

    document.addEventListener('pointerdown', event => {
      const menu = document.getElementById('wwCableMenu');
      if (menu && !menu.contains(event.target)) closeCableMenu();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeCableMenu();
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        const tag = event.target && event.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable) return;
        event.preventDefault();
        undoLastChange();
      }
    });
  }

  const baseSaveState = saveState;
  saveState = function () {
    const next = serialize();
    if (!applyingRemote && lastSnapshot && next !== lastSnapshot) {
      undoHistory.push(lastSnapshot);
      if (undoHistory.length > MAX_HISTORY) undoHistory.shift();
    }
    baseSaveState();
    lastSnapshot = serialize();
    updateUndoButton();
    if (!applyingRemote && peer && (hostMode || syncedFromHost)) broadcastProject();
  };

  const baseRender = render;
  render = function () {
    baseRender();
    decorateCablePaths();
  };

  function init() {
    lastSnapshot = serialize();
    addControls();
    installCableMenu();
    render();
    updateUndoButton();
    updateMultiplayerUI(language('Nicht verbunden', 'Not connected'));
  }

  function undoLastChange() {
    if (!undoHistory.length) return;
    const previous = undoHistory.pop();
    applyProject(JSON.parse(previous));
    updateUndoButton();
    if (peer) broadcastProject();
  }

  window.addEventListener('beforeunload', () => {
    if (peer) leaveRoom(false);
  });

  init();
  window.__wireWizardEnhancementsReady = true;
})();