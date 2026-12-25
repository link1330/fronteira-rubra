// Fronteira Raso da Catarina — dados do jogo (facções, unidades, regras). Jogo original.
var G = window.G || (window.G = {});

G.TILE = 32;
G.MAP = 64;            // mapa 64x64 tiles
G.TICK = 0.05;         // simulação a 20 ticks/s
G.DAY = 240;           // ciclo dia/noite em segundos
G.POP = 100;           // limite máximo de unidades por jogador
G.POP_BASE = 10;       // unidades sustentadas só pelo QG
G.CAP_BASE = 1000;     // energia que o QG armazena

G.FACTIONS = {
  aurora: {
    name: 'Consórcio Aurora', short: 'Aurora', kind: 'humano',
    color: '#5fd4ff', color2: '#e8f4ff', dark: '#14324a',
    favored: 'day',
    hq: 'aur_hq',
    units: ['aur_ext', 'aur_fuz', 'aur_med', 'aur_falc', 'aur_robo', 'aur_mina', 'aur_egide', 'aur_onix', 'aur_obus'],
    modules: ['aur_power', 'aur_barr', 'aur_fact', 'aur_silo', 'aur_wall'],
    strike: { name: 'Bombardeio orbital', cost: 250, cd: 45, radius: 80, dmg: 140, delay: 2.5 }
  },
  nyx: {
    name: 'Enxame Nyx', short: 'Nyx', kind: 'alien',
    color: '#b46bff', color2: '#7dffb0', dark: '#2a1240',
    favored: 'night',
    hq: 'nyx_hq',
    units: ['nyx_sif', 'nyx_rast', 'nyx_med', 'nyx_esp', 'nyx_cara', 'nyx_mina', 'nyx_espin', 'nyx_behe', 'nyx_cusp'],
    modules: ['nyx_power', 'nyx_barr', 'nyx_fact', 'nyx_silo', 'nyx_wall'],
    strike: { name: 'Chuva de esporos', cost: 250, cd: 45, radius: 90, dmg: 120, delay: 2.5 },
    regen: 1.2   // organismos se regeneram (hp/s)
  }
};

