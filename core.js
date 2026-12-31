/* IO Builder core: the file format, CAN strings, import, export and checks.
 * No screen code in here, so it can also be run and tested with Node. */
(function (root) {
  'use strict';
  const P = typeof module !== 'undefined' && module.exports ? require('./params.js') : root.IOB_PARAMS;

  // ---------- Things that depend on the board or the C library ----------
  // Pins in the unit's parameter list. It has no 1-wire input.
  const BOARD = { name: 'unit', digital_in: ['DIN1', 'DIN2'], analog_in: ['AIN1', 'AIN2'], one_wire_in: [], digital_out: ['DOUT1', 'DOUT2'] };
  // The parts of the Onboard I/O tab. `fn` is how a rule line calls them, `scale` means a number with a multiplier and add.
  const ONBOARD = {
    digital_in:  { fn: 'di', label: 'Digital Input',  prefix: 'DIN' },
    analog_in:   { fn: 'ai', label: 'Analog Input',   prefix: 'AIN', scale: true },
    one_wire_in: { fn: 'ow', label: '1-Wire Input',   prefix: '1W',  scale: true },
    digital_out: { fn: 'do', label: 'Digital Output', prefix: 'DOUT', out: true }
  };
  /* What a new project starts with: the digital pins. Analog and 1-wire need a multiplier, so those are added by hand. */
  const newBoard = () => Object.fromEntries(Object.keys(ONBOARD).map(k => [k, ONBOARD[k].scale ? [] : BOARD[k].map(pin => ({ pin, name: pin }))]));
  // The numbered keys of the unit's own config that IO Builder can fill, and how many entries they hold.
  const KEYS = { baud: 31, query: 32, send: 33, receive: 34 }, BAUDS = [125, 250, 500, 1000];
  // The limits of the C library. Keep the two in step.
  const LIMIT = { dev: 16, block: 32, point: 64, rule: 32, when: 16, then: 4, regs: 32, name: 23, host: 39, label: 39, canString: 95, send: 30, receive: 60, window: 16, frame: 16, texts: 16, text: 16, pin: 11, seconds: 2000000, telemetry: 86400 };
  const POLL_S = 0.5, SLOTS = 60; // the C library reads Modbus and pins twice a second, and keeps the time of a function in 60 slots

  // ---------- Modbus and CAN vocabulary ----------
  const BLOCKS = {
    bit:           { read: 'Read Coil Status',       write: 'Write Single Coil',     onoff: true,  hint: 'ON/OFF, can be read and written' },
    inputbit:      { read: 'Read Input Status',      write: null,                    onoff: true,  hint: 'ON/OFF, read only' },
    register:      { read: 'Read Holding Registers', write: 'Write Single Register', onoff: false, hint: 'Numbers, can be read and written' },
    inputregister: { read: 'Read Input Registers',   write: null,                    onoff: false, hint: 'Numbers, read only' }
  };
  const READ = [
    ...Object.entries(BLOCKS).map(([id, b]) => ({ id, label: b.read })),
    { id: 'can', label: 'Read CAN Value' },
    { id: 'di', label: 'Onboard I/O (Digital Input)' },
    { id: 'ai', label: 'Onboard I/O (Analog Input)' },
    { id: 'ow', label: 'Onboard I/O (1-Wire Input)' }
  ];
  const WRITE = [
    { id: 'bit', label: BLOCKS.bit.write },
    { id: 'register', label: BLOCKS.register.write },
    { id: 'do', label: 'Onboard I/O (Digital Output)' },
    { id: 'canframe', label: 'Write CAN Frame' },
    { id: 'send', label: 'Send Telemetry' }
  ];
  const NUMBERS = ['uint8', 'int16', 'uint16', 'int32', 'uint32', 'float'];
  const TYPES = [...NUMBERS, 'string'], CAN_TYPES = [...NUMBERS, 'bool', 'string']; // Modbus has its own ON/OFF block types
  /* What a condition can look at, for each kind of value. All but "last" and the seconds work on the readings of the last over_s seconds. */
  // `value` is what the number or text to compare with means, `info` says it in a sentence. Both are shown in the rule form.
  const COUNT = 'Number of times';
  const AGG = {
    last:    { label: 'Current value (no aggregation)', kinds: ['onoff', 'number', 'text'],
      value: { onoff: 'State', number: 'Value', text: 'Text' },
      info: { onoff: 'Looks at the state right now.', number: 'Looks at the latest reading only. Value is in the same unit as the reading.', text: 'Looks at the latest text only. Capital letters matter.' },
      more: 'With "For", it must stay true for that many seconds without a break. Empty: at once.' },
    avg:     { label: 'Average',          kinds: ['number'], value: 'Average value', text: n => `average of ${n}`, info: 'The average of all readings in that time, in the same unit as the reading.' },
    min:     { label: 'Minimum',          kinds: ['number'], value: 'Lowest value',  text: n => `minimum of ${n}`, info: 'The lowest reading in that time, in the same unit as the reading.' },
    max:     { label: 'Maximum',          kinds: ['number'], value: 'Highest value', text: n => `maximum of ${n}`, info: 'The highest reading in that time, in the same unit as the reading.' },
    sum:     { label: 'Sum',              kinds: ['number'], value: 'Total',         text: n => `sum of ${n}`,     info: 'All readings in that time added together. More readings give a larger total.' },
    rises:   { label: 'Times turned ON',  kinds: ['onoff'],  value: COUNT, text: n => `times ${n} turned ON`,  info: 'A count: how many times it went from OFF to ON in that time.' },
    falls:   { label: 'Times turned OFF', kinds: ['onoff'],  value: COUNT, text: n => `times ${n} turned OFF`, info: 'A count: how many times it went from ON to OFF in that time.' },
    on_s:    { label: 'Seconds ON',       kinds: ['onoff'],  value: 'Seconds', seconds: true, text: n => `${n} ON`,  info: 'A time: how many seconds it has been ON without a break. It starts again from 0 when it turns OFF.' },
    off_s:   { label: 'Seconds OFF',      kinds: ['onoff'],  value: 'Seconds', seconds: true, text: n => `${n} OFF`, info: 'A time: how many seconds it has been OFF without a break. It starts again from 0 when it turns ON.' },
    changes: { label: 'Times changed',    kinds: ['onoff', 'text'], value: COUNT, text: n => `times ${n} changed`,
      info: { onoff: 'A count: how many times it turned ON or OFF in that time.', text: 'A count: how many times the text became a different one in that time.' } },
    matches: { label: 'Times equal to',   kinds: ['text'], wanted: true, value: COUNT, text: (n, w) => `times ${n} became ${w.text}`, // counted when the text turns into w.text
      info: 'A count: how many times the text changed to "Text to count" in that time. Staying the same is not counted again.' }
  };
  const aggOf = w => w.agg || 'last';
  const BYTES = { uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, float: 4 };
  const RANGE = { uint8: [0, 255], int16: [-32768, 32767], uint16: [0, 65535] };
  const OPS = { '==': '=', '!=': '≠', '>': '>', '>=': '≥', '<': '<', '<=': '≤' };
  const TEXT_OPS = { '==': '=', '!=': '≠', contains: 'contains', not_contains: 'does not contain', starts_with: 'starts with', ends_with: 'ends with', empty: 'is empty', not_empty: 'is not empty' };
  const noValue = op => op === 'empty' || op === 'not_empty'; // these need no text to compare with
  const words = type => (BYTES[type] > 2 ? 2 : 1);
  const signalSize = s => (s.type === 'string' ? s.len : s.type === 'bool' ? 1 : BYTES[s.type]);
  const isText = v => typeof v === 'string' && v.length > 0 && v.length <= LIMIT.text && /^[ !#-[\]-~]*$/.test(v) && v === v.trimEnd(); // plain letters, without " and \
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const isInt = v => Number.isInteger(v);
  const isEvery = v => isInt(v) && v >= 1 && v <= LIMIT.telemetry; // seconds between two sends to the cloud
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const isOff = x => x.on === false; // devices, CAN messages and rules are on unless the file says otherwise
  const nextId = ids => ids.reduce((m, n) => Math.max(m, Number(n) || 0), 0) + 1;
  const cleanName = s => String(s).trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_]/g, '');
  const deviceName = d => `${d.model || 'Device ' + d.id} (slave ${d.slave})`;

  // ---------- CAN strings, same format as the CAN tool ----------
  // Send:    t7DF802010C0000000000      (Query Frame. t = Standard ID, T = Extended ID, r/R = RTR Frame)
  // Receive: Bt2A18@0:01;BMS_Temps      (Broadcast Filter. ID 2A1, 8 bytes, byte 0 must be 01, tag)
  const encodeLabel = s => encodeURIComponent(String(s).trim().replace(/\s+/g, '_') || 'unnamed');

  function encodeCan(m) {
    const cmd = m.rtr ? (m.ext ? 'R' : 'r') : (m.ext ? 'T' : 't');
    const head = cmd + m.id + m.dlc;
    if (m.kind !== 'receive') return m.rtr ? head : head + m.data.slice(0, m.dlc).join('');
    const match = Object.keys(m.match).map(Number).sort((a, b) => a - b).map(i => `${i}:${m.match[i]}`).join('&');
    return `B${head}${match ? '@' + match : ''};${encodeLabel(m.label)}`;
  }

  const defaultLabel = (kind, id) => `${{ receive: 'Filter', send: 'Query', write: 'Write' }[kind]}_0x${id}`;

  /* Returns a message, or null when the text is not a valid CAN string. Says in `notes` when data bytes were filled in or left out. */
  function decodeCan(text, notes = []) {
    const p = /^(B?)([tTrR])(.*)$/.exec(String(text).trim());
    if (!p) return null;
    const receive = p[1] === 'B', ext = p[2] === 'T' || p[2] === 'R', rtr = p[2] === 'r' || p[2] === 'R';
    let rest = p[3], label = '', match = {};
    if (receive) {
      const semi = rest.indexOf(';');
      if (semi >= 0) {
        label = rest.slice(semi + 1); rest = rest.slice(0, semi);
        try { label = decodeURIComponent(label); } catch (e) { /* keep it as typed */ }
      }
      const at = rest.indexOf('@');
      if (at >= 0) {
        for (const c of rest.slice(at + 1).split('&').filter(Boolean)) {
          const q = /^([0-7]):([0-9A-Fa-f]{1,2})$/.exec(c);
          if (!q) return null;
          match[q[1]] = q[2].toUpperCase().padStart(2, '0');
        }
        rest = rest.slice(0, at);
      }
    }
    const h = (ext ? /^([0-9A-Fa-f]{8})([0-8])([0-9A-Fa-f]*)$/ : /^([0-9A-Fa-f]{3})([0-8])([0-9A-Fa-f]*)$/).exec(rest);
    if (!h || parseInt(h[1], 16) > (ext ? 0x1FFFFFFF : 0x7FF)) return null;
    const id = h[1].toUpperCase(), dlc = Number(h[2]), data = Array(8).fill('00');
    if (!receive && !rtr) {
      for (let i = 0; i < dlc && h[3].length >= i * 2 + 2; i++) data[i] = h[3].slice(i * 2, i * 2 + 2).toUpperCase();
      if (h[3].length < dlc * 2) notes.push(`"${p[0]}" has fewer data bytes than its DLC of ${dlc}. The missing bytes were set to 00.`);
      if (h[3].length > dlc * 2) notes.push(`"${p[0]}" has more data than its DLC of ${dlc}. The extra was left out.`);
    }
    for (const i in match) { if (Number(i) >= dlc) return null; data[i] = match[i]; }
    return { kind: receive ? 'receive' : 'send', id, ext, rtr, dlc, label: label || defaultLabel(receive ? 'receive' : 'send', id), data, match, signals: [] };
  }

  /* Two messages are the same only if they send the same bytes, or keep the same ID with the same filter bytes. */
  function canIdentity(m) {
    if (m.kind === 'write') return 'write ' + encodeCan(m); // the same bytes may also be a Query Frame
    return m.kind === 'send' ? encodeCan(m) : encodeCan({ ...m, dlc: 0, label: 'x' });
  }

  /* The three outputs of the CAN tool, letter for letter: 'js', 'c' or 'raw'. */
  function canStrings(p, format) {
    p = { can: p.can.filter(m => m.kind !== 'write' && !isOff(m)) }; // the CAN tool has no Write Frames, and the unit would keep sending them as queries
    if (!p.can.length) return '// No CAN messages yet.';
    if (format === 'raw') return p.can.map(encodeCan).join('\n');
    const c = format === 'c', lines = p.can.map((m, i) => {
      const name = m.label.replace(/\s+/g, ' ').replace(/\*\//g, '* /'); // must not end the comment early
      return `  "${encodeCan(m)}"${i < p.can.length - 1 ? ',' : ''} ${c ? `/* ID: 0x${m.id} - ${name} */` : `// ID: 0x${m.id} (${name})`}`;
    });
    return (c ? `/* CANForge Configuration Array Header */\n#define CAN_CONFIG_COUNT ${p.can.length}\n\nconst char* can_config_array[CAN_CONFIG_COUNT] = {\n` : 'const can_config_array = [\n')
      + lines.join('\n') + (c ? '\n};' : '\n];');
  }

  /* Finds the CAN strings in pasted text: a JS or C array, or plain strings by line or comma. Comments are skipped, except for the name in them. */
  function findCanStrings(text) {
    const items = []; let inComment = false;
    for (const line of text.split('\n')) {
      let code = line;
      if (inComment) { const end = code.indexOf('*/'); if (end < 0) continue; code = code.slice(end + 2); inComment = false; }
      const start = code.search(/\/\/|\/\*/);
      if (start >= 0) {
        const end = code[start + 1] === '*' ? code.indexOf('*/', start + 2) : code.length;
        inComment = end < 0;
        code = code.slice(0, start) + ' ' + (end < 0 ? '' : code.slice(end + 2));
      }
      const parts = code.split(',').map(s => s.trim()).filter(Boolean), bare = s => s.replace(/['"\[\]{}]/g, '').trim();
      const quoted = [...code.matchAll(/"([^"]*)"|'([^']*)'/g)].map(q => q[1] || q[2] || '').filter(s => s.trim());
      let found;
      if (parts.length && decodeCan(parts[0])) found = parts.map(s => (decodeCan(s) ? s : bare(s)));
      else if (quoted.length) found = quoted;
      else found = parts.map(bare).filter(s => s && (decodeCan(s) || !/[[\]{}#=]/.test(code))); // not a string: the code around an array
      const name = /ID: 0x[0-9A-F]+ (?:\((.+)\)|- (.+?) \*\/)\s*$/i.exec(line);
      found.forEach(s => items.push([s, found.length === 1 && name ? name[1] || name[2] : '']));
    }
    return items;
  }

  /* The real value of a signal, from eight hex bytes. */
  function decodeSignal(s, hexBytes, dlc) {
    const n = BYTES[s.type], start = Number(s.byte);
    if (!n || !isInt(start) || start < 0 || start + n > dlc) return null;
    let b = hexBytes.slice(start, start + n).map(x => parseInt(x || '0', 16));
    if (s.order === 'little') b = b.reverse();
    const v = new DataView(new ArrayBuffer(4));
    b.forEach((x, i) => v.setUint8(i, x));
    const raw = { uint8: () => v.getUint8(0), int16: () => v.getInt16(0), uint16: () => v.getUint16(0),
      int32: () => v.getInt32(0), uint32: () => v.getUint32(0), float: () => v.getFloat32(0) }[s.type]();
    return raw * Number(s.mul) + Number(s.add);
  }

  // ---------- The project being edited, and the file it becomes ----------
  const empty = () => ({ name: 'New site', modbus: { keys: {}, templates: {}, devices: [] }, bus: {}, can: [], board: newBoard(), rules: [], params: P.empty() });

  /* CAN messages as the lists of the file. */
  function canLists(messages) {
    const can = {}, send = messages.filter(m => m.kind === 'send'), receive = messages.filter(m => m.kind === 'receive');
    can.query = send.map(encodeCan);
    if (send.length) can.query_names = send.map(m => m.label); // only so the names survive an import; firmware ignores it
    can.broadcast = receive.map(encodeCan);
    can.signals = receive.flatMap(m => m.signals.map(s => ({ id: s.id, name: s.name, from: encodeLabel(m.label), byte: s.byte, type: s.type,
      ...(s.type === 'string' ? { len: s.len } : s.type === 'bool' ? { bit: s.bit } : { order: s.order, mul: s.mul, add: s.add }) })));
    const cloud = receive.filter(m => m.telemetry);
    if (cloud.length) can.telemetry = cloud.map(m => ({ from: encodeLabel(m.label), every_s: m.telemetry.every_s })); // a filter that is not listed is not sent on its own
    const write = messages.filter(m => m.kind === 'write');
    if (write.length) can.write = write.map(m => ({ id: m.frame, name: m.label, ...(isOff(m) ? { on: false } : {}), frame: encodeCan(m) })); // sent only when a rule says so
    return can;
  }

  /* The parameters of one section that are filled in, in the order of the list. The rest is left out, so the unit keeps what it has. */
  function filledIn(p, section) {
    const values = (p.params || {})[section] || {};
    return Object.fromEntries(P.PARAMS.filter(d => d.section === section && values[d.name] !== undefined).map(d => [d.name, values[d.name]]));
  }

  function toFile(p) {
    const can = filledIn(p, 'can'), off = canLists(p.can.filter(m => isOff(m) && m.kind !== 'write'));
    if (isInt(p.bus.baud)) can.baud = p.bus.baud;         // kbit/s
    if (isInt(p.bus.query)) can.query_ms = p.bus.query;   // CAN Query Sampling Rate
    Object.assign(can, canLists(p.can.filter(m => !isOff(m) || m.kind === 'write')));
    // The lists above are plain text that firmware uses as it is, so what is disabled has to be kept out of them
    if (off.query.length || off.broadcast.length) can.disabled = Object.fromEntries(Object.entries(off).filter(([, list]) => list.length));
    const board = Object.fromEntries(Object.entries(ONBOARD).map(([k, o]) => [k, p.board[k].map(x => ({ pin: x.pin, name: x.name, ...(o.scale ? { mul: x.mul, add: x.add } : {}) }))]));
    const own = Object.fromEntries(['connections', 'device', 'power'].map(k => [k, filledIn(p, k)]).filter(([, v]) => Object.keys(v).length));
    return { schema: 1, name: p.name, ...own, modbus: p.modbus, can, board, rules: p.rules };
  }

  /* A copy of a file for the screen, with dots in place of the passwords. */
  function hideSecrets(file) {
    const out = JSON.parse(JSON.stringify(file));
    for (const d of P.PARAMS) if (d.secret && out[d.section] && out[d.section][d.name]) out[d.section][d.name] = '••••••';
    return out;
  }

  /* The CAN part as the numbered config of units with the older firmware. Import reads the same. */
  function toDeviceConfig(p) {
    const c = toFile(p).can, out = {};
    if ('baud' in c) out[KEYS.baud] = c.baud;
    if ('query_ms' in c) out[KEYS.query] = c.query_ms;
    out[KEYS.send] = c.query; out[KEYS.receive] = c.broadcast;
    return out;
  }

  /* The onboard lists of a file. Older files have none: they get the usual pins, plus any other pin their rules use. */
  function readBoard(src, rules) {
    const board = newBoard();
    if (src === undefined) {
      for (const r of rules) for (const x of [...r.when, ...r.then]) {
        if (x.src !== 'board' || typeof x.pin !== 'string' || Object.values(board).flat().some(y => y.pin === x.pin)) continue;
        board[x.pin.startsWith('DO') ? 'digital_out' : 'digital_in'].push({ pin: x.pin, name: x.pin });
      }
      return board;
    }
    if (!isObj(src)) throw new Error('"board" must be an object.');
    for (const [k, o] of Object.entries(ONBOARD)) {
      const list = k in src ? src[k] : [];
      if (!Array.isArray(list) || list.some(x => !isObj(x))) throw new Error(`"board.${k}" must be a list.`);
      board[k] = list.map(x => ({ pin: String(x.pin || ''), name: String(x.name || x.pin || ''), ...(o.scale ? { mul: 'mul' in x ? x.mul : 1, add: 'add' in x ? x.add : 0 } : {}) }));
    }
    return board;
  }

  /* Brings rules from older files up to date.
   * They had one time for the whole rule. It was already counted for each line, so each line gets it.
   * Seconds ON and OFF had a time to look back over. Now the value itself is the time. */
  function timePerLine(rules) {
    for (const r of rules) {
      for (const w of r.when) if (AGG[aggOf(w)] && AGG[aggOf(w)].seconds) { delete w.over_s; delete w.min_points; if (w.op === '==') w.op = '>='; }
      if ('for_s' in r) for (const w of r.when) if (!('for_s' in w) && aggOf(w) === 'last' && r.for_s) w.for_s = r.for_s;
      delete r.for_s;
    }
    return rules;
  }

  /* Files made before the pins had their firmware names used DI-1 and DO-1. */
  function renamePins(rules) {
    for (const r of rules) for (const x of [...r.when, ...r.then]) if (typeof x.pin === 'string') x.pin = x.pin.replace(/^D([IO])-(\d+)$/, (all, d, n) => (d === 'I' ? 'DIN' : 'DOUT') + n);
    return rules;
  }

  /* JSON with short objects kept on one line, so a rule or a mapping can be read at a glance. */
  function format(v, pad = '') {
    const flat = x => {
      if (Array.isArray(x)) return x.length ? (x.some(isObj) ? `[ ${x.map(flat).join(', ')} ]` : `[${x.map(flat).join(', ')}]`) : '[]';
      if (isObj(x)) { const e = Object.entries(x); return e.length ? `{ ${e.map(([k, y]) => `${JSON.stringify(k)}: ${flat(y)}`).join(', ')} }` : '{}'; }
      return JSON.stringify(x);
    };
    const one = flat(v);
    if (typeof v !== 'object' || v === null || one.length <= 2 || (pad && pad.length + one.length <= 110)) return one;
    const inner = pad + '  ';
    return Array.isArray(v)
      ? `[\n${v.map(x => inner + format(x, inner)).join(',\n')}\n${pad}]`
      : `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${format(x, inner)}`).join(',\n')}\n${pad}}`;
  }

  // ---------- Import ----------
  /* The parameters in a file. What cannot be shown in the form is left out and noted. The rest is checked later, like anything typed. */
  function readParams(doc, notes) {
    const out = P.empty();
    for (const section of P.SECTIONS) {
      const src = doc[section];
      if (src === undefined) continue;
      if (!isObj(src)) throw new Error(`"${section}" must be an object.`);
      const known = P.PARAMS.filter(d => d.section === section);
      for (const d of known) {
        const v = src[d.name];
        if (v === undefined || v === null || v === '') continue;
        const list = d.type === 'filters' || d.type === 'frames';
        if (list ? !Array.isArray(v) || v.some(x => !isObj(x)) : typeof v === 'object') { notes.push(`Skipped "${section}.${d.name}": it is not in the right form.`); continue; }
        if (!list || v.length) out[section][d.name] = JSON.parse(JSON.stringify(v));
      }
      if (section !== 'can') Object.keys(src).filter(k => !known.some(d => d.name === k)).forEach(k => notes.push(`Left out "${section}.${k}": IO Builder has no such parameter.`));
    }
    return out;
  }

  function readModbus(src) {
    const m = { ...src, keys: src.keys || {}, templates: src.templates || {}, devices: src.devices || [] };
    if (!isObj(m.keys) || !isObj(m.templates) || !Array.isArray(m.devices)) throw new Error('The Modbus part is not in the Modbus Builder format.');
    for (const [id, blocks] of Object.entries(m.templates)) {
      if (!Array.isArray(blocks) || blocks.some(b => !isObj(b) || !isObj(b.map || {}) || Object.values(b.map || {}).some(a => !Array.isArray(a)))) {
        throw new Error(`Modbus template ${id} is not in the Modbus Builder format.`);
      }
      blocks.forEach(b => { if (!b.map) b.map = {}; });
    }
    m.keys = Object.fromEntries(Object.entries(m.keys).map(([k, n]) => [k, String(n)]));
    if (m.devices.some(d => !isObj(d))) throw new Error('The Modbus device list is not in the Modbus Builder format.');
    m.devices.forEach(d => { if ('telemetry' in d && !isObj(d.telemetry)) throw new Error(`${deviceName(d)}: "telemetry" must look like { "every_s": 60 }. Leave it out to send nothing.`); });
    return m;
  }

  function withUids(list, used = []) {
    let n = nextId(used.map(u => u.slice(1)));
    list.forEach(m => { m.uid = 'm' + n++; });
    return list;
  }

  /* The CAN messages in the "can" part of a file, or in its "disabled" part. */
  function readCan(c, at, notes) {
    const list = [];
    for (const k of ['query', 'broadcast', 'signals', 'telemetry', 'write']) if (k in c && !Array.isArray(c[k])) throw new Error(`"${at}.${k}" must be a list.`);
    for (const [kind, texts] of [['send', c.query], ['receive', c.broadcast]]) {
      (texts || []).forEach((s, i) => {
        const m = decodeCan(s, notes);
        if (!m || m.kind !== kind) { notes.push(`Skipped CAN text "${s}": it is not a valid ${kind === 'send' ? 'Query Frame' : 'Broadcast Filter'}.`); return; }
        const label = kind === 'send' && Array.isArray(c.query_names) && c.query_names[i];
        if (typeof label === 'string' && label) m.label = label;
        list.push(m);
      });
    }
    for (const s of c.signals || []) {
      const m = isObj(s) && list.find(x => x.kind === 'receive' && encodeLabel(x.label) === s.from);
      if (!m) { notes.push(`Skipped CAN value "${s && s.name}": there is no Broadcast Filter called "${s && s.from}".`); continue; }
      m.signals.push({ id: s.id, name: String(s.name || ''), byte: s.byte, type: s.type, order: s.order === 'little' ? 'little' : 'big',
        mul: 'mul' in s ? s.mul : 1, add: 'add' in s ? s.add : 0, ...(s.type === 'string' ? { len: s.len } : s.type === 'bool' ? { bit: s.bit || 0 } : {}) });
    }
    for (const t of c.telemetry || []) {
      const m = isObj(t) && list.find(x => x.kind === 'receive' && encodeLabel(x.label) === t.from);
      if (m) m.telemetry = { every_s: t.every_s }; else notes.push(`Skipped CAN telemetry for "${t && t.from}": there is no Broadcast Filter with that tag.`);
    }
    for (const w of c.write || []) {
      const m = isObj(w) && decodeCan(w.frame, notes);
      if (!m || m.kind !== 'send') { notes.push(`Skipped Write Frame "${w && w.name}": it is not a valid CAN string.`); continue; }
      list.push({ ...m, kind: 'write', frame: w.id, label: String(w.name || '') || defaultLabel('write', m.id), ...(isOff(w) ? { on: false } : {}) });
    }
    return list;
  }

  /* Reads an IO Builder file, a unit's own config, a Modbus Builder config, or CAN tool strings.
   * Returns { project, what, notes } or throws an Error that can be shown as it is. */
  function importText(text, current) {
    const notes = [];
    text = String(text).trim();
    if (!text) throw new Error('There is nothing to import.');
    const command = /^\*(?:set|resp),(\d+),([\s\S]*?)#?$/.exec(text); // a command as sent to or answered by the unit
    if (command) {
      if (!['158', String(KEYS.send), String(KEYS.receive)].includes(command[1])) throw new Error(`Command ${command[1]} does not carry CAN lists. Use 33, 34 or 158.`);
      text = command[2].trim();
    }
    let doc;
    try { doc = JSON.parse(text); } catch (e) {
      if (text[0] === '{') throw new Error('This is not valid JSON: ' + e.message);
    }

    if (isObj(doc) && ['modbus', 'rules', ...P.SECTIONS].some(k => k in doc)) {
      if ('schema' in doc && doc.schema !== 1) throw new Error(`This file uses format ${doc.schema}. This version of IO Builder reads format 1.`);
      for (const k of ['modbus', 'can']) if (k in doc && !isObj(doc[k])) throw new Error(`"${k}" must be an object.`);
      const p = empty(), c = { ...doc.can };
      // Files made before 25 December 2026 used these older names
      for (const [older, now] of [['send', 'query'], ['send_names', 'query_names'], ['receive', 'broadcast']]) {
        if (!(older in c)) continue;
        if (now in c) notes.push(`Left out "can.${older}": the file also has "can.${now}", which replaced it.`);
        else c[now] = c[older];
      }
      if (isInt(c.baud)) p.bus.baud = c.baud;
      if (isInt(c.query_ms)) p.bus.query = c.query_ms;
      p.name = typeof doc.name === 'string' && doc.name.trim() ? doc.name.trim() : 'Imported site';
      p.params = readParams(doc, notes);
      p.modbus = readModbus(doc.modbus || {});
      p.can = readCan(c, 'can', notes);
      if ('disabled' in c) {
        if (!isObj(c.disabled)) throw new Error('"can.disabled" must be an object.');
        p.can.push(...readCan(c.disabled, 'can.disabled', notes).map(m => ({ ...m, on: false })));
      }
      withUids(p.can);
      if ('rules' in doc && (!Array.isArray(doc.rules) || doc.rules.some(r => !isObj(r) || !Array.isArray(r.when) || !Array.isArray(r.then)
          || r.when.some(x => !isObj(x)) || r.then.some(x => !isObj(x))))) {
        throw new Error('"rules" must be a list of rules, each with "when" and "then".');
      }
      p.rules = timePerLine(renamePins(doc.rules || []));
      p.board = readBoard(doc.board, p.rules);
      stopRules(p, notes);
      const extra = Object.keys(doc).filter(k => !['schema', 'name', 'modbus', 'board', 'rules', ...P.SECTIONS].includes(k));
      if (extra.length) notes.push(`Left out, not part of the format: ${extra.join(', ')}.`);
      return { project: p, what: 'Imported the whole file', notes };
    }

    if (isObj(doc) && ('templates' in doc || 'devices' in doc)) {
      const p = { ...current, modbus: readModbus(doc), rules: current.rules }, stopped = stopRules(p, notes);
      return { project: p, what: `Imported the Modbus configuration. CAN ${stopped ? 'was' : 'and Rules were'} not changed`, notes };
    }
    const unit = isObj(doc) && Object.values(KEYS).some(k => k in doc);
    if (isObj(doc) && !unit) throw new Error('This JSON has no part that IO Builder knows, such as "modbus", "can" or "connections", so there is nothing to import.');

    // CAN tool output: a JSON list, a JS or C array with comments, or one string per line
    let items = []; const bus = { ...current.bus };
    if (unit) {
      for (const k of [KEYS.send, KEYS.receive]) {
        if (k in doc && !Array.isArray(doc[k])) throw new Error(`Key ${k} must be a list of CAN strings.`);
        for (const s of doc[k] || []) if (String(s).trim()) items.push([s]); // units pad the list with empty text
      }
      if (isInt(doc[KEYS.baud])) bus.baud = doc[KEYS.baud];
      if (isInt(doc[KEYS.query])) bus.query = doc[KEYS.query];
      const other = [35, 36, 37].filter(k => Array.isArray(doc[k]) && doc[k].some(Boolean));
      if (other.length) notes.push(`Not imported: key ${other.join(', ')}. IO Builder does not handle immobilise and general CAN commands.`);
      if (doc[43] && BOARD.name !== 'unit' && !String(doc[43]).startsWith(BOARD.name)) notes.push(`This config is from a ${doc[43]}, not a ${BOARD.name}.`);
    } else if (Array.isArray(doc)) doc.forEach(s => items.push([s]));
    else items = findCanStrings(text);
    const can = current.can.slice(); let count = 0;
    for (const [s, label] of items) {
      const m = decodeCan(s, notes);
      if (!m) { notes.push(`Skipped "${String(s).slice(0, 60)}": it is not a valid CAN string.`); continue; }
      if (m.kind === 'send' && label) m.label = label;
      const i = can.findIndex(x => canIdentity(x) === canIdentity(m));
      if (i >= 0) { m.uid = can[i].uid; m.signals = can[i].signals; if (can[i].telemetry) m.telemetry = can[i].telemetry; can[i] = m; }
      else { withUids([m], can.map(x => x.uid)); can.push(m); }
      count++;
    }
    if (!count && !unit) throw new Error(notes.length ? notes.slice(0, 3).join(' ') : 'No CAN strings or JSON were found in this text.');
    return { project: { ...current, bus, can }, what: `Imported ${count} CAN message${count === 1 ? '' : 's'}${unit ? ' and the CAN speed' : ''}. Modbus and Rules were not changed`, notes };
  }

  // ---------- What a rule can use ----------
  /* Everything readable or writable. If one template lists a name twice, the first block counts, as in the C library. */
  function points(p) {
    const out = [];
    for (const d of p.modbus.devices) {
      const seen = new Set();
      for (const b of p.modbus.templates[d.tpl_id] || []) {
        const kind = BLOCKS[b.type];
        const keys = Object.keys(b.map).sort((x, y) => b.map[x][0] - b.map[y][0]);
        for (const key of keys) {
          if (seen.has(key) || !kind) continue;
          seen.add(key);
          out.push({ fn: b.type, group: String(d.id), groupName: deviceName(d), id: key, name: p.modbus.keys[key] || `key ${key}`, off: isOff(d) && deviceName(d),
            onoff: kind.onoff, kind: kind.onoff ? 'onoff' : b.map[key][2] === 'string' ? 'text' : 'number', write: kind.write && b.map[key][2] !== 'string' ? b.type : null, wide: words(b.map[key][2]) > 1 });
        }
      }
    }
    for (const m of p.can) for (const s of m.signals) {
      out.push({ fn: 'can', group: m.uid, groupName: m.label, id: String(s.id), name: s.name, off: isOff(m) && m.label, onoff: s.type === 'bool', kind: s.type === 'bool' ? 'onoff' : s.type === 'string' ? 'text' : 'number', write: null });
    }
    for (const m of p.can) if (m.kind === 'write') out.push({ fn: 'canframe', group: '', groupName: '', id: String(m.frame), name: m.label, off: isOff(m) && m.label, onoff: false, write: 'canframe' });
    for (const [k, o] of Object.entries(ONBOARD)) for (const x of p.board[k]) {
      out.push({ fn: o.fn, group: '', groupName: '', id: x.pin, name: x.name, pin: x.pin, onoff: !o.scale, kind: o.scale ? 'number' : 'onoff', write: o.out ? 'do' : null });
    }
    return out;
  }

  /* The point a rule line refers to, or undefined. */
  function findPoint(list, x) {
    if (x.do === 'can') return typeof x.frame === 'number' && list.find(q => q.fn === 'canframe' && q.id === String(x.frame));
    if (x.src === 'modbus') return typeof x.dev === 'number' && typeof x.key === 'number' && list.find(q => BLOCKS[q.fn] && q.group === String(x.dev) && q.id === String(x.key));
    if (x.src === 'can') return typeof x.signal === 'number' && list.find(q => q.fn === 'can' && q.id === String(x.signal));
    if (x.src === 'board') return typeof x.pin === 'string' && list.find(q => 'pin' in q && q.id === x.pin);
    return undefined;
  }

  /* The names of the disabled devices and CAN messages a rule uses. Such a rule cannot be on. */
  function disabledIn(p, r, list = points(p)) {
    const used = [...r.when, ...r.then, ...r.then.filter(t => t.do === 'can' && 'end_frame' in t).map(t => ({ do: 'can', frame: t.end_frame }))];
    return [...new Set(used.map(x => findPoint(list, x)).map(q => q && q.off).filter(Boolean))];
  }
  const switchOff = r => { const { id, name, on, ...rest } = r; return { id, name, on: false, ...rest }; };

  /* Switches off the rules of an imported project that use something disabled. Returns how many. */
  function stopRules(p, notes) {
    const list = points(p); let n = 0;
    const rules = p.rules.map(r => {
      const off = isOff(r) ? [] : disabledIn(p, r, list);
      if (!off.length) return r;
      n++; notes.push(`The rule "${r.name || r.id}" was disabled, because it uses something that is disabled: ${off.join(', ')}.`);
      return switchOff(r);
    });
    if (n) p.rules = rules;
    return n;
  }

  /* The reverse: the fields a rule line stores for a point. */
  function pointRef(q) {
    if (q.fn === 'can') return { src: 'can', signal: Number(q.id) };
    if ('pin' in q) return { src: 'board', pin: q.id };
    return { src: 'modbus', dev: Number(q.group), key: Number(q.id) };
  }

  /* door_1 door_2 door_3 door_4 -> "door_1 to door_4" */
  function nameList(names) {
    const n = names.map(s => /^(.*?)(\d+)$/.exec(s));
    if (names.length > 2 && n.every((x, i) => x && x[1] === n[0][1] && Number(x[2]) === Number(n[0][2]) + i)) return `${names[0]} to ${names[names.length - 1]}`;
    return names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ');
  }

  function describeRule(p, r) {
    const list = points(p);
    const label = x => {
      const q = findPoint(list, x);
      if (!q) return 'missing input or output';
      const twin = list.some(o => o !== q && o.name === q.name && o.group !== q.group && !('pin' in o));
      return twin ? `${q.groupName} ${q.name}` : q.name;
    };
    const frameName = id => (list.find(q => q.fn === 'canframe' && q.id === String(id)) || { name: 'missing CAN frame' }).name;
    const shown = (x, v) => { const q = findPoint(list, x); return q && q.onoff ? (v ? 'ON' : 'OFF') : v; };
    const groups = [];
    for (const w of r.when) {
      const agg = aggOf(w), f = AGG[agg], points = w.min_points > 1 ? `, at least ${w.min_points} points` : '';
      const cond = f && f.seconds ? `for ${{ '>': 'more than', '>=': 'at least' }[w.op] || w.op} ${w.value} s` : agg === 'last' ? `${OPS[w.op] || TEXT_OPS[w.op] || '?'}${noValue(w.op) ? '' : ' ' + shown(w, w.value)}${w.for_s ? ` for ${w.for_s} s` : ''}` : `in ${w.over_s} s ${OPS[w.op] || '?'} ${w.value}${points}`;
      const g = groups[groups.length - 1];
      if (g && g.cond === cond && g.agg === agg && g.w.text === w.text) g.names.push(label(w)); else groups.push({ cond, agg, w, wrap: f && f.text, names: [label(w)] });
    }
    const word = r.when.length > 1 ? (r.match === 'any' ? 'any of ' : 'all of ') : '';
    return {
      when: word + groups.map(g => `${g.wrap ? g.wrap(nameList(g.names), g.w) : nameList(g.names)} ${g.cond}`).join('; '),
      then: r.then.map(t => (t.do === 'send' ? 'send telemetry'
        : t.do === 'can' ? `write CAN frame ${frameName(t.frame)}${t.every_s ? ` every ${t.every_s} s` : ''}${'end_frame' in t ? `, then ${frameName(t.end_frame)}` : ''}`
        : `${label(t)} ${shown(t, t.value)}${'back' in t ? `, then ${shown(t, t.back)}` : ''}`)).join('; ')
    };
  }

  // ---------- Checks ----------
  /* Lists what is wrong. An "error" is something the C library refuses or that cannot work. */
  function check(p) {
    const out = [], list = points(p), m = p.modbus;
    const err = (tab, text) => out.push({ level: 'error', tab, text });
    const warn = (tab, text) => out.push({ level: 'warning', tab, text });
    const repeated = a => [...new Set(a.filter((x, i) => a.indexOf(x) !== i))];

    // Modbus
    if (m.devices.length > LIMIT.dev) err('modbus', `There are ${m.devices.length} devices. The C library takes ${LIMIT.dev}.`);
    repeated(m.devices.map(d => d.id)).forEach(id => err('modbus', `Two devices have the ID ${id}.`));
    repeated(m.devices.filter(d => !isOff(d)).map(d => `slave ${d.slave} at ${d.host}:${d.port}`)).forEach(x => warn('modbus', `Two devices use ${x}.`));
    for (const d of m.devices) {
      const n = deviceName(d);
      if (!isInt(d.id) || d.id < 0) err('modbus', `${n}: the ID must be a whole number.`);
      if (!isInt(d.slave) || d.slave < 1 || d.slave > 247) err('modbus', `${n}: the slave ID must be 1 to 247.`);
      if (!isInt(d.port) || d.port < 1 || d.port > 65535) err('modbus', `${n}: the port must be 1 to 65535.`);
      if (!d.host) err('modbus', `${n}: the host is empty.`);
      else if (String(d.host).length > LIMIT.host) err('modbus', `${n}: the host is longer than ${LIMIT.host} characters.`);
      if (!m.templates[d.tpl_id]) err('modbus', `${n}: template ${d.tpl_id} does not exist.`);
      if (d.telemetry && !isEvery(d.telemetry.every_s)) err('modbus', `${n}: the telemetry interval must be 1 to ${LIMIT.telemetry} whole seconds.`);
    }
    for (const [tpl, blocks] of Object.entries(m.templates)) {
      repeated(blocks.flatMap(b => Object.keys(b.map))).forEach(k =>
        warn('modbus', `Template ${tpl}: ${m.keys[k] || 'key ' + k} is in two blocks. Rules will use the first one.`));
      blocks.forEach((b, i) => {
        const at = `Template ${tpl}, block ${i + 1}`, kind = BLOCKS[b.type];
        if (!kind) { err('modbus', `${at}: "${b.type}" is not a known block type.`); return; }
        const max = kind.onoff ? 2000 : 125;
        if (!isInt(b.addr) || b.addr < 0 || b.addr > 65535) err('modbus', `${at}: the start address must be 0 to 65535.`);
        if (!isInt(b.count) || b.count < 1 || b.count > max) err('modbus', `${at}: the count must be 1 to ${max}.`);
        else if (b.addr + b.count > 65536) err('modbus', `${at}: the block runs past address 65535.`);
        for (const [k, a] of Object.entries(b.map)) {
          const n = `${at}, ${m.keys[k] || 'key ' + k}`;
          if (!m.keys[k]) err('modbus', `${at}: key ${k} is not in the names list.`);
          if (!TYPES.includes(a[2])) { err('modbus', `${n}: "${a[2]}" is not a known data type.`); continue; }
          if (a[2] === 'string' && !kind.onoff) {
            if (!isInt(a[1]) || a[1] < 1 || a[1] > LIMIT.text / 2) err('modbus', `${n}: text can be 1 to ${LIMIT.text / 2} registers long, 2 letters in each.`);
            else if (!isInt(a[0]) || a[0] < 0 || a[0] + a[1] > b.count) err('modbus', `${n}: runs past the block, which has ${b.count}.`);
            continue;
          }
          const size = kind.onoff ? 1 : words(a[2]);
          if (!isInt(a[0]) || a[0] < 0 || a[0] + size > b.count) err('modbus', `${n}: offset ${a[0]} is outside the block, which has ${b.count}.`);
          if (!isNum(a[3]) || a[3] === 0) err('modbus', `${n}: the multiplier cannot be 0.`);
          if (!isNum(a[4])) err('modbus', `${n}: the add value must be a number.`);
          if (kind.onoff && (a[3] !== 1 || a[4] !== 0 || words(a[2]) > 1 || a[2] === 'string')) err('modbus', `${n}: an ON/OFF value needs a 16-bit or smaller type, multiplier 1 and add 0.`);
          else if (a[1] !== size) warn('modbus', `${n}: ${a[2]} normally has length ${size}, not ${a[1]}.`);
        }
      });
    }
    Object.values(m.keys).filter(n => String(n).length > LIMIT.name).forEach(n => warn('modbus', `The name ${n} is cut to ${LIMIT.name} characters in telemetry.`));

    // CAN
    const receive = p.can.filter(x => x.kind === 'receive'), signals = receive.flatMap(x => x.signals), kept = receive.filter(x => !isOff(x)).length, sent = p.can.filter(x => x.kind === 'send' && !isOff(x)).length, writes = p.can.filter(x => x.kind === 'write');
    if (sent > LIMIT.send) err('can', `There are ${sent} Query Frames. The ${BOARD.name} has room for ${LIMIT.send}.`);
    if (kept > LIMIT.receive) err('can', `There are ${kept} Broadcast Filters. The ${BOARD.name} has room for ${LIMIT.receive}.`);
    if (p.can.length && !p.bus.baud) warn('can', 'Choose the CAN speed. It must match the other units on the bus.');
    else if (p.bus.baud && !BAUDS.includes(p.bus.baud)) err('can', `${p.bus.baud} is not a usual CAN speed. Use ${BAUDS.join(', ')} kbit/s.`);
    if (sent && !isInt(p.bus.query)) warn('can', 'Set the CAN Query Sampling Rate.');
    repeated(p.can.map(canIdentity)).forEach(s => warn('can', `The same CAN message is listed twice: ${p.can.find(x => canIdentity(x) === s).label}.`));
    repeated(writes.map(x => x.frame)).forEach(id => err('can', `Two Write Frames have the ID ${id}.`));
    writes.filter(x => !isInt(x.frame)).forEach(x => err('can', `${x.label}: the ID must be a whole number.`));
    repeated(writes.map(x => x.label)).forEach(l => warn('can', `Two Write Frames are called ${l}.`));
    repeated(receive.map(x => encodeLabel(x.label))).forEach(l => {
      const used = receive.some(x => encodeLabel(x.label) === l && (x.signals.length || x.telemetry));
      (used ? err : warn)('can', `Two Broadcast Filters have the tag ${decodeURIComponent(l)}. Each needs its own.`);
    });
    for (const x of p.can) if (x.data.some(v => !/^[0-9A-F]{2}$/.test(v)) || !decodeCan(encodeCan(x))) err('can', `${x.label}: the ID, length or bytes are not valid.`);
    for (const x of receive) {
      if (x.telemetry && !isEvery(x.telemetry.every_s)) err('can', `${x.label}: the telemetry interval must be 1 to ${LIMIT.telemetry} whole seconds.`);
      if (x.telemetry && !x.signals.length) warn('can', `${x.label}: is sent to telemetry but has no values listed.`);
      if (!x.signals.length && !x.telemetry) continue;
      if (x.rtr && x.signals.length) err('can', `${x.label}: an RTR Frame carries no data, so it cannot have values.`);
      if (encodeLabel(x.label).length > LIMIT.label || encodeCan(x).length > LIMIT.canString) err('can', `${x.label}: the name is too long. Use up to ${LIMIT.label} characters.`);
      for (const s of x.signals) {
        const n = `${x.label}, ${s.name || 'unnamed value'}`;
        if (!s.name) err('can', `${n}: the name is empty.`);
        else if (s.name.length > LIMIT.name) warn('can', `The name ${s.name} is cut to ${LIMIT.name} characters in telemetry.`);
        if (!isInt(s.id)) err('can', `${n}: the ID must be a whole number.`);
        if (!CAN_TYPES.includes(s.type)) { err('can', `${n}: "${s.type}" is not a known data type.`); continue; }
        if (s.type === 'string' && (!isInt(s.len) || s.len < 1 || s.len > 8)) { err('can', `${n}: the length must be 1 to 8 bytes.`); continue; }
        if (s.type === 'bool' && (!isInt(s.bit) || s.bit < 0 || s.bit > 7)) err('can', `${n}: the bit must be 0 to 7.`);
        if (!isInt(s.byte) || s.byte < 0 || s.byte + signalSize(s) > x.dlc) err('can', `${n}: ${s.type} from byte ${s.byte} does not fit in ${x.dlc} bytes.`);
        if (s.type === 'string' || s.type === 'bool') continue;
        if (!isNum(s.mul) || s.mul === 0) err('can', `${n}: the multiplier cannot be 0.`);
        if (!isNum(s.add)) err('can', `${n}: the add value must be a number.`);
      }
    }
    repeated(signals.map(s => s.id)).forEach(id => err('can', `Two CAN values have the ID ${id}.`));
    repeated(signals.map(s => s.name).filter(Boolean)).forEach(n => warn('can', `Two CAN values are called ${n}, so telemetry cannot tell them apart.`));

    // Parameters
    for (const d of P.PARAMS) {
      const values = (p.params || {})[d.section] || {}, v = values[d.name];
      if (v === undefined) continue;
      P.problems(d, v).forEach(t => err(d.section, t));
      if (d.type === 'pin' && typeof v === 'string' && !p.board[d.from].some(x => x.pin === v)) err(d.section, `${d.group}, ${d.label}: ${v} is no longer a ${ONBOARD[d.from].label} in the Onboard I/O tab.`);
      if (P.unused(d, values)) warn(d.section, `${d.label} is filled in, but the chosen ${P.PARAMS.find(x => x.section === d.section && x.name === d.only[0]).label} does not use it.`);
    }

    // Onboard I/O
    const onboard = Object.entries(ONBOARD).flatMap(([k, o]) => p.board[k].map(x => ({ ...x, k, o })));
    repeated(onboard.map(x => x.pin).filter(Boolean)).forEach(pin => err('board', `The pin ${pin} is listed twice.`));
    repeated(onboard.map(x => x.name).filter(Boolean)).forEach(n => warn('board', `Two onboard inputs or outputs are called ${n}, so telemetry cannot tell them apart.`));
    for (const x of onboard) {
      const n = `${x.o.label} ${x.name || x.pin || 'without a name'}`;
      if (!/^[A-Za-z0-9_]+$/.test(x.pin)) err('board', `${n}: the pin must be letters, numbers and _.`);
      else if (x.pin.length > LIMIT.pin) err('board', `${n}: the pin is longer than ${LIMIT.pin} characters.`);
      else if (BOARD[x.k].length && !BOARD[x.k].includes(x.pin)) warn('board', `${x.pin} is not in the ${BOARD.name} parameter list, which has ${BOARD[x.k].join(' and ')}.`);
      if (!x.name) err('board', `${n}: the name is empty.`);
      else if (/["\\]/.test(x.name)) err('board', `${n}: the name must not contain " or \\.`);
      else if (x.name.length > LIMIT.name) warn('board', `The name ${x.name} is cut to ${LIMIT.name} characters in telemetry.`);
      if (x.o.scale && (!isNum(x.mul) || x.mul === 0)) err('board', `${n}: the multiplier cannot be 0.`);
      if (x.o.scale && !isNum(x.add)) err('board', `${n}: the add value must be a number.`);
    }

    // Rules
    const usedPoints = new Set(), usedBlocks = new Set(), usedFrames = new Set(); let windows = 0, texts = 0;
    if (p.rules.length > LIMIT.rule) err('rules', `There are ${p.rules.length} rules. The C library takes ${LIMIT.rule}.`);
    repeated(p.rules.map(r => r.id)).forEach(id => err('rules', `Two rules have the ID ${id}.`));
    p.rules.forEach(r => {
      const n = r.name || `Rule ${r.id}`, refs = [], off = isOff(r) ? [] : disabledIn(p, r, list);
      if (off.length) err('rules', `${n}: is enabled, but uses something that is disabled: ${off.join(', ')}.`);
      const resolve = (x, what) => {
        const q = findPoint(list, x);
        if (!q) { err('rules', `${n}: ${what} is no longer in the ${{ can: 'CAN', board: 'Onboard I/O' }[x.src] || 'Modbus'} tab.`); return null; }
        const ref = JSON.stringify(pointRef(q));
        usedPoints.add(ref);
        if (x.src === 'modbus') {
          const d = m.devices.find(y => String(y.id) === String(x.dev)), b = m.templates[d.tpl_id].find(y => x.key in y.map);
          usedBlocks.add(`${d.id}|${b.type}|${b.addr}`);
          if (b.count > LIMIT.regs) err('rules', `${n}: ${q.name} is in a block of ${b.count}. The C library reads up to ${LIMIT.regs} at once, so split the block.`);
        }
        return { q, ref };
      };
      if (!r.when.length || !r.then.length) err('rules', `${n}: needs a condition and an action.`);
      if (r.when.length > LIMIT.when) err('rules', `${n}: has ${r.when.length} conditions. The C library takes ${LIMIT.when}.`);
      if (r.then.length > LIMIT.then) err('rules', `${n}: has ${r.then.length} actions. The C library takes ${LIMIT.then}.`);
      r.when.forEach((w, i) => {
        const f = resolve(w, `condition ${i + 1}`);
        const agg = aggOf(w), kind = f && f.q.kind, at = `${n}: condition ${i + 1}`;
        if (f) refs.push(f.ref);
        if (!AGG[agg]) { err('rules', `${at}: "${agg}" is not a known aggregation function.`); return; }
        if (f && !AGG[agg].kinds.includes(kind)) { err('rules', `${at}: "${AGG[agg].label}" does not work with ${f.q.name}, which is ${{ onoff: 'ON/OFF', number: 'a number', text: 'text' }[kind]}.`); return; }
        const text = kind === 'text' && agg === 'last';
        if (text ? !(w.op in TEXT_OPS) : !(w.op in OPS)) err('rules', `${at}: "${OPS[w.op] || TEXT_OPS[w.op] || w.op}" does not work with ${text ? 'text' : 'a number or ON/OFF'}.`);
        else if (text ? !noValue(w.op) && typeof w.value !== 'string' : !isNum(w.value)) err('rules', `${at} is not complete.`);
        else if (text && !noValue(w.op) && !isText(w.value)) err('rules', `${at}: use 1 to ${LIMIT.text} plain letters or digits, without quotation marks or \\.`);
        else if (agg === 'last' && kind === 'onoff' && (w.value !== 0 && w.value !== 1)) err('rules', `${at} must be ON or OFF.`);
        if (AGG[agg].wanted && !isText(w.text)) err('rules', `${at}: enter the text to count, 1 to ${LIMIT.text} plain letters or digits, without quotation marks or \\.`);
        if ((text && !noValue(w.op)) || AGG[agg].wanted) texts++;
        if (agg === 'last') {
          if ('for_s' in w && (!isNum(w.for_s) || w.for_s < 0 || w.for_s > LIMIT.seconds)) err('rules', `${at}: the time must be 0 to ${LIMIT.seconds} seconds.`);
          return;
        }
        if (AGG[agg].seconds) {
          if (!['>', '>='].includes(w.op)) err('rules', `${at}: seconds can only be compared with > or ≥.`);
          else if (w.value < 0 || w.value > LIMIT.seconds) err('rules', `${at}: the value must be 0 to ${LIMIT.seconds} seconds.`);
          return;
        }
        windows++;
        if (!isNum(w.over_s) || w.over_s < 1 || w.over_s > LIMIT.seconds) { err('rules', `${at}: the time must be 1 to ${LIMIT.seconds} seconds.`); return; }
        const least = 'min_points' in w ? w.min_points : 1, most = Math.floor(w.over_s * (SLOTS - 1) / SLOTS / POLL_S);
        if (!isInt(least) || least < 1 || least > 4e9) err('rules', `${at}: the minimum points must be a whole number, 1 or more.`);
        else if (f && f.q.fn !== 'can' && least > Math.max(1, most)) err('rules', `${at}: ${least} points never arrive in ${w.over_s} seconds. There are 2 readings a second, so ask for ${Math.max(1, most)} at most.`);
      });
      const outs = [];
      r.then.forEach((t, i) => {
        if (t.do === 'send') return;
        if (t.do === 'can') {
          for (const [k, what] of [['frame', 'the CAN frame'], ['end_frame', 'the CAN frame for when it ends']]) {
            if (k === 'end_frame' && !(k in t)) continue;
            if (list.some(q => q.fn === 'canframe' && q.id === String(t[k]))) usedFrames.add(t[k]); else err('rules', `${n}: ${what} of action ${i + 1} is no longer in the CAN tab.`);
          }
          if ('every_s' in t && t.every_s !== 0 && (!isNum(t.every_s) || t.every_s < 0.1 || t.every_s > 86400)) err('rules', `${n}: action ${i + 1} can repeat every 0.1 to 86400 seconds.`);
          return;
        }
        if (t.do !== 'set') { err('rules', `${n}: action ${i + 1} is not known.`); return; }
        const f = resolve(t, `action ${i + 1}`);
        if (!isNum(t.value) || ('back' in t && !isNum(t.back))) err('rules', `${n}: action ${i + 1} is not complete.`);
        if (!f) return;
        if (!f.q.write) { err('rules', `${n}: ${f.q.name} is read only, so a rule cannot write to it.`); return; }
        if (f.q.wide) { err('rules', `${n}: ${f.q.name} is a 32-bit value. Writing those is not supported.`); return; }
        if (refs.includes(f.ref)) warn('rules', `${n}: reads ${f.q.name} and also writes it, so it can switch on and off by itself.`);
        if (outs.includes(f.ref)) warn('rules', `${n}: writes ${f.q.name} twice.`);
        outs.push(f.ref);
        for (const v of [t.value, t.back]) {
          if (v === undefined || !isNum(v)) continue;
          if (f.q.onoff) { if (v !== 0 && v !== 1) err('rules', `${n}: ${f.q.name} can only be set ON or OFF.`); continue; }
          const d = m.devices.find(y => String(y.id) === String(t.dev)), a = m.templates[d.tpl_id].find(y => t.key in y.map).map[t.key];
          const raw = Math.round((v - a[4]) / a[3]), lim = RANGE[a[2]];
          if (lim && (raw < lim[0] || raw > lim[1])) err('rules', `${n}: ${v} is too large or too small for ${f.q.name} (${a[2]}, multiplier ${a[3]}).`);
        }
      });
    });
    if (windows > LIMIT.window) err('rules', `The rules use ${windows} lines with an aggregation function. The C library takes ${LIMIT.window}.`);
    if (texts > LIMIT.texts) err('rules', `The rules use ${texts} lines that compare text. The C library takes ${LIMIT.texts}.`);
    if (usedFrames.size > LIMIT.frame) err('rules', `The rules use ${usedFrames.size} Write Frames. The C library takes ${LIMIT.frame}.`);
    if (usedPoints.size > LIMIT.point) err('rules', `The rules use ${usedPoints.size} different inputs and outputs. The C library takes ${LIMIT.point}.`);
    if (usedBlocks.size > LIMIT.block) err('rules', `The rules use ${usedBlocks.size} Modbus blocks. The C library takes ${LIMIT.block}.`);
    return out;
  }

  // ---------- Examples: real devices only ----------
  // A cold room on Modbus, for a controller with Ethernet or RS485.
  function coldRoom() {
    const doors = () => [1, 2, 3, 4].map(key => ({ src: 'modbus', dev: 1, key, op: '==', value: 0 })); // 0 = contact open = door open
    const hooter = () => [{ do: 'set', src: 'modbus', dev: 1, key: 5, value: 1, back: 0 }];
    const send = () => [{ do: 'send' }];
    return importText(JSON.stringify({
      schema: 1, name: 'Cold room 1',
      modbus: {
        keys: { 1: 'door_closed_1', 2: 'door_closed_2', 3: 'door_closed_3', 4: 'door_closed_4', 5: 'hooter', 6: 'temperature', 7: 'humidity',
          8: 'mains_voltage', 9: 'mains_current', 10: 'mains_power', 11: 'energy_import' },
        templates: {
          301: [ // Waveshare Modbus POE ETH Relay (B): inputs 1x0000-0007, relays 0x0000-0007
            { addr: 0, count: 8, type: 'inputbit', map: { 1: [0, 1, 'uint8', 1, 0], 2: [1, 1, 'uint8', 1, 0], 3: [2, 1, 'uint8', 1, 0], 4: [3, 1, 'uint8', 1, 0] } },
            { addr: 0, count: 8, type: 'bit', map: { 5: [0, 1, 'uint8', 1, 0] } }],
          302: [ // XY-MD02: input registers 0x0001 and 0x0002, signed, divided by 10
            { addr: 1, count: 2, type: 'inputregister', map: { 6: [0, 1, 'int16', 0.1, 0], 7: [1, 1, 'int16', 0.1, 0] } }],
          303: [ // Eastron SDM120-Modbus: floats at even addresses, high word first
            { addr: 0, count: 2, type: 'inputregister', map: { 8: [0, 2, 'float', 1, 0] } },
            { addr: 6, count: 2, type: 'inputregister', map: { 9: [0, 2, 'float', 1, 0] } },
            { addr: 12, count: 2, type: 'inputregister', map: { 10: [0, 2, 'float', 1, 0] } },
            { addr: 72, count: 2, type: 'inputregister', map: { 11: [0, 2, 'float', 1, 0] } }]
        },
        devices: [
          { id: 1, slave: 1, host: '192.168.1.201', port: 502, model: 'Waveshare Relay (B)', group: 'coldroom', tpl_id: 301 },
          { id: 2, slave: 1, host: '192.168.1.202', port: 502, model: 'XY-MD02', group: 'coldroom', tpl_id: 302 },
          { id: 3, slave: 2, host: '192.168.1.202', port: 502, model: 'Eastron SDM120', group: 'coldroom', tpl_id: 303 }
        ]
      },
      can: { // Pylontech low voltage battery, CAN protocol V1.3: little endian
        baud: 500, query: [], broadcast: ['Bt3554;Battery_SOC', 'Bt3566;Battery_Measurements', 'Bt35E8;Battery_Maker'],
        signals: [
          { id: 1, name: 'battery_soc', from: 'Battery_SOC', byte: 0, type: 'uint16', order: 'little', mul: 1, add: 0 },
          { id: 2, name: 'battery_soh', from: 'Battery_SOC', byte: 2, type: 'uint16', order: 'little', mul: 1, add: 0 },
          { id: 3, name: 'battery_voltage', from: 'Battery_Measurements', byte: 0, type: 'int16', order: 'little', mul: 0.01, add: 0 },
          { id: 4, name: 'battery_current', from: 'Battery_Measurements', byte: 2, type: 'int16', order: 'little', mul: 0.1, add: 0 },
          { id: 5, name: 'battery_temp', from: 'Battery_Measurements', byte: 4, type: 'int16', order: 'little', mul: 0.1, add: 0 },
          { id: 6, name: 'battery_maker', from: 'Battery_Maker', byte: 0, type: 'string', len: 8 }] // text: "PYLON" and three spaces
      },
      rules: [
        { id: 1, name: 'All doors open', on: false, match: 'all', when: doors(), then: hooter() },
        { id: 2, name: 'Any door open', on: false, match: 'any', when: doors(), then: hooter() },
        { id: 3, name: 'Door open too long', match: 'any', for_s: 60, when: doors(), then: hooter() },
        { id: 4, name: 'Battery too hot', match: 'all', when: [{ src: 'can', signal: 5, op: '>', value: 50 }], then: send() },
        { id: 5, name: 'Cold room too warm', match: 'all', for_s: 900, when: [{ src: 'modbus', dev: 2, key: 6, op: '>', value: 8 }], then: send() },
        { id: 6, name: 'Battery low', match: 'all', for_s: 10, when: [{ src: 'can', signal: 1, op: '<', value: 20 }], then: send() },
        // the three ways to look at a text
        { id: 7, name: 'Wrong battery make', match: 'all', when: [{ src: 'can', signal: 6, op: '!=', value: 'PYLON', for_s: 10 }], then: send() },
        { id: 8, name: 'Battery make changed', match: 'all', when: [{ src: 'can', signal: 6, agg: 'changes', over_s: 3600, op: '>=', value: 1 }], then: send() },
        { id: 9, name: 'Right battery fitted again', match: 'all', when: [{ src: 'can', signal: 6, agg: 'matches', text: 'PYLON', over_s: 3600, op: '>=', value: 1 }], then: send() }
      ]
    }), empty()).project;
  }

  const EXAMPLES = [
    { id: 'cold-room', label: 'Cold room: doors, temperature, mains and battery (Modbus and CAN)', make: coldRoom }
  ];

  const api = { P, BOARD, ONBOARD, readBoard, BAUDS, KEYS, LIMIT, BLOCKS, READ, WRITE, TYPES, CAN_TYPES, AGG, aggOf, BYTES, OPS, TEXT_OPS, noValue, words, signalSize, nextId, cleanName, deviceName, encodeLabel, encodeCan, decodeCan, defaultLabel, canStrings, canIdentity,
    decodeSignal, empty, toFile, hideSecrets, toDeviceConfig, renamePins, timePerLine, format, importText, points, findPoint, pointRef, isOff, disabledIn, switchOff, describeRule, check, EXAMPLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IOB = api;
})(this);
