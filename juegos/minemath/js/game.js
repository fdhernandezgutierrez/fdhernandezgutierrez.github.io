(function (root) {
  'use strict';

  const { DIFFICULTIES, BIOMES, PICKAXES, PETS, ORE_META } = root.MineMath.Data;
  const SFX = root.MineMath.Audio;
  const Sprites = root.MineMath.Sprites;

  const STORAGE_KEY = 'minemath_bloques_v3';
  const COLS = 13;
  const ROWS = 9;
  const TILE = 48;
  const PORTAL_GOAL = 5;

  const DEFAULT_STATE = {
    emeralds: 0,
    pickaxeTier: 0,
    unlockedPets: [],
    activePet: null,
    unlockedBiome: 0,
    currentBiome: 0,
    difficulty: 'easy',
    tableMode: 'biome',
    halfHearts: 10,
    combo: 0,
    blocksMinedInBiome: 0,
    soundOn: true
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        emeralds: Math.max(0, Number(parsed.emeralds) || 0),
        pickaxeTier: Math.min(PICKAXES.length - 1, Math.max(0, Number(parsed.pickaxeTier) || 0)),
        unlockedPets: Array.isArray(parsed.unlockedPets) ? parsed.unlockedPets.filter(p => PETS.some(x => x.id === p)) : [],
        activePet: PETS.some(x => x.id === parsed.activePet) ? parsed.activePet : null,
        unlockedBiome: Math.min(BIOMES.length - 1, Math.max(0, Number(parsed.unlockedBiome) || 0)),
        currentBiome: Math.min(BIOMES.length - 1, Math.max(0, Number(parsed.currentBiome) || 0)),
        difficulty: DIFFICULTIES[parsed.difficulty] ? parsed.difficulty : 'easy',
        tableMode: typeof parsed.tableMode === 'string' ? parsed.tableMode : 'biome',
        halfHearts: Math.min(10, Math.max(1, Number(parsed.halfHearts) || 10)),
        combo: Math.max(0, Number(parsed.combo) || 0),
        blocksMinedInBiome: Math.max(0, Number(parsed.blocksMinedInBiome) || 0),
        soundOn: parsed.soundOn !== false
      };
    } catch (err) {
      return Object.assign({}, DEFAULT_STATE);
    }
  }

  let state = loadState();
  if (state.currentBiome > state.unlockedBiome) state.currentBiome = state.unlockedBiome;
  SFX.setEnabled(state.soundOn);

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {}
  }

  const $ = (id) => document.getElementById(id);

  let toastTimer = null;
  function showToast(msg) {
    const bar = $('toastBar');
    bar.textContent = msg;
    bar.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => bar.classList.remove('show'), 2600);
  }

  const worldCanvas = $('worldCanvas');
  const wCtx = worldCanvas.getContext('2d');

  let grid = [];
  let particles = [];
  let floatTexts = [];
  let worldTime = 0;
  let superPickCharges = 0;
  let modalOpen = false;
  let activeChallenge = null;
  let answerLocked = false;
  let stepCooldown = 0;
  let dragSession = null;

  const player = {
    gx: 2,
    gy: 4,
    px: 2 * TILE,
    py: 4 * TILE,
    dirX: 1,
    dirY: 0,
    path: [],
    pendingAction: null,
    swingTimer: 0,
    walkBob: 0
  };

  const petPos = {
    gx: 1,
    gy: 4,
    px: 1 * TILE,
    py: 4 * TILE
  };

  function getDiff() {
    return DIFFICULTIES[state.difficulty] || DIFFICULTIES.easy;
  }

  function isWalkable(c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    return grid[r][c].type === 'floor';
  }

  function isInteractive(c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const t = grid[r][c].type;
    return t === 'ore' || t === 'crafting' || t === 'pedestal' || t === 'chest' || t === 'portal';
  }

  function bfsPath(startC, startR, goalC, goalR) {
    const queue = [[startC, startR]];
    const visited = new Set([startC + ',' + startR]);
    const parent = new Map();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    while (queue.length > 0) {
      const [cx, cy] = queue.shift();
      if (cx === goalC && cy === goalR) {
        const path = [];
        let cur = cx + ',' + cy;
        while (cur !== startC + ',' + startR) {
          const parts = cur.split(',').map(Number);
          path.unshift({ x: parts[0], y: parts[1] });
          cur = parent.get(cur);
        }
        return path;
      }
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const key = nx + ',' + ny;
        if (!visited.has(key) && isWalkable(nx, ny)) {
          visited.add(key);
          parent.set(key, cx + ',' + cy);
          queue.push([nx, ny]);
        }
      }
    }
    return null;
  }

  function findNearestAdjacentPath(targetC, targetR) {
    const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    let best = null;
    for (const [dx, dy] of dirs) {
      const ax = targetC + dx;
      const ay = targetR + dy;
      if (ax === player.gx && ay === player.gy) return [];
      if (isWalkable(ax, ay)) {
        const p = bfsPath(player.gx, player.gy, ax, ay);
        if (p && (!best || p.length < best.length)) best = p;
      }
    }
    return best;
  }

  function generateCave(resetPlayer) {
    const biome = BIOMES[state.currentBiome];
    const diff = getDiff();
    grid = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const isBorder = r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1;
        row.push({ type: isBorder ? 'wall' : 'floor' });
      }
      grid.push(row);
    }

    grid[1][1] = { type: 'crafting' };
    grid[1][6] = { type: 'pedestal', active: true };
    grid[7][6] = { type: 'chest', active: true };
    grid[4][11] = { type: 'portal' };

    if (resetPlayer) {
      player.gx = 2;
      player.gy = 4;
      player.px = 2 * TILE;
      player.py = 4 * TILE;
      player.path = [];
      player.pendingAction = null;
      petPos.gx = 1;
      petPos.gy = 4;
      petPos.px = 1 * TILE;
      petPos.py = 4 * TILE;
    }

    const forbidden = new Set([
      '1,1', '2,1', '1,2',
      '6,1', '6,2', '5,1', '7,1',
      '6,7', '6,6', '5,7', '7,7',
      '11,4', '10,4', '11,3', '11,5',
      player.gx + ',' + player.gy,
      (player.gx + 1) + ',' + player.gy,
      (player.gx - 1) + ',' + player.gy,
      player.gx + ',' + (player.gy + 1),
      player.gx + ',' + (player.gy - 1)
    ]);

    let placed = 0;
    let attempts = 0;
    while (placed < 12 && attempts < 140) {
      attempts++;
      const c = 1 + Math.floor(Math.random() * (COLS - 2));
      const r = 1 + Math.floor(Math.random() * (ROWS - 2));
      const key = c + ',' + r;
      if (grid[r][c].type !== 'floor' || forbidden.has(key)) continue;

      const oreType = biome.ores[Math.floor(Math.random() * biome.ores.length)];
      const hardened = Math.random() < diff.hardenedChance;
      grid[r][c] = {
        type: 'ore',
        oreType,
        maxHp: hardened ? 2 : 1,
        hp: hardened ? 2 : 1,
        hardened
      };

      const reachable =
        findNearestAdjacentPath(11, 4) !== null &&
        findNearestAdjacentPath(1, 1) !== null &&
        findNearestAdjacentPath(6, 7) !== null &&
        findNearestAdjacentPath(6, 1) !== null;

      if (reachable) placed++;
      else grid[r][c] = { type: 'floor' };
    }
  }

  function spawnParticles(cx, cy, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 3.4;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.6,
        size: 4 + Math.floor(Math.random() * 5),
        color,
        life: 26 + Math.floor(Math.random() * 18)
      });
    }
  }

  function spawnFloatText(x, y, text, color) {
    floatTexts.push({ x, y, text, color, life: 52 });
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function generateQuestion() {
    let tablePool;
    if (state.tableMode !== 'biome') {
      const fixed = parseInt(state.tableMode, 10);
      tablePool = [isNaN(fixed) ? 2 : fixed];
    } else {
      tablePool = BIOMES[state.currentBiome].tables;
    }

    const base = tablePool[Math.floor(Math.random() * tablePool.length)];
    const factor = 1 + Math.floor(Math.random() * 10);
    const swap = Math.random() < 0.45;
    const a = swap ? factor : base;
    const b = swap ? base : factor;
    const ans = a * b;
    const ansStr = String(ans);

    const diff = getDiff();
    const resultDigits = ansStr.split('');
    const pool = shuffleArray(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    const extras = [];

    for (const d of pool) {
      if (extras.length >= diff.extraDigits) break;
      if (!resultDigits.includes(d)) extras.push(d);
    }
    for (const d of pool) {
      if (extras.length >= diff.extraDigits) break;
      extras.push(d);
    }

    const rawDigits = shuffleArray(resultDigits.concat(extras));
    const tiles = rawDigits.map((digit, index) => ({
      id: index,
      digit
    }));

    return {
      a,
      b,
      ans,
      ansStr,
      tiles,
      slots: new Array(ansStr.length).fill(null)
    };
  }

  function getTileById(tileId) {
    if (!activeChallenge || tileId === null) return null;
    return activeChallenge.q.tiles.find(t => t.id === tileId) || null;
  }

  function renderChallengeBlockIcon(target) {
    const cv = $('challengeBlockCanvas');
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (target.kind === 'ore') {
      const cell = grid[target.r][target.c];
      Sprites.drawOreSprite(ctx, cell.oreType, 4, 4, 68, cell.hardened);
    } else if (target.kind === 'pedestal') {
      Sprites.drawPickaxeIcon(cv, 4);
    } else if (target.kind === 'chest') {
      Sprites.drawChestIcon(cv);
    }
  }

  function cleanupDragGhost() {
    if (dragSession && dragSession.ghostEl && dragSession.ghostEl.parentNode) {
      dragSession.ghostEl.parentNode.removeChild(dragSession.ghostEl);
    }
    document.querySelectorAll('.drop-slot.drag-over').forEach(el => el.classList.remove('drag-over'));
    document.querySelectorAll('.dragging-source').forEach(el => el.classList.remove('dragging-source'));
    dragSession = null;
  }

  function findDropSlotUnderPointer(clientX, clientY) {
    const slotEls = $('dropSlotsContainer').querySelectorAll('.drop-slot');
    for (let i = 0; i < slotEls.length; i++) {
      const rect = slotEls[i].getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return { index: i, el: slotEls[i] };
      }
    }
    return null;
  }

  function startTilePointer(e, tileId, sourceSlotIndex, sourceEl) {
    if (answerLocked || !activeChallenge) return;
    e.preventDefault();
    cleanupDragGhost();

    const tile = getTileById(tileId);
    if (!tile) return;

    dragSession = {
      tileId,
      digit: tile.digit,
      sourceSlotIndex,
      sourceEl,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
      ghostEl: null
    };
  }

  window.addEventListener('pointermove', (e) => {
    if (!dragSession) return;
    const dx = e.clientX - dragSession.startX;
    const dy = e.clientY - dragSession.startY;

    if (!dragSession.dragging && Math.hypot(dx, dy) > 6) {
      dragSession.dragging = true;
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.textContent = dragSession.digit;
      document.body.appendChild(ghost);
      dragSession.ghostEl = ghost;
      if (dragSession.sourceEl) dragSession.sourceEl.classList.add('dragging-source');
    }

    if (dragSession.dragging && dragSession.ghostEl) {
      dragSession.ghostEl.style.left = e.clientX + 'px';
      dragSession.ghostEl.style.top = e.clientY + 'px';

      document.querySelectorAll('.drop-slot.drag-over').forEach(el => el.classList.remove('drag-over'));
      const hit = findDropSlotUnderPointer(e.clientX, e.clientY);
      if (hit) hit.el.classList.add('drag-over');
    }
  });

  function finishDrag(e) {
    if (!dragSession || !activeChallenge) {
      cleanupDragGhost();
      return;
    }

    const session = dragSession;
    const slots = activeChallenge.q.slots;
    const wasDragging = session.dragging;
    cleanupDragGhost();

    if (wasDragging) {
      const hit = findDropSlotUnderPointer(e.clientX, e.clientY);
      if (hit) {
        const targetIdx = hit.index;
        if (session.sourceSlotIndex !== null) {
          const prevTargetTile = slots[targetIdx];
          slots[targetIdx] = session.tileId;
          slots[session.sourceSlotIndex] = prevTargetTile;
        } else {
          slots[targetIdx] = session.tileId;
        }
        SFX.click();
      } else if (session.sourceSlotIndex !== null) {
        slots[session.sourceSlotIndex] = null;
        SFX.click();
      }
    } else {
      if (session.sourceSlotIndex !== null) {
        slots[session.sourceSlotIndex] = null;
        SFX.click();
      } else {
        const emptyIdx = slots.indexOf(null);
        if (emptyIdx !== -1) {
          slots[emptyIdx] = session.tileId;
          SFX.click();
        }
      }
    }

    renderDragPuzzle();
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', cleanupDragGhost);

  function renderDragPuzzle(statusClass) {
    if (!activeChallenge) return;
    const q = activeChallenge.q;
    $('questionExpr').textContent = q.a + ' × ' + q.b + ' =';

    const slotsWrap = $('dropSlotsContainer');
    slotsWrap.replaceChildren();
    q.slots.forEach((tileId, idx) => {
      const slotEl = document.createElement('div');
      slotEl.className = 'drop-slot';
      if (tileId !== null) {
        const tile = getTileById(tileId);
        slotEl.classList.add('filled');
        slotEl.textContent = tile ? tile.digit : '';
        slotEl.addEventListener('pointerdown', (e) => startTilePointer(e, tileId, idx, slotEl));
      }
      if (statusClass) slotEl.classList.add(statusClass);
      slotsWrap.appendChild(slotEl);
    });

    const usedIds = new Set(q.slots.filter(id => id !== null));
    const bankWrap = $('digitBank');
    bankWrap.replaceChildren();
    q.tiles.forEach((tile) => {
      const tileEl = document.createElement('div');
      tileEl.className = 'digit-tile';
      tileEl.textContent = tile.digit;
      if (usedIds.has(tile.id)) {
        tileEl.classList.add('used');
      } else {
        tileEl.addEventListener('pointerdown', (e) => startTilePointer(e, tile.id, null, tileEl));
      }
      bankWrap.appendChild(tileEl);
    });

    const allFilled = q.slots.every(id => id !== null);
    $('checkAnswerBtn').disabled = answerLocked || !allFilled;
    $('clearSlotsBtn').disabled = answerLocked || q.slots.every(id => id === null);
  }

  function openChallenge(target) {
    modalOpen = true;
    activeChallenge = { target, q: generateQuestion() };
    answerLocked = false;
    $('hintBox').classList.remove('visible');
    $('challengeFeedback').textContent = '';

    const diff = getDiff();
    $('dragInstruction').textContent =
      'Nivel ' + diff.label + ' (+' + diff.extraDigits + ' extras): arrastra los números a las casillas.';

    const titleEl = $('challengeTitle');
    const resLabel = $('resistanceLabel');
    const resFill = $('resistanceFill');

    if (target.kind === 'ore') {
      const cell = grid[target.r][target.c];
      const meta = ORE_META[cell.oreType];
      titleEl.textContent = (cell.hardened ? '★ ' : '') + meta.name;
      const pct = Math.round((cell.hp / cell.maxHp) * 100);
      resLabel.textContent = 'Resistencia del bloque: ' + pct + '%';
      resFill.style.width = pct + '%';
    } else if (target.kind === 'pedestal') {
      titleEl.textContent = 'Pedestal del Super Pico x2';
      resLabel.textContent = 'Arma el resultado para activar poder x2';
      resFill.style.width = '100%';
    } else if (target.kind === 'chest') {
      titleEl.textContent = 'Cofre de Manzana Dorada';
      resLabel.textContent = 'Arma el resultado para abrir el cofre';
      resFill.style.width = '100%';
    }

    renderChallengeBlockIcon(target);
    renderDragPuzzle();
    $('challengeModal').classList.add('open');
  }

  function closeChallengeModal() {
    cleanupDragGhost();
    $('challengeModal').classList.remove('open');
    activeChallenge = null;
    modalOpen = false;
  }

  function showVisualHint(a, b, ans) {
    Sprites.drawCreeperFace($('creeperCanvas'));
    $('hintMessage').textContent =
      '¡Ups! El Creeper amistoso te quitó medio corazón, pero te explica: ' +
      a + ' × ' + b + ' son ' + a + ' filas con ' + b + ' bloques cada una = ' + ans + '.';

    const wrap = $('visualGridWrap');
    wrap.replaceChildren();

    const rowColors = ['#2ee57b', '#4ef2ff'];
    for (let r = 1; r <= a; r++) {
      const line = document.createElement('div');
      line.className = 'grid-row-line';

      const blocks = document.createElement('div');
      blocks.className = 'grid-blocks';
      const color = rowColors[(r - 1) % 2];
      for (let c = 0; c < b; c++) {
        const sq = document.createElement('div');
        sq.className = 'mini-voxel';
        sq.style.backgroundColor = color;
        blocks.appendChild(sq);
      }

      const sub = document.createElement('span');
      sub.className = 'row-subtotal';
      sub.textContent = String(r * b);

      line.appendChild(blocks);
      line.appendChild(sub);
      wrap.appendChild(line);
    }

    $('hintBox').classList.add('visible');
  }

  function verifyAnswer() {
    if (answerLocked || !activeChallenge) return;
    const q = activeChallenge.q;
    if (q.slots.some(id => id === null)) return;

    answerLocked = true;
    const enteredStr = q.slots.map(id => getTileById(id).digit).join('');
    const target = activeChallenge.target;

    if (enteredStr === q.ansStr) {
      renderDragPuzzle('correct');
      $('challengeBlockCanvas').classList.remove('block-hit-anim');
      void $('challengeBlockCanvas').offsetWidth;
      $('challengeBlockCanvas').classList.add('block-hit-anim');

      state.combo += 1;
      const cx = target.c * TILE + TILE / 2;
      const cy = target.r * TILE + TILE / 2;

      if (target.kind === 'ore') {
        const cell = grid[target.r][target.c];
        cell.hp -= 1;
        const pct = Math.round((cell.hp / cell.maxHp) * 100);
        $('resistanceFill').style.width = pct + '%';
        $('resistanceLabel').textContent = 'Resistencia del bloque: ' + pct + '%';

        if (cell.hp > 0) {
          SFX.mine();
          $('challengeFeedback').style.color = '#ffd447';
          $('challengeFeedback').textContent = '¡Buen golpe! Arma una operación más para romperlo.';
          spawnParticles(cx, cy, ORE_META[cell.oreType].speck, 10);
          setTimeout(() => {
            if (!activeChallenge) return;
            activeChallenge.q = generateQuestion();
            answerLocked = false;
            $('challengeFeedback').textContent = '';
            renderDragPuzzle();
          }, 780);
          saveState();
          refreshUI();
          return;
        }

        const biome = BIOMES[state.currentBiome];
        const pick = PICKAXES[state.pickaxeTier];
        const meta = ORE_META[cell.oreType];
        const diff = getDiff();
        const petBonus = state.activePet ? 1 : 0;
        const comboBonus = Math.min(5, Math.floor(state.combo / 3));
        let reward = (biome.baseReward + meta.bonus) * pick.mult + diff.bonusEmeralds + petBonus + comboBonus;
        if (cell.hardened) reward *= 2;
        if (superPickCharges > 0) {
          reward *= 2;
          superPickCharges -= 1;
        }

        state.emeralds += reward;
        state.blocksMinedInBiome += 1;
        grid[target.r][target.c] = { type: 'floor' };

        SFX.emerald();
        spawnParticles(cx, cy, meta.speck, 18);
        spawnParticles(cx, cy, '#2ee57b', 8);
        spawnFloatText(cx, cy - 10, '+' + reward + ' ESM', '#2ee57b');
        $('challengeFeedback').style.color = '#2ee57b';
        $('challengeFeedback').textContent = '¡Bloque roto! +' + reward + ' esmeraldas';

        const remainingOres = grid.flat().filter(x => x.type === 'ore').length;
        setTimeout(() => {
          closeChallengeModal();
          if (state.blocksMinedInBiome === PORTAL_GOAL) {
            SFX.fanfare();
            showToast('¡Portal activado! Camina al portal morado a la derecha.');
          } else if (remainingOres === 0) {
            generateCave(false);
            showToast('¡Limpiaste toda la cueva! Aparecieron nuevos minerales.');
          }
          saveState();
          refreshUI();
        }, 760);
      } else if (target.kind === 'pedestal') {
        grid[target.r][target.c].active = false;
        superPickCharges = 3;
        SFX.powerup();
        spawnParticles(cx, cy, '#ffd447', 22);
        spawnFloatText(cx, cy - 10, 'SUPER PICO x2!', '#ffd447');
        $('challengeFeedback').style.color = '#ffd447';
        $('challengeFeedback').textContent = '¡Super Pico activado! Doble esmeraldas x3 bloques.';
        setTimeout(() => {
          closeChallengeModal();
          saveState();
          refreshUI();
        }, 850);
      } else if (target.kind === 'chest') {
        grid[target.r][target.c].active = false;
        SFX.powerup();
        spawnParticles(cx, cy, '#ff4d5a', 18);
        if (state.halfHearts < 10) {
          state.halfHearts = Math.min(10, state.halfHearts + 2);
          spawnFloatText(cx, cy - 10, '+1 CORAZÓN', '#ff6b7a');
          $('challengeFeedback').style.color = '#2ee57b';
          $('challengeFeedback').textContent = '¡Manzana Dorada! Recuperaste 1 corazón.';
        } else {
          state.emeralds += 12;
          spawnFloatText(cx, cy - 10, '+12 ESM', '#2ee57b');
          $('challengeFeedback').style.color = '#2ee57b';
          $('challengeFeedback').textContent = '¡Vida llena! Ganaste +12 esmeraldas extra.';
        }
        setTimeout(() => {
          closeChallengeModal();
          saveState();
          refreshUI();
        }, 850);
      }
      saveState();
      refreshUI();
    } else {
      renderDragPuzzle('wrong');
      $('challengeCard').classList.remove('shake');
      void $('challengeCard').offsetWidth;
      $('challengeCard').classList.add('shake');

      state.combo = 0;
      state.halfHearts = Math.max(0, state.halfHearts - 1);
      SFX.wrong();
      $('challengeFeedback').style.color = '#ff6b7a';
      $('challengeFeedback').textContent = 'Pusiste ' + enteredStr + ', pero ' + q.a + ' × ' + q.b + ' = ' + q.ans + '.';
      saveState();
      refreshUI();
      showVisualHint(q.a, q.b, q.ans);
    }
  }

  function interactWithTile(c, r) {
    if (!isInteractive(c, r)) return;
    const cell = grid[r][c];
    player.dirX = Math.sign(c - player.gx) || player.dirX;
    player.dirY = Math.sign(r - player.gy);
    player.swingTimer = 14;

    if (cell.type === 'crafting') {
      SFX.step();
      openShopModal();
      return;
    }

    if (cell.type === 'portal') {
      if (state.blocksMinedInBiome < PORTAL_GOAL) {
        SFX.wrong();
        const faltan = PORTAL_GOAL - state.blocksMinedInBiome;
        showToast('¡Faltan ' + faltan + ' bloques para activar el portal!');
        return;
      }
      if (state.currentBiome < BIOMES.length - 1) {
        const nextBiome = state.currentBiome + 1;
        if (nextBiome > state.unlockedBiome) state.unlockedBiome = nextBiome;
        state.currentBiome = nextBiome;
        state.blocksMinedInBiome = 0;
        SFX.fanfare();
        saveState();
        generateCave(true);
        refreshUI();
        showToast('¡Entraste a ' + BIOMES[nextBiome].label + '!');
      } else {
        SFX.fanfare();
        state.emeralds += 15;
        state.blocksMinedInBiome = 0;
        saveState();
        generateCave(true);
        refreshUI();
        showToast('¡Portal Maestro superado! +15 esmeraldas y cueva nueva.');
      }
      return;
    }

    if (cell.type === 'pedestal') {
      if (!cell.active) {
        showToast('Ya tomaste el Super Pico de esta cueva.');
        return;
      }
      openChallenge({ kind: 'pedestal', c, r });
      return;
    }

    if (cell.type === 'chest') {
      if (!cell.active) {
        showToast('Este cofre ya fue abierto.');
        return;
      }
      openChallenge({ kind: 'chest', c, r });
      return;
    }

    if (cell.type === 'ore') {
      SFX.mine();
      openChallenge({ kind: 'ore', c, r });
    }
  }

  function movePlayerOneStep(dx, dy) {
    if (modalOpen) return;
    player.path = [];
    player.pendingAction = null;
    player.dirX = dx;
    player.dirY = dy;
    const nx = player.gx + dx;
    const ny = player.gy + dy;

    if (isInteractive(nx, ny)) {
      interactWithTile(nx, ny);
      return;
    }
    if (isWalkable(nx, ny)) {
      petPos.gx = player.gx;
      petPos.gy = player.gy;
      player.gx = nx;
      player.gy = ny;
      player.walkBob = 8;
      SFX.step();
    }
  }

  function actionFacingOrNearest() {
    if (modalOpen) return;
    const fx = player.gx + player.dirX;
    const fy = player.gy + player.dirY;
    if (isInteractive(fx, fy)) {
      interactWithTile(fx, fy);
      return;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (isInteractive(player.gx + dx, player.gy + dy)) {
        interactWithTile(player.gx + dx, player.gy + dy);
        return;
      }
    }
    showToast('Acércate a un mineral, pedestal, cofre o mesa.');
  }

  function openShopModal() {
    modalOpen = true;
    renderShop();
    $('shopModal').classList.add('open');
  }

  function closeShopModal() {
    $('shopModal').classList.remove('open');
    modalOpen = false;
  }

  function renderShop() {
    $('shopEmeraldCount').textContent = String(state.emeralds);

    const pickGrid = $('pickaxeShopGrid');
    pickGrid.replaceChildren();
    PICKAXES.forEach((pick) => {
      const card = document.createElement('div');
      const owned = state.pickaxeTier >= pick.id;
      const isCurrent = state.pickaxeTier === pick.id;
      card.className = 'shop-item' + (isCurrent ? ' equipped' : '');

      const cv = document.createElement('canvas');
      cv.width = 44;
      cv.height = 44;
      cv.className = 'pixel-icon';
      Sprites.drawPickaxeIcon(cv, pick.id);

      const name = document.createElement('div');
      name.className = 'shop-name';
      name.textContent = 'Pico de ' + pick.name;

      const desc = document.createElement('div');
      desc.className = 'shop-desc';
      desc.textContent = 'Esmeraldas x' + pick.mult;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mc-btn';

      if (isCurrent) {
        btn.textContent = 'Equipado';
        btn.classList.add('green');
        btn.disabled = true;
      } else if (owned) {
        btn.textContent = 'Superado';
        btn.disabled = true;
      } else if (pick.id === state.pickaxeTier + 1) {
        btn.textContent = pick.cost + ' Esm.';
        btn.classList.add('gold');
        btn.disabled = state.emeralds < pick.cost;
        btn.addEventListener('click', () => {
          if (state.emeralds < pick.cost) return;
          state.emeralds -= pick.cost;
          state.pickaxeTier = pick.id;
          SFX.fanfare();
          saveState();
          refreshUI();
          renderShop();
          showToast('¡Crafteaste el Pico de ' + pick.name + '!');
        });
      } else {
        btn.textContent = 'Bloqueado';
        btn.disabled = true;
      }

      card.appendChild(cv);
      card.appendChild(name);
      card.appendChild(desc);
      card.appendChild(btn);
      pickGrid.appendChild(card);
    });

    const petGrid = $('petShopGrid');
    petGrid.replaceChildren();
    PETS.forEach((pet) => {
      const owned = state.unlockedPets.includes(pet.id);
      const active = state.activePet === pet.id;
      const card = document.createElement('div');
      card.className = 'shop-item' + (active ? ' equipped' : '');

      const cv = document.createElement('canvas');
      cv.width = 48;
      cv.height = 48;
      cv.className = 'pixel-icon';
      Sprites.drawPetSprite(cv.getContext('2d'), pet.id, 0, 0, 48);

      const name = document.createElement('div');
      name.className = 'shop-name';
      name.textContent = pet.name;

      const desc = document.createElement('div');
      desc.className = 'shop-desc';
      desc.textContent = pet.desc;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mc-btn';

      if (active) {
        btn.textContent = 'Contigo';
        btn.classList.add('green');
        btn.disabled = true;
      } else if (owned) {
        btn.textContent = 'Llamar';
        btn.classList.add('blue');
        btn.addEventListener('click', () => {
          state.activePet = pet.id;
          SFX.emerald();
          saveState();
          refreshUI();
          renderShop();
          showToast('¡' + pet.name + ' ahora te sigue en la cueva!');
        });
      } else {
        btn.textContent = pet.cost + ' Esm.';
        btn.classList.add('gold');
        btn.disabled = state.emeralds < pet.cost;
        btn.addEventListener('click', () => {
          if (state.emeralds < pet.cost) return;
          state.emeralds -= pet.cost;
          state.unlockedPets.push(pet.id);
          state.activePet = pet.id;
          SFX.fanfare();
          saveState();
          refreshUI();
          renderShop();
          showToast('¡Desbloqueaste a ' + pet.name + '!');
        });
      }

      card.appendChild(cv);
      card.appendChild(name);
      card.appendChild(desc);
      card.appendChild(btn);
      petGrid.appendChild(card);
    });
  }

  function refreshUI() {
    const biome = BIOMES[state.currentBiome];
    const diff = getDiff();
    $('biomeSubtitle').textContent = biome.label + ' (' + biome.tablesText + ') • ' + diff.label;
    $('emeraldCount').textContent = String(state.emeralds);
    $('comboCount').textContent = String(state.combo);
    $('hudPickName').textContent = PICKAXES[state.pickaxeTier].name;
    Sprites.drawPickaxeIcon($('hudPickIcon'), state.pickaxeTier);
    Sprites.drawEmeraldIcon($('hudEmeraldIcon'));

    const heartsRow = $('heartsContainer');
    heartsRow.replaceChildren();
    for (let i = 0; i < 5; i++) {
      const cv = document.createElement('canvas');
      cv.width = 18;
      cv.height = 18;
      cv.className = 'pixel-icon';
      const threshold = (i + 1) * 2;
      let mode = 'empty';
      if (state.halfHearts >= threshold) mode = 'full';
      else if (state.halfHearts === threshold - 1) mode = 'half';
      Sprites.drawHeartIcon(cv, mode);
      heartsRow.appendChild(cv);
    }

    const mined = Math.min(PORTAL_GOAL, state.blocksMinedInBiome);
    $('portalFill').style.width = Math.round((mined / PORTAL_GOAL) * 100) + '%';
    $('portalStatusText').textContent = mined >= PORTAL_GOAL
      ? '¡Portal LISTO! Camina al portal'
      : 'Portal: ' + mined + '/' + PORTAL_GOAL + ' bloques';

    const buff = $('buffBadge');
    if (superPickCharges > 0) {
      buff.textContent = 'SUPER PICO x2 (' + superPickCharges + ')';
      buff.classList.add('visible');
    } else {
      buff.classList.remove('visible');
    }

    const petObj = PETS.find(p => p.id === state.activePet);
    $('petStatusText').textContent = 'Mascota: ' + (petObj ? petObj.name : 'Ninguna');
    $('soundBtn').textContent = 'Sonido: ' + (state.soundOn ? 'ON' : 'OFF');
    $('tableSelect').value = state.tableMode;
    $('difficultySelect').value = state.difficulty;

    const tabs = $('biomeTabs');
    tabs.replaceChildren();
    BIOMES.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mc-btn';
      const locked = b.id > state.unlockedBiome;
      btn.textContent = (locked ? '🔒 ' : '') + (b.id + 1) + '. ' + b.name;
      if (b.id === state.currentBiome) btn.classList.add('active-tab', 'green');
      btn.disabled = locked;
      btn.addEventListener('click', () => {
        if (b.id === state.currentBiome) return;
        state.currentBiome = b.id;
        state.blocksMinedInBiome = 0;
        SFX.step();
        saveState();
        generateCave(true);
        refreshUI();
        showToast('Viajaste a ' + b.label);
      });
      tabs.appendChild(btn);
    });
  }

  function drawWorld() {
    const biome = BIOMES[state.currentBiome];
    wCtx.clearRect(0, 0, worldCanvas.width, worldCanvas.height);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;
        const cell = grid[r][c];

        wCtx.fillStyle = (r + c) % 2 === 0 ? biome.floorA : biome.floorB;
        wCtx.fillRect(x, y, TILE, TILE);
        wCtx.fillStyle = 'rgba(0,0,0,0.06)';
        wCtx.fillRect(x + 6, y + 6, 8, 8);
        wCtx.fillRect(x + 28, y + 30, 8, 6);

        if (cell.type === 'wall') {
          wCtx.fillStyle = biome.wallMain;
          wCtx.fillRect(x, y, TILE, TILE);
          wCtx.fillStyle = biome.wallAccent;
          wCtx.fillRect(x, y, TILE, 10);
          wCtx.strokeStyle = '#12151c';
          wCtx.lineWidth = 2;
          wCtx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
        } else if (cell.type === 'ore') {
          Sprites.drawOreSprite(wCtx, cell.oreType, x + 2, y + 2, TILE - 4, cell.hardened);
          if (cell.maxHp > 1 && cell.hp < cell.maxHp) {
            wCtx.strokeStyle = '#101318';
            wCtx.lineWidth = 3;
            wCtx.beginPath();
            wCtx.moveTo(x + 12, y + 10);
            wCtx.lineTo(x + 26, y + 24);
            wCtx.lineTo(x + 18, y + 36);
            wCtx.stroke();
          }
        } else if (cell.type === 'crafting') {
          wCtx.fillStyle = '#1b120a';
          wCtx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
          wCtx.fillStyle = '#a86e3b';
          wCtx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
          wCtx.strokeStyle = '#5c3818';
          wCtx.lineWidth = 2;
          for (let i = 1; i <= 2; i++) {
            wCtx.beginPath();
            wCtx.moveTo(x + 6 + i * 12, y + 6);
            wCtx.lineTo(x + 6 + i * 12, y + TILE - 6);
            wCtx.moveTo(x + 6, y + 6 + i * 12);
            wCtx.lineTo(x + TILE - 6, y + 6 + i * 12);
            wCtx.stroke();
          }
        } else if (cell.type === 'pedestal') {
          wCtx.fillStyle = '#4c5261';
          wCtx.fillRect(x + 8, y + 24, 32, 18);
          wCtx.fillStyle = '#737c91';
          wCtx.fillRect(x + 12, y + 20, 24, 8);
          if (cell.active) {
            const hover = Math.sin(worldTime * 0.08) * 4;
            wCtx.fillStyle = 'rgba(255, 212, 71, 0.28)';
            wCtx.beginPath();
            wCtx.arc(x + 24, y + 18 + hover, 14, 0, Math.PI * 2);
            wCtx.fill();
            wCtx.fillStyle = '#ffd447';
            wCtx.fillRect(x + 16, y + 10 + hover, 16, 4);
            wCtx.fillStyle = '#7a5230';
            wCtx.fillRect(x + 22, y + 14 + hover, 4, 12);
          }
        } else if (cell.type === 'chest') {
          wCtx.fillStyle = '#1b140d';
          wCtx.fillRect(x + 6, y + 10, 36, 30);
          wCtx.fillStyle = cell.active ? '#b07135' : '#63482e';
          wCtx.fillRect(x + 9, y + 13, 30, 24);
          wCtx.fillStyle = '#332010';
          wCtx.fillRect(x + 9, y + 23, 30, 4);
          wCtx.fillStyle = cell.active ? '#ffd447' : '#858b99';
          wCtx.fillRect(x + 21, y + 20, 6, 9);
        } else if (cell.type === 'portal') {
          const ready = state.blocksMinedInBiome >= PORTAL_GOAL;
          wCtx.fillStyle = '#1b1129';
          wCtx.fillRect(x + 4, y + 2, 40, 44);
          wCtx.fillStyle = ready ? '#8a3ffc' : '#3a3f4d';
          wCtx.fillRect(x + 10, y + 8, 28, 32);
          if (ready) {
            const wave = Math.sin(worldTime * 0.12) * 5;
            wCtx.fillStyle = '#4ef2ff';
            wCtx.fillRect(x + 16 + wave * 0.4, y + 14, 16, 20);
          }
        }
      }
    }

    if (player.path.length > 0) {
      wCtx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      player.path.forEach(pt => {
        wCtx.fillRect(pt.x * TILE + 18, pt.y * TILE + 18, 12, 12);
      });
    }

    if (state.activePet) {
      const hop = Math.abs(Math.sin(worldTime * 0.12)) * 3;
      Sprites.drawPetSprite(wCtx, state.activePet, petPos.px + 8, petPos.py + 10 - hop, 32);
    }

    const bob = player.walkBob > 0 ? Math.sin(player.walkBob) * 3 : 0;
    const px = player.px;
    const py = player.py - Math.abs(bob);

    if (superPickCharges > 0) {
      wCtx.strokeStyle = 'rgba(255, 212, 71, 0.85)';
      wCtx.lineWidth = 3;
      wCtx.strokeRect(px + 5, py + 3, 38, 42);
    }

    wCtx.fillStyle = 'rgba(0,0,0,0.3)';
    wCtx.fillRect(px + 10, player.py + 39, 28, 6);
    wCtx.fillStyle = '#2d4c9c';
    wCtx.fillRect(px + 13, py + 30, 9, 12);
    wCtx.fillRect(px + 25, py + 30, 9, 12);
    wCtx.fillStyle = '#2db5c4';
    wCtx.fillRect(px + 11, py + 17, 26, 15);
    wCtx.fillStyle = '#f2c199';
    wCtx.fillRect(px + 13, py + 4, 22, 15);
    wCtx.fillStyle = '#5c3a21';
    wCtx.fillRect(px + 13, py + 4, 22, 5);
    const eyeOff = player.dirX * 2;
    wCtx.fillStyle = '#14171f';
    wCtx.fillRect(px + 17 + eyeOff, py + 11, 3, 3);
    wCtx.fillRect(px + 27 + eyeOff, py + 11, 3, 3);

    const pick = PICKAXES[state.pickaxeTier];
    wCtx.save();
    const handX = player.dirX < 0 ? px + 10 : px + 38;
    const handY = py + 24;
    wCtx.translate(handX, handY);
    const swingAngle = player.swingTimer > 0 ? Math.sin(player.swingTimer * 0.5) * 1.1 : 0.25;
    wCtx.rotate(player.dirX < 0 ? -swingAngle : swingAngle);
    wCtx.fillStyle = '#7a5230';
    wCtx.fillRect(-2, -16, 4, 20);
    wCtx.fillStyle = pick.head;
    wCtx.fillRect(-9, -18, 18, 5);
    wCtx.fillStyle = pick.edge;
    wCtx.fillRect(-9, -14, 4, 4);
    wCtx.fillRect(5, -14, 4, 4);
    wCtx.restore();

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.2;
      p.life -= 1;
      wCtx.fillStyle = p.color;
      wCtx.fillRect(p.x, p.y, p.size, p.size);
      if (p.life <= 0) particles.splice(i, 1);
    }

    wCtx.font = 'bold 12px "Press Start 2P", monospace';
    wCtx.textAlign = 'center';
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.y -= 0.7;
      ft.life -= 1;
      wCtx.globalAlpha = Math.min(1, ft.life / 18);
      wCtx.fillStyle = '#000000';
      wCtx.fillText(ft.text, ft.x + 2, ft.y + 2);
      wCtx.fillStyle = ft.color;
      wCtx.fillText(ft.text, ft.x, ft.y);
      wCtx.globalAlpha = 1;
      if (ft.life <= 0) floatTexts.splice(i, 1);
    }
  }

  function gameLoop() {
    worldTime++;
    if (player.swingTimer > 0) player.swingTimer--;
    if (player.walkBob > 0) player.walkBob--;

    if (!modalOpen && player.path.length > 0) {
      if (stepCooldown <= 0) {
        const next = player.path.shift();
        player.dirX = Math.sign(next.x - player.gx) || player.dirX;
        player.dirY = Math.sign(next.y - player.gy);
        petPos.gx = player.gx;
        petPos.gy = player.gy;
        player.gx = next.x;
        player.gy = next.y;
        player.walkBob = 8;
        stepCooldown = 8;
        SFX.step();
      } else {
        stepCooldown--;
      }
    } else if (!modalOpen && player.pendingAction && Math.abs(player.px - player.gx * TILE) < 3 && Math.abs(player.py - player.gy * TILE) < 3) {
      const act = player.pendingAction;
      player.pendingAction = null;
      interactWithTile(act.c, act.r);
    }

    player.px += (player.gx * TILE - player.px) * 0.3;
    player.py += (player.gy * TILE - player.py) * 0.3;
    petPos.px += (petPos.gx * TILE - petPos.px) * 0.16;
    petPos.py += (petPos.gy * TILE - petPos.py) * 0.16;

    drawWorld();
    requestAnimationFrame(gameLoop);
  }

  worldCanvas.addEventListener('pointerdown', (e) => {
    if (modalOpen) return;
    const rect = worldCanvas.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) * (worldCanvas.width / rect.width)) / TILE);
    const r = Math.floor(((e.clientY - rect.top) * (worldCanvas.height / rect.height)) / TILE);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;

    if (isInteractive(c, r)) {
      const dist = Math.abs(c - player.gx) + Math.abs(r - player.gy);
      if (dist === 1) {
        player.path = [];
        player.pendingAction = null;
        interactWithTile(c, r);
      } else {
        const path = findNearestAdjacentPath(c, r);
        if (path) {
          player.path = path;
          player.pendingAction = { c, r };
        } else {
          showToast('No hay camino libre hacia ese bloque.');
        }
      }
    } else if (isWalkable(c, r)) {
      const path = bfsPath(player.gx, player.gy, c, r);
      if (path) {
        player.path = path;
        player.pendingAction = null;
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (modalOpen) {
      if ($('challengeModal').classList.contains('open') && activeChallenge && !answerLocked) {
        const q = activeChallenge.q;
        if (/^[0-9]$/.test(e.key)) {
          const emptyIdx = q.slots.indexOf(null);
          if (emptyIdx !== -1) {
            const used = new Set(q.slots.filter(id => id !== null));
            const match = q.tiles.find(t => t.digit === e.key && !used.has(t.id));
            if (match) {
              q.slots[emptyIdx] = match.id;
              SFX.click();
              renderDragPuzzle();
            }
          }
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          for (let i = q.slots.length - 1; i >= 0; i--) {
            if (q.slots[i] !== null) {
              q.slots[i] = null;
              SFX.click();
              renderDragPuzzle();
              break;
            }
          }
        } else if (e.key === 'Enter' && q.slots.every(id => id !== null)) {
          verifyAnswer();
        }
      }
      if (e.key === 'Escape') {
        if ($('shopModal').classList.contains('open')) closeShopModal();
        if ($('resetModal').classList.contains('open')) {
          $('resetModal').classList.remove('open');
          modalOpen = false;
        }
      }
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 'arrowup' || key === 'w') { e.preventDefault(); movePlayerOneStep(0, -1); }
    else if (key === 'arrowdown' || key === 's') { e.preventDefault(); movePlayerOneStep(0, 1); }
    else if (key === 'arrowleft' || key === 'a') { e.preventDefault(); movePlayerOneStep(-1, 0); }
    else if (key === 'arrowright' || key === 'd') { e.preventDefault(); movePlayerOneStep(1, 0); }
    else if (key === ' ' || key === 'enter') { e.preventDefault(); actionFacingOrNearest(); }
  });

  document.querySelectorAll('.dpad-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dir = btn.dataset.dir;
      if (dir === 'up') movePlayerOneStep(0, -1);
      if (dir === 'down') movePlayerOneStep(0, 1);
      if (dir === 'left') movePlayerOneStep(-1, 0);
      if (dir === 'right') movePlayerOneStep(1, 0);
    });
  });

  $('clearSlotsBtn').addEventListener('click', () => {
    if (!activeChallenge || answerLocked) return;
    activeChallenge.q.slots.fill(null);
    SFX.click();
    renderDragPuzzle();
  });

  $('checkAnswerBtn').addEventListener('click', verifyAnswer);
  $('touchActionBtn').addEventListener('click', actionFacingOrNearest);
  $('openShopBtn').addEventListener('click', openShopModal);
  $('closeShopBtn').addEventListener('click', closeShopModal);
  $('togglePadBtn').addEventListener('click', () => $('touchControls').classList.toggle('visible'));

  $('soundBtn').addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    SFX.setEnabled(state.soundOn);
    saveState();
    refreshUI();
    if (state.soundOn) SFX.emerald();
  });

  $('difficultySelect').addEventListener('change', (e) => {
    if (!DIFFICULTIES[e.target.value]) return;
    state.difficulty = e.target.value;
    saveState();
    refreshUI();
    const diff = getDiff();
    showToast('Dificultad ' + diff.label + ': +' + diff.extraDigits + ' dígitos extra.');
  });

  $('tableSelect').addEventListener('change', (e) => {
    state.tableMode = e.target.value;
    saveState();
    showToast(state.tableMode === 'biome'
      ? 'Modo bioma activado.'
      : 'Practicando tabla del ' + state.tableMode + '.');
  });

  $('newCaveBtn').addEventListener('click', () => {
    generateCave(true);
    SFX.step();
    showToast('¡Nueva cueva generada!');
  });

  $('hintContinueBtn').addEventListener('click', () => {
    closeChallengeModal();
    if (state.halfHearts <= 0) {
      modalOpen = true;
      $('restModal').classList.add('open');
    }
  });

  $('closeChallengeBtn').addEventListener('click', () => {
    if ($('hintBox').classList.contains('visible') && state.halfHearts <= 0) {
      closeChallengeModal();
      modalOpen = true;
      $('restModal').classList.add('open');
    } else {
      closeChallengeModal();
    }
  });

  $('reviveBtn').addEventListener('click', () => {
    state.halfHearts = 10;
    state.combo = 0;
    $('restModal').classList.remove('open');
    modalOpen = false;
    SFX.powerup();
    saveState();
    refreshUI();
    showToast('¡5 corazones listos! A seguir minando.');
  });

  $('askResetBtn').addEventListener('click', () => {
    $('shopModal').classList.remove('open');
    $('resetModal').classList.add('open');
  });

  $('cancelResetBtn').addEventListener('click', () => {
    $('resetModal').classList.remove('open');
    openShopModal();
  });

  $('confirmResetBtn').addEventListener('click', () => {
    state = Object.assign({}, DEFAULT_STATE);
    superPickCharges = 0;
    SFX.setEnabled(state.soundOn);
    saveState();
    $('resetModal').classList.remove('open');
    modalOpen = false;
    generateCave(true);
    refreshUI();
    showToast('Progreso reiniciado desde cero.');
  });

  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    $('touchControls').classList.add('visible');
  }
  generateCave(true);
  refreshUI();
  requestAnimationFrame(gameLoop);
})(window);