// role: inf | heavy | scout | arty | mech | ext | tower | hq | extB | towerB | power | barr | fact
// from: módulo que produz a unidade; lv: nível do módulo exigido
// speed px/s, range px, vision px, rof = segundos entre disparos
G.TYPES = {
  // ---------- Consórcio Aurora ----------
  aur_fuz:   { f: 'aurora', role: 'inf',   name: 'Fuzileiro',       desc: 'Infantaria versátil. Atinge alvos aéreos.',
               cost: 60,  build: 3, hp: 78,  speed: 56, range: 150, dmg: 9,  rof: 0.6, vision: 200, air: false, hitAir: true,  hitGround: true, size: 13 },
  aur_onix:  { f: 'aurora', role: 'heavy', name: 'Blindado Ônix',   desc: 'Tanque pesado de assalto. Só alvos terrestres.',
               cost: 180, build: 7, hp: 270, speed: 40, range: 170, dmg: 30, rof: 1.4, vision: 210, air: false, hitAir: false, hitGround: true, size: 21 },
  aur_titan: { f: 'aurora', role: 'titan', name: 'Colosso Titã', desc: 'Robô gigante despertado pela Relíquia do Colosso. Canhões e metralhadoras pesadas.',
               cost: 0, build: 30, hp: 1300, speed: 34, range: 200, dmg: 48, rof: 1.0, vision: 280, air: false, hitAir: true, hitGround: true, size: 30 },
  aur_falc:  { f: 'aurora', role: 'scout', name: 'Drone Falcão',    desc: 'Batedor aéreo desarmado. Marca alvos e aumenta o alcance da artilharia.',
               cost: 90,  build: 4, hp: 70,  speed: 115, range: 0, dmg: 0, rof: 1, vision: 330, air: true, hitAir: false, hitGround: false, size: 14 },
  aur_obus:  { f: 'aurora', role: 'arty',  name: 'Obuseiro',        desc: 'Artilharia de longo alcance com dano em área. Fraca de perto.',
               cost: 200, build: 8, hp: 110, speed: 34, range: 300, spot: 450, minRange: 90, dmg: 45, splash: 55, rof: 3.2, shell: true,
               vision: 190, air: false, hitAir: false, hitGround: true, size: 18 },
  aur_robo:  { f: 'aurora', role: 'mech',  name: 'Robô Sentinela',  desc: 'Robô de combate blindado. Bom contra infantaria.',
               cost: 110, build: 5, hp: 160, speed: 46, range: 160, dmg: 14, rof: 0.9, vision: 200, air: false, hitAir: false, hitGround: true, size: 17 },
  aur_med:   { f: 'aurora', role: 'medic', name: 'Medidrone',      desc: 'Flutua sobre o campo curando soldados e consertando veículos. Desarmado.',
               cost: 90,  build: 4, hp: 80,  speed: 62, range: 0, dmg: 0, rof: 1, heal: 8, healRange: 85, vision: 210, air: false, hitAir: false, hitGround: false, size: 13 },
  aur_mina:  { f: 'aurora', role: 'mine',  name: 'Mina Rastejante', desc: 'Anda até o local e se enterra, invisível. Explode quando um inimigo passa por cima.',
               cost: 70,  build: 3, hp: 50,  speed: 50, range: 0, dmg: 0, rof: 1, vision: 120, air: false, hitAir: false, hitGround: false, size: 11, deploy: 'aur_mineB' },
  aur_ext:   { f: 'aurora', role: 'ext',   name: 'Extrator',        desc: 'Instale sobre uma fenda de éter para gerar energia.',
               cost: 120, build: 5, hp: 120, speed: 40, range: 0, dmg: 0, rof: 1, vision: 160, air: false, hitAir: false, hitGround: false, size: 17, deploy: 'aur_extB' },
  aur_egide: { f: 'aurora', role: 'tower', name: 'Égide',           desc: 'Veículo que se instala como torre de defesa (ar e terra).',
               cost: 160, build: 6, hp: 120, speed: 40, range: 0, dmg: 0, rof: 1, vision: 170, air: false, hitAir: false, hitGround: false, size: 17, deploy: 'aur_towerB' },
  aur_hq:    { f: 'aurora', role: 'hq',    name: 'Centro de Comando', building: true,
               hp: 1600, range: 190, dmg: 12, rof: 1.0, vision: 280, hitAir: true, hitGround: true, size: 56 },
  aur_power: { f: 'aurora', role: 'power', name: 'Usina de Energia', building: true, module: true, cost: 150, build: 12, desc: 'Armazena +750 de energia e sustenta +8 unidades.',
               hp: 600, range: 0, dmg: 0, rof: 1, vision: 170, size: 34 },
  aur_silo:  { f: 'aurora', role: 'silo', name: 'Silo de Mísseis', building: true, module: true, cost: 350, build: 20, desc: 'Lança um míssil em qualquer ponto do mapa que você escolher. Cada disparo custa energia e o silo precisa recarregar.',
               hp: 600, range: 0, dmg: 0, rof: 1, vision: 160, size: 34 },
  aur_barr:  { f: 'aurora', role: 'barr',  name: 'Quartel', building: true, module: true, cost: 200, build: 15, desc: 'Treina Fuzileiros. Melhorado: +6 soldados no limite, treina 30% mais rápido e libera Medidrones e Drones Falcão.',
               up: { cost: 250, build: 20 }, hp: 750, range: 0, dmg: 0, rof: 1, vision: 180, size: 40 },
  aur_fact:  { f: 'aurora', role: 'fact',  name: 'Fábrica de Robôs', building: true, module: true, cost: 300, build: 20, desc: 'Monta Robôs, Minas e Égides. Melhorada: +6 unidades no limite, 30% mais rápida e libera Blindado Ônix e Obuseiro.',
               up: { cost: 350, build: 25 }, hp: 900, range: 0, dmg: 0, rof: 1, vision: 180, size: 44 },
  aur_wall:  { f: 'aurora', role: 'wall', name: 'Muralha', building: true, wall: true, cost: 20, build: 3,
               desc: 'Bloqueia a passagem dos inimigos. Suas tropas e as dos aliados atravessam. Toque no início e no fim para erguer uma linha.',
               hp: 420, range: 0, dmg: 0, rof: 1, vision: 70, size: 30 },
  aur_mineB: { f: 'aurora', role: 'mineB', name: 'Mina enterrada', building: true, hidden: true, mine: { trigger: 30, dmg: 150, splash: 70 },
               hp: 60, range: 0, dmg: 0, rof: 1, vision: 90, size: 10 },
  aur_extB:  { f: 'aurora', role: 'extB',  name: 'Extrator instalado', building: true, income: 6,
               hp: 320, range: 0, dmg: 0, rof: 1, vision: 150, size: 16 },
  aur_towerB:{ f: 'aurora', role: 'towerB',name: 'Torre Égide', building: true,
               hp: 420, range: 230, dmg: 18, rof: 0.8, vision: 260, hitAir: true, hitGround: true, size: 15 },

  // ---------- Enxame Nyx ----------
  nyx_wall:  { f: 'nyx', role: 'wall', name: 'Muralha de Quitina', building: true, wall: true, cost: 20, build: 3,
               desc: 'Crista de carapaça que bloqueia os inimigos e se regenera. Suas criaturas atravessam. Toque no início e no fim da linha.',
               hp: 380, range: 0, dmg: 0, rof: 1, vision: 70, size: 30 },
  nyx_rast:  { f: 'nyx', role: 'inf',   name: 'Caçador',        desc: 'Guerreiro humanoide ágil. Dispara espinhos de plasma contra ar e terra.',
               cost: 55,  build: 3, hp: 84,  speed: 68, range: 135, dmg: 11,  rof: 0.6, vision: 200, air: false, hitAir: true,  hitGround: true, size: 13 },
  nyx_behe:  { f: 'nyx', role: 'heavy', name: 'Behemoth',       desc: 'Tanque vivo: casco blindado sobre seis patas com canhão de plasma nas costas. Dano brutal.',
               cost: 190, build: 7, hp: 380, speed: 42, range: 130, dmg: 40, rof: 1.3, vision: 200, air: false, hitAir: false, hitGround: true, size: 22 },
  nyx_titan: { f: 'nyx', role: 'titan', name: 'Leviatã', desc: 'Monstro gigante despertado pela Relíquia do Colosso. Esmaga tudo pela frente.',
               cost: 0, build: 30, hp: 1500, speed: 38, range: 140, dmg: 60, rof: 1.1, vision: 260, air: false, hitAir: true, hitGround: true, size: 32 },
  nyx_esp:   { f: 'nyx', role: 'scout', name: 'Esporo Alado',   desc: 'Batedor voador com ferrão leve. Marca alvos para a artilharia.',
               cost: 90,  build: 4, hp: 72,  speed: 122, range: 90, dmg: 4, rof: 0.8, vision: 300, air: true, hitAir: false, hitGround: true, size: 14 },
  nyx_cusp:  { f: 'nyx', role: 'arty',  name: 'Cuspidor',       desc: 'Humanoide que lança bolsas de ácido a longa distância. Dano em área.',
               cost: 190, build: 8, hp: 118, speed: 38, range: 280, spot: 420, minRange: 80, dmg: 40, splash: 62, rof: 3.0, shell: true,
               vision: 190, air: false, hitAir: false, hitGround: true, size: 18 },
  nyx_cara:  { f: 'nyx', role: 'mech',  name: 'Carapaça',       desc: 'Besouro de casco duro que cospe ácido de perto.',
               cost: 105, build: 5, hp: 205, speed: 50, range: 125, dmg: 16, rof: 0.9, vision: 190, air: false, hitAir: false, hitGround: true, size: 17 },
  nyx_med:   { f: 'nyx', role: 'medic', name: 'Simbionte',      desc: 'Água-viva flutuante que regenera as criaturas aliadas por perto. Desarmada.',
               cost: 85,  build: 4, hp: 88,  speed: 64, range: 0, dmg: 0, rof: 1, heal: 8, healRange: 85, vision: 210, air: false, hitAir: false, hitGround: false, size: 13 },
  nyx_mina:  { f: 'nyx', role: 'mine',  name: 'Bolsa Ácida',    desc: 'Larva que se enterra e estoura em ácido quando um inimigo se aproxima.',
               cost: 70,  build: 3, hp: 50,  speed: 54, range: 0, dmg: 0, rof: 1, vision: 120, air: false, hitAir: false, hitGround: false, size: 11, deploy: 'nyx_mineB' },
  nyx_sif:   { f: 'nyx', role: 'ext',   name: 'Sifão',          desc: 'Enraíza-se numa fenda de éter para gerar biomassa.',
               cost: 110, build: 5, hp: 110, speed: 42, range: 0, dmg: 0, rof: 1, vision: 160, air: false, hitAir: false, hitGround: false, size: 17, deploy: 'nyx_extB' },
  nyx_espin: { f: 'nyx', role: 'tower', name: 'Espinheiro',     desc: 'Larva que se enraíza como torre de espinhos (ar e terra).',
               cost: 150, build: 6, hp: 110, speed: 42, range: 0, dmg: 0, rof: 1, vision: 170, air: false, hitAir: false, hitGround: false, size: 17, deploy: 'nyx_towerB' },
  nyx_hq:    { f: 'nyx', role: 'hq',    name: 'Ninho-Mãe', building: true,
               hp: 1600, range: 180, dmg: 13, rof: 1.0, vision: 280, hitAir: true, hitGround: true, size: 56 },
  nyx_power: { f: 'nyx', role: 'power', name: 'Glândula de Éter', building: true, module: true, cost: 150, build: 12, desc: 'Armazena +750 de biomassa e sustenta +8 criaturas.',
               hp: 580, range: 0, dmg: 0, rof: 1, vision: 170, size: 34 },
  nyx_silo:  { f: 'nyx', role: 'silo', name: 'Glândula Balística', building: true, module: true, cost: 350, build: 20, desc: 'Cospe um esporo explosivo em qualquer ponto do mapa que você escolher. Cada disparo custa energia e a glândula precisa recarregar.',
               hp: 640, range: 0, dmg: 0, rof: 1, vision: 160, size: 34 },
  nyx_barr:  { f: 'nyx', role: 'barr',  name: 'Câmara de Eclosão', building: true, module: true, cost: 200, build: 15, desc: 'Choca Caçadores. Evoluída: +6 criaturas no limite, choca 30% mais rápido e libera Simbiontes e Esporos Alados.',
               up: { cost: 250, build: 20 }, hp: 720, range: 0, dmg: 0, rof: 1, vision: 180, size: 40 },
  nyx_fact:  { f: 'nyx', role: 'fact',  name: 'Casulo de Mutação', building: true, module: true, cost: 300, build: 20, desc: 'Gera Carapaças, Bolsas Ácidas e Espinheiros. Evoluído: +6 criaturas no limite, 30% mais rápido e libera Behemoth e Cuspidor.',
               up: { cost: 350, build: 25 }, hp: 880, range: 0, dmg: 0, rof: 1, vision: 180, size: 44 },
  nyx_mineB: { f: 'nyx', role: 'mineB', name: 'Bolsa enterrada', building: true, hidden: true, mine: { trigger: 30, dmg: 140, splash: 80 },
               hp: 60, range: 0, dmg: 0, rof: 1, vision: 90, size: 10 },
  nyx_extB:  { f: 'nyx', role: 'extB',  name: 'Sifão enraizado', building: true, income: 6,
               hp: 300, range: 0, dmg: 0, rof: 1, vision: 150, size: 16 },
  nyx_towerB:{ f: 'nyx', role: 'towerB',name: 'Torre Espinheira', building: true,
               hp: 440, range: 220, dmg: 20, rof: 0.9, vision: 250, hitAir: true, hitGround: true, size: 15 }
};

