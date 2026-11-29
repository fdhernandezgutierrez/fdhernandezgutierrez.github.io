(function (root) {
  'use strict';

  root.MineMath = root.MineMath || {};

  const DIFFICULTIES = {
    easy: {
      id: 'easy',
      label: 'Fácil',
      extraDigits: 2,
      bonusEmeralds: 0,
      hardenedChance: 0.15
    },
    normal: {
      id: 'normal',
      label: 'Normal',
      extraDigits: 3,
      bonusEmeralds: 1,
      hardenedChance: 0.28
    },
    hard: {
      id: 'hard',
      label: 'Difícil',
      extraDigits: 5,
      bonusEmeralds: 3,
      hardenedChance: 0.42
    }
  };

  const BIOMES = [
    {
      id: 0,
      name: 'Bosque',
      label: 'Nivel 1: Bosque',
      tablesText: 'Tablas 1, 2 y 5',
      tables: [1, 2, 5],
      floorA: '#4da83b',
      floorB: '#449934',
      wallMain: '#6e4b2e',
      wallAccent: '#3c7a2d',
      ores: ['wood', 'coal', 'iron'],
      baseReward: 3
    },
    {
      id: 1,
      name: 'Mina',
      label: 'Nivel 2: Mina de Piedra',
      tablesText: 'Tablas 3 y 4',
      tables: [3, 4],
      floorA: '#6c727e',
      floorB: '#626873',
      wallMain: '#474c57',
      wallAccent: '#343840',
      ores: ['coal', 'iron', 'gold'],
      baseReward: 5
    },
    {
      id: 2,
      name: 'Cueva',
      label: 'Nivel 3: Cueva Profunda',
      tablesText: 'Tablas 6, 7, 8 y 9',
      tables: [6, 7, 8, 9],
      floorA: '#3f4554',
      floorB: '#373c4a',
      wallMain: '#252936',
      wallAccent: '#1b1e29',
      ores: ['iron', 'gold', 'diamond'],
      baseReward: 7
    },
    {
      id: 3,
      name: 'Dimensión',
      label: 'Nivel 4: Dimensión Oscura',
      tablesText: 'Todas mezcladas (1 al 10)',
      tables: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      floorA: '#35264a',
      floorB: '#2d2040',
      wallMain: '#191126',
      wallAccent: '#5a2b82',
      ores: ['gold', 'diamond', 'obsidian'],
      baseReward: 10
    }
  ];

  const PICKAXES = [
    { id: 0, name: 'Madera', mult: 1, cost: 0, head: '#a87643', edge: '#754e27' },
    { id: 1, name: 'Piedra', mult: 2, cost: 20, head: '#969da8', edge: '#646b75' },
    { id: 2, name: 'Hierro', mult: 3, cost: 55, head: '#e3e8f0', edge: '#9ea6b5' },
    { id: 3, name: 'Oro', mult: 4, cost: 110, head: '#ffd447', edge: '#c98a18' },
    { id: 4, name: 'Diamante', mult: 6, cost: 200, head: '#4ef2ff', edge: '#1ba3b8' }
  ];

  const PETS = [
    { id: 'wolf', name: 'Lobo', cost: 35, desc: 'Leal amigo (+1 esmeralda)' },
    { id: 'axolotl', name: 'Ajolote', cost: 65, desc: 'Nadador feliz (+1 esmeralda)' },
    { id: 'cat', name: 'Gato', cost: 95, desc: 'Suerte felina (+1 esmeralda)' },
    { id: 'golem', name: 'Golem', cost: 145, desc: 'Guardián fuerte (+1 esmeralda)' }
  ];

  const ORE_META = {
    wood: { name: 'Tronco de Roble', base: '#8a5a32', speck: '#59361a', bonus: 0 },
    coal: { name: 'Bloque de Carbón', base: '#707782', speck: '#1d2026', bonus: 1 },
    iron: { name: 'Mineral de Hierro', base: '#767d87', speck: '#e3c7ab', bonus: 2 },
    gold: { name: 'Mineral de Oro', base: '#707782', speck: '#ffd447', bonus: 3 },
    diamond: { name: 'Mineral de Diamante', base: '#575e6b', speck: '#4ef2ff', bonus: 5 },
    obsidian: { name: 'Obsidiana Mágica', base: '#241538', speck: '#9d4edd', bonus: 7 }
  };

  function drawEmeraldIcon(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const s = canvas.width / 8;
    const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x * s, y * s, w * s, h * s); };
    px(2, 1, 4, 6, '#148040');
    px(1, 2, 6, 4, '#1eb85c');
    px(2, 2, 4, 4, '#2ee57b');
    px(2, 2, 2, 2, '#99ffc2');
  }

  function drawHeartIcon(canvas, mode) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const s = canvas.width / 9;
    const shape = [
      '011000110',
      '111101111',
      '111111111',
      '111111111',
      '011111110',
      '001111100',
      '000111000',
      '000010000'
    ];
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < 9; c++) {
        if (shape[r][c] === '1') {
          let fill = '#353945';
          if (mode === 'full' || (mode === 'half' && c < 4)) {
            fill = (r === 1 && (c === 1 || c === 2)) ? '#ff9aa2' : '#ff3b4e';
          }
          ctx.fillStyle = fill;
          ctx.fillRect(c * s, (r + 0.5) * s, s + 0.5, s + 0.5);
        }
      }
    }
  }

  function drawPickaxeIcon(canvas, tier) {
    const pick = PICKAXES[tier] || PICKAXES[0];
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const s = canvas.width / 10;
    const px = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x * s, y * s, s + 0.4, s + 0.4); };
    for (let i = 1; i <= 6; i++) px(i, 9 - i, '#7a5230');
    [[3,1],[4,1],[5,1],[6,1],[7,2],[8,3],[8,4],[8,5],[7,3],[6,2],[5,2]].forEach(([x, y]) => px(x, y, pick.head));
    [[3,1],[8,5],[7,2]].forEach(([x, y]) => px(x, y, pick.edge));
  }

  function drawPetSprite(ctx, petId, x, y, size) {
    const s = size / 12;
    const px = (rx, ry, rw, rh, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(x + rx * s, y + ry * s, rw * s, rh * s);
    };
    if (petId === 'wolf') {
      px(2, 4, 8, 6, '#e2e6ed');
      px(2, 2, 2, 2, '#bcc4d1');
      px(8, 2, 2, 2, '#bcc4d1');
      px(3, 5, 1.5, 1.5, '#1a1d24');
      px(7.5, 5, 1.5, 1.5, '#1a1d24');
      px(4.5, 7, 3, 2, '#3d4352');
      px(2, 9.5, 8, 1.5, '#ff3b4e');
    } else if (petId === 'axolotl') {
      px(0.5, 3, 2, 4, '#ff4d94');
      px(9.5, 3, 2, 4, '#ff4d94');
      px(2, 3, 8, 7, '#ff9ec9');
      px(3.5, 5.5, 1.3, 1.3, '#1e1b26');
      px(7.2, 5.5, 1.3, 1.3, '#1e1b26');
      px(4.5, 7.5, 3, 1, '#d94c86');
    } else if (petId === 'cat') {
      px(2, 4, 8, 6, '#f29e44');
      px(2, 2, 2, 2, '#c97622');
      px(8, 2, 2, 2, '#c97622');
      px(3.2, 5.5, 1.5, 1.5, '#2ee57b');
      px(7.3, 5.5, 1.5, 1.5, '#2ee57b');
      px(5, 7.2, 2, 1.2, '#ffd6e0');
      px(3, 4, 6, 1, '#c97622');
    } else if (petId === 'golem') {
      px(2, 2, 8, 9, '#c7ced9');
      px(2, 2, 3, 3, '#469e4d');
      px(3, 5, 2, 1.5, '#ff4d4d');
      px(7, 5, 2, 1.5, '#ff4d4d');
      px(5, 6.5, 2, 3, '#8e96a6');
    }
  }

  function drawOreSprite(ctx, oreType, x, y, size, hardened) {
    const meta = ORE_META[oreType] || ORE_META.coal;
    const s = size / 12;
    ctx.fillStyle = '#14171f';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = meta.base;
    ctx.fillRect(x + s, y + s, size - 2 * s, size - 2 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x + s, y + s, size - 2 * s, s * 1.4);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + s, y + size - s * 2.2, size - 2 * s, s * 1.2);

    ctx.fillStyle = meta.speck;
    [[2.5,2.5,2,1.8],[7,3,2.2,1.8],[3.5,6.5,2.2,2],[7.2,7.2,2,1.8],[5.2,4.5,1.6,1.6]].forEach(([rx, ry, rw, rh]) => {
      ctx.fillRect(x + rx * s, y + ry * s, rw * s, rh * s);
    });

    if (hardened) {
      ctx.strokeStyle = '#ffd447';
      ctx.lineWidth = Math.max(2, s * 0.7);
      ctx.strokeRect(x + s * 0.7, y + s * 0.7, size - s * 1.4, size - s * 1.4);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(x + 5 * s, y + 1.4 * s, 2 * s, 2 * s);
      ctx.fillRect(x + 4 * s, y + 2 * s, 4 * s, 0.9 * s);
    }
  }

  function drawChestIcon(canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#14171f';
    ctx.fillRect(6, 12, 64, 52);
    ctx.fillStyle = '#a66b32';
    ctx.fillRect(11, 17, 54, 42);
    ctx.fillStyle = '#3b240f';
    ctx.fillRect(11, 35, 54, 6);
    ctx.fillStyle = '#ffd447';
    ctx.fillRect(32, 31, 12, 15);
  }

  function drawCreeperFace(canvas) {
    const ctx = canvas.getContext('2d');
    const s = canvas.width / 8;
    const greens = ['#3fb848', '#339c3b', '#4ecc57', '#2c8533'];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        ctx.fillStyle = greens[(r * 3 + c * 5) % greens.length];
        ctx.fillRect(c * s, r * s, s + 0.5, s + 0.5);
      }
    }
    ctx.fillStyle = '#111612';
    ctx.fillRect(1 * s, 2 * s, 2 * s, 2 * s);
    ctx.fillRect(5 * s, 2 * s, 2 * s, 2 * s);
    ctx.fillRect(3 * s, 4 * s, 2 * s, 2 * s);
    ctx.fillRect(2 * s, 5 * s, 1 * s, 2 * s);
    ctx.fillRect(5 * s, 5 * s, 1 * s, 2 * s);
    ctx.fillStyle = '#ff9bb3';
    ctx.fillRect(1 * s, 4.2 * s, 1 * s, 0.8 * s);
    ctx.fillRect(6 * s, 4.2 * s, 1 * s, 0.8 * s);
  }

  root.MineMath.Data = { DIFFICULTIES, BIOMES, PICKAXES, PETS, ORE_META };
  root.MineMath.Sprites = {
    drawEmeraldIcon,
    drawHeartIcon,
    drawPickaxeIcon,
    drawPetSprite,
    drawOreSprite,
    drawChestIcon,
    drawCreeperFace
  };
})(window);