G.TYPE_KEYS = Object.keys(G.TYPES);

// quem produz cada papel e com qual nível de módulo
G.PRODUCER = { ext: ['hq', 1], inf: ['barr', 1], scout: ['barr', 2], medic: ['barr', 2], mine: ['fact', 1], mech: ['fact', 1], tower: ['fact', 1], heavy: ['fact', 2], arty: ['fact', 2] };
G.POWER_CAP = 750; G.POWER_POP = 8;
G.UP_POP = 6;          // cada Quartel/Fábrica melhorado sustenta mais unidades
G.UP_SPEED = 1.3;      // e produz mais rápido
// Pesquisas do jogador (valem para todas as tropas: soldados, robôs, veículos e criaturas)
// wpn = armas: +20% de dano por nível; arm = blindagem: -15% de dano recebido por nível. O nível 3 exige Quartel ou Fábrica melhorado.
// míssil do Silo: custo por disparo, recarga (s), dano no centro e raio da explosão
G.MISSILE = { cost: 150, cd: 40, dmg: 150, splash: 72, speed: 420 };
G.RES = {
  wpn: { max: 3, step: 0.2, cost: [200, 325, 450], time: [25, 32, 40], names: { humano: 'Armamento', alien: 'Ferrões' }, icon: 'attack' },
  arm: { max: 3, step: 0.15, cost: [200, 325, 450], time: [25, 32, 40], names: { humano: 'Blindagem', alien: 'Carapaça' }, icon: 'army' },
  art: { max: 3, step: 0.25, cost: [175, 300, 425], time: [25, 32, 40], names: { humano: 'Artilharia', alien: 'Glândulas Ácidas' }, icon: 'strike', need: 'fact' }
};
G.RES_KEYS = ['wpn', 'arm', 'art'];
G.resName = function (f, k) { return G.RES[k].names[G.FACTIONS[f].kind === 'alien' ? 'alien' : 'humano']; };
G.MOD_RANGE = 300;     // distância máxima de um módulo novo até a base
G.MOD_NAMES = { hq: 'QG', barr: 'Quartel', fact: 'Fábrica' };

G.START_CREDITS = 700;
G.BASE_INCOME = 3;      // energia/s do QG
G.VENT_EVERY = 150;     // segundos entre novas erupções de éter
G.MAX_VENTS = 14;       // 2 jogadores (com 3 ou 4: G.MAX_VENTS4)
G.MAX_VENTS4 = 22;
G.MAX_PLAYERS = 4;
// cor de cada jogador (anel no chão, minimapa)
G.PCOLORS = ['#4fd6ff', '#ff6ad5', '#8dff5a', '#ffd23f'];

// Missões da campanha (o jogador escolhe a facção; o inimigo é a outra)
G.MISSIONS = [
  { id: 'm1', name: 'Cabeça de ponte',
    brief: 'Sua frota pousou perto de um posto avançado inimigo. Destrua a base deles antes que se fortaleçam.',
    goal: 'destroy', ai: 'facil', startArmy: ['inf', 'inf', 'inf', 'inf', 'heavy', 'scout'], enemyArmy: ['inf', 'inf', 'tower'],
    startMods: ['power', 'barr'], enemyMods: ['power', 'barr'], credits: 500, biome: 'marte' },
  { id: 'm2', name: 'A longa noite',
    brief: 'O inimigo vai lançar ondas contra sua colônia. Resista por 8 minutos até a chegada de reforços.',
    goal: 'survive', time: 480, ai: 'ondas', startArmy: ['inf', 'inf', 'inf', 'heavy', 'tower', 'tower'], enemyArmy: [],
    startMods: ['power', 'barr', 'fact'], enemyMods: ['power', 'power', 'barr', 'fact'], credits: 700, biome: 'cinza' },
  { id: 'm3', name: 'Coração da fronteira',
    brief: 'O inimigo controla as fendas de éter do vale. Expanda sua economia e destrua a base principal deles.',
    goal: 'destroy', ai: 'normal', startArmy: ['inf', 'inf', 'scout', 'ext'], enemyArmy: ['inf', 'inf', 'heavy', 'tower'],
    startMods: ['power'], enemyMods: ['power', 'barr'], credits: 600, biome: 'verde' }
];

G.AI_LEVELS = {
  facil:   { income: 0.7, wave: 10, waveGrow: 2, think: 1.5, strike: false },
  normal:  { income: 1.0, wave: 8,  waveGrow: 3, think: 1.0, strike: true },
  dificil: { income: 1.55, wave: 8, waveGrow: 4, think: 0.5, strike: true },
  brutal:  { income: 1.9, wave: 9,  waveGrow: 5, think: 0.35, strike: true },
  ondas:   { income: 1.2, wave: 6,  waveGrow: 3, think: 1.0, strike: true, wavesOnly: true }
};

G.typeOf = function (f, role) {
  var fac = G.FACTIONS[f];
  for (var i = 0; i < G.TYPE_KEYS.length; i++) {
    var k = G.TYPE_KEYS[i], t = G.TYPES[k];
    if (t.f === f && t.role === role) return k;
  }
  return fac.units[0];
};
