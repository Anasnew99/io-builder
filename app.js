/* IO Builder screens. The project being edited is `app.doc`; the CAN and rule forms edit a copy until Save. */
(function () {
  'use strict';
  const B = window.IOB, P = B.P, STORE = 'io_builder_v1';
  const $ = id => document.getElementById(id);
  const copy = x => JSON.parse(JSON.stringify(x));
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = s => (String(s).trim() === '' ? NaN : Number(s));

  const app = { doc: null, tab: 'modbus', sub: 'devices', open: window.innerWidth >= 1400, part: 'all', can: null, rule: null, errors: [], shown: {}, lost: [] };

  // ---------- Examples kept on this computer only ----------
  // examples.local.js is optional and not in the repository. It is a script, because a page opened from a file cannot read a .json file.
  const local = window.IOB_LOCAL || {};
  if (local.unit) B.BOARD.name = local.unit;
  for (const x of (local.examples || []).slice().reverse()) {
    try { const make = () => B.importText(JSON.stringify(x.file), B.empty()).project; make(); B.EXAMPLES.unshift({ id: x.id, label: x.label, make }); }
    catch (e) { console.warn(`examples.local.js: "${x.label}" was left out. ${e.message}`); }
  }

  // ---------- Saving in the browser ----------
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.doc && s.doc.modbus && Array.isArray(s.doc.can) && Array.isArray(s.doc.rules)) {
        app.doc = s.doc; app.doc.bus = app.doc.bus || {}; B.timePerLine(B.renamePins(app.doc.rules)); app.doc.board = B.readBoard(app.doc.board, app.doc.rules); if (typeof s.open === 'boolean') app.open = s.open; loadParams(s.lost); return;
      }
    } catch (e) { /* nothing usable is stored */ }
    app.doc = B.EXAMPLES[0].make();
  }
  /* Passwords are kept only until the browser tab is closed. `lost` names the ones that were filled in before, so the user can be told. */
  const SECRETS = P.PARAMS.filter(d => d.secret), idOf = d => `${d.section}.${d.name}`;
  function loadParams(before) {
    const kept = P.empty(), old = app.doc.params || {};
    for (const k of P.SECTIONS) Object.assign(kept[k], old[k]);
    let secrets = {}; try { secrets = JSON.parse(sessionStorage.getItem(STORE)) || {}; } catch (e) { /* none are stored */ }
    for (const d of SECRETS) if (secrets[idOf(d)]) kept[d.section][d.name] = secrets[idOf(d)];
    app.doc.params = kept;
    app.lost = SECRETS.map(idOf).filter(id => Array.isArray(before) && before.includes(id));
  }
  const lost = () => SECRETS.filter(d => app.lost.includes(idOf(d)) && app.doc.params[d.section][d.name] === undefined);

  let storeWarned = false;
  function store() {
    const doc = copy(app.doc), secrets = {};
    for (const d of SECRETS) { const v = doc.params[d.section][d.name]; if (v !== undefined) secrets[idOf(d)] = v; delete doc.params[d.section][d.name]; }
    try { sessionStorage.setItem(STORE, JSON.stringify(secrets)); } catch (e) { /* they are asked for again */ }
    try { localStorage.setItem(STORE, JSON.stringify({ doc, open: app.open, lost: [...Object.keys(secrets), ...lost().map(idOf)] })); }
    catch (e) { if (!storeWarned) { storeWarned = true; toast('This browser cannot save your work. Export the JSON before you close the page.'); } }
  }

  // ---------- Small pieces of HTML ----------
  const attrs = o => Object.entries(o || {}).map(([k, v]) => (v === true ? ` ${k}` : v === false || v === undefined ? '' : ` ${k}="${esc(v)}"`)).join('');
  /* A field tied to a value. `path` is where it lives, for example "doc.modbus.devices.0.port". */
  const input = (path, value, type, more) => `<input type="text" data-b="${esc(path)}" data-t="${type}" value="${esc(value)}"${type === 'int' ? ' inputmode="numeric"' : type === 'num' ? ' inputmode="decimal"' : ''} autocomplete="off" spellcheck="false"${attrs(more)}>`;
  const select = (path, value, options, more) => {
    const known = options.some(o => String(o[0]) === String(value));
    const missing = known ? '' : `<option value="${esc(value)}" selected>${value === '' || value === undefined ? 'Choose' : esc(value) + ' (missing)'}</option>`;
    return `<select data-b="${esc(path)}"${attrs(more)}>${missing}${options.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(value) ? ' selected' : ''}${o[2] ? ' disabled' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
  };
  const button = (text, act, args, cls) => `<button type="button" class="btn ${cls || 'small'}" data-act="${act}" data-args="${esc(JSON.stringify(args || []))}">${esc(text)}</button>`;
  const cross = (act, args, label) => `<button type="button" class="btn small quiet danger" data-act="${act}" data-args="${esc(JSON.stringify(args))}" aria-label="${esc(label)}" title="${esc(label)}">✕</button>`;
  const field = (label, control, cls) => `<label class="${cls || ''}"><span>${esc(label)}</span>${control}</label>`;
  const errorBox = () => (app.errors.length ? `<div class="errors" role="alert">Please fix this before saving:<ul>${app.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');

  // ---------- Modbus tab ----------
  const TYPE_OPTIONS = B.TYPES.map(t => [t, t]), CAN_TYPE_OPTIONS = B.CAN_TYPES.map(t => [t, t]);
  const size = a => (a[2] === 'string' ? a[1] : B.words(a[2])); // registers one Modbus value takes
  const BLOCK_OPTIONS = Object.entries(B.BLOCKS).map(([id, b]) => [id, b.read]);

  function modbusView() {
    const m = app.doc.modbus, count = o => Object.keys(o).length;
    const subs = [['devices', 'Devices', m.devices.length], ['templates', 'Templates', count(m.templates)], ['names', 'Names', count(m.keys)]];
    return `<div class="sub">${subs.map(([id, label, n]) => `<button data-act="sub" data-args='["${id}"]'${app.sub === id ? ' aria-current="true"' : ''}>${label} (${n})</button>`).join('')}</div>`
      + { devices: devicesView, templates: templatesView, names: namesView }[app.sub](m);
  }

  /* The tick box that enables or disables a device or CAN message, and the look of its row. */
  const dim = x => (B.isOff(x) ? ' class="disabled"' : '');
  const enabledBox = (x, act, arg, name) => `<input type="checkbox" data-act-change="${act}" data-args="${esc(JSON.stringify([arg]))}"${B.isOff(x) ? '' : ' checked'} aria-label="Enable ${esc(name)}">`;

  function devicesView(m) {
    const tpl = Object.keys(m.templates).map(id => [id, 'Template ' + id]);
    const rows = m.devices.map((d, i) => { const at = `doc.modbus.devices.${i}.`; return `<tr${dim(d)}>
      <td>${enabledBox(d, 'deviceOn', i, B.deviceName(d))}</td>
      <td class="w70">${input(at + 'id', d.id, 'int', { 'data-lazy': true, 'aria-label': 'ID' })}</td>
      <td class="w70">${input(at + 'slave', d.slave, 'int', { 'aria-label': 'Slave ID' })}</td>
      <td class="w140">${input(at + 'host', d.host, 'text', { 'aria-label': 'Host' })}</td>
      <td class="w70">${input(at + 'port', d.port, 'int', { 'aria-label': 'Port' })}</td>
      <td>${input(at + 'model', d.model, 'text', { 'aria-label': 'Model or label' })}</td>
      <td class="w90">${input(at + 'group', d.group, 'text', { 'aria-label': 'Group' })}</td>
      <td class="w140">${select(at + 'tpl_id', d.tpl_id, tpl, { 'data-t': 'int', 'aria-label': 'Template' })}</td>
      <td><input type="checkbox" data-act-change="deviceTelemetry" data-args="[${i}]"${d.telemetry ? ' checked' : ''} aria-label="Send ${esc(B.deviceName(d))} to telemetry"></td>
      <td class="w90">${d.telemetry ? input(at + 'telemetry.every_s', d.telemetry.every_s, 'int', { 'aria-label': 'Telemetry interval in seconds' }) : ''}</td>
      <td class="acts">${button('Clone', 'cloneDevice', [i])} ${cross('deleteDevice', [i], 'Delete device')}</td></tr>`; }).join('');
    return `<div class="head"><p class="hint grow">Each device is one unit on the Modbus line. The slave ID is the unit's own number. The template says which values it has. Tick Telemetry to send those values to the cloud, once every interval.</p>
      <div class="right">${button('Add device', 'addDevice', [], 'primary')}</div></div>
      <div class="panel scroll">${rows ? `<table style="min-width:1030px"><thead><tr><th>Enabled</th><th>ID</th><th>Slave ID</th><th>Host</th><th>Port</th><th>Model / label</th><th>Group</th><th>Template</th><th>Telemetry</th><th>Interval (s)</th><th class="acts"></th></tr></thead><tbody>${rows}</tbody></table>`
        : '<div class="empty">No devices yet. Add a template first, then a device that uses it.</div>'}</div>`;
  }

  function templatesView(m) {
    const names = Object.entries(m.keys).sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
    const cards = Object.entries(m.templates).map(([tpl, blocks]) => {
      const users = m.devices.filter(d => String(d.tpl_id) === tpl).map(B.deviceName);
      return `<section class="panel"><div class="head"><h2>Template ${esc(tpl)}</h2><span class="hint grow">${users.length ? 'Used by ' + esc(users.join(', ')) : 'Not used by a device'}</span>
        <div class="right">${button('Add block', 'addBlock', [tpl])}${button('Clone', 'cloneTemplate', [tpl])}${button('Delete', 'deleteTemplate', [tpl], 'small danger')}</div></div>
        ${blocks.map((b, i) => blockView(tpl, b, i, names)).join('') || '<p class="hint">No blocks yet.</p>'}</section>`;
    }).join('');
    return `<div class="head"><p class="hint grow">A template lists the values of one device model. Each block is one read: where it starts, how many, and what kind.</p>
      <div class="right">${button('Add template', 'addTemplate', [], 'primary')}</div></div>${cards || '<div class="panel empty">No templates yet.</div>'}`;
  }

  function blockView(tpl, b, i, names) {
    const at = `doc.modbus.templates.${tpl}.${i}.`, kind = B.BLOCKS[b.type], onoff = kind && kind.onoff;
    const rows = Object.entries(b.map).sort((x, y) => x[1][0] - y[1][0]).map(([k, a]) => {
      const p = `${at}map.${k}.`, label = app.doc.modbus.keys[k] || `key ${k}`;
      const free = names.filter(([id]) => id === k || !(id in b.map));
      return `<tr><td>${select(`rekey.${tpl}.${i}.${k}`, k, free, { class: 'name', 'data-act-change': 'rekey', 'data-args': JSON.stringify([tpl, i, k]), 'aria-label': 'Name' })}</td>
        <td class="w90">${input(p + 0, a[0], 'int', { 'aria-label': label + ' offset' })}</td>
        ${onoff ? '' : `<td class="w70">${input(p + 1, a[1], 'int', { 'aria-label': label + ' length' })}</td>
        <td class="w110">${select(p + 2, a[2], TYPE_OPTIONS, { 'aria-label': label + ' data type' })}</td>
        ${a[2] === 'string' ? '<td colspan="2"><span class="hint">2 letters per register</span></td>' : `<td class="w90">${input(p + 3, a[3], 'num', { 'aria-label': label + ' multiplier' })}</td>
        <td class="w90">${input(p + 4, a[4], 'num', { 'aria-label': label + ' add' })}</td>`}`}
        <td class="acts">${button('Clone', 'cloneMapping', [tpl, i, k])} ${cross('deleteMapping', [tpl, i, k], 'Remove ' + label)}</td></tr>`;
    }).join('');
    return `<div class="block"><div class="fields">
        ${field('Block type', select(at + 'type', b.type, BLOCK_OPTIONS), 'w200')}
        ${field('Start address', input(at + 'addr', b.addr, 'int'), 'w110')}
        ${field('Count', input(at + 'count', b.count, 'int'), 'w70')}
        <span class="hint" style="padding-bottom:6px">${kind ? kind.hint : ''}</span>
        <div style="margin-left:auto">${button('Add names', 'addMapping', [tpl, i])} ${button('Clone block', 'cloneBlock', [tpl, i])} ${button('Delete block', 'deleteBlock', [tpl, i], 'small danger')}</div></div>
      ${rows ? `<div class="scroll"><table style="margin-top:10px;${onoff ? 'max-width:520px' : 'min-width:640px'}"><thead><tr><th>Name</th><th>Offset</th>${onoff ? '' : '<th>Length</th><th>Data type</th><th>Multiplier</th><th>Add</th>'}<th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : '<p class="hint" style="margin-top:10px">No names in this block yet.</p>'}</div>`;
  }

  function namesView(m) {
    const rows = Object.entries(m.keys).map(([id, n]) => {
      const used = Object.entries(m.templates).filter(([, bs]) => bs.some(b => id in b.map)).map(([t]) => t);
      return `<tr><td class="w70 mono">${esc(id)}</td><td class="w260">${input('doc.modbus.keys.' + id, n, 'name', { class: 'name', 'data-lazy': true, 'aria-label': 'Name ' + id })}</td>
        <td class="hint">${used.length ? 'Template ' + esc(used.join(', ')) : 'Not used'}</td><td class="acts">${cross('deleteName', [id], 'Delete ' + n)}</td></tr>`;
    }).join('');
    return `<div class="head"><p class="hint grow">One shared list of names. The file stores the number, and rules and telemetry show the name. Renaming here renames it everywhere.</p>
      <div class="right">${button('Add names', 'addNames', [], 'primary')}</div></div>
      <div class="panel scroll">${rows ? `<table><thead><tr><th>ID</th><th>Name</th><th>Used in</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">No names yet.</div>'}</div>`;
  }

  // ---------- CAN tab ----------
  function canView() {
    if (app.can) return canForm(app.can);
    const table = (list, receive) => `<div class="panel scroll"><table style="min-width:790px"><thead><tr><th>Enabled</th><th>Name</th><th>CAN ID</th><th>DLC</th><th>${receive ? 'State Separation' : 'Data Payload'}</th>${receive ? '<th>Values</th><th>Telemetry</th>' : ''}<th>CAN string</th><th></th></tr></thead><tbody>
      ${list.map(m => { const s = B.encodeCan(m); return `<tr${dim(m)}><td class="w70">${enabledBox(m, 'canOn', m.uid, m.label)}</td><td><b>${esc(m.label)}</b></td><td class="mono">${m.id}${m.ext ? ' <span class="hint">Extended</span>' : ''}</td><td>${m.dlc}</td>
        <td class="mono">${receive ? Object.entries(m.match).map(([i, v]) => `B${i} = ${v}`).join(', ') || '<span class="hint">any data</span>' : m.rtr ? '<span class="hint">RTR Frame</span>' : m.data.slice(0, m.dlc).join(' ')}</td>
        ${receive ? `<td class="name">${m.signals.map(x => esc(x.name)).join(', ') || '<span class="hint">none</span>'}</td><td style="white-space:nowrap">${m.telemetry ? `every ${esc(m.telemetry.every_s)} s` : '<span class="hint">off</span>'}</td>` : ''}
        <td><button class="btn small quiet mono" data-act="copyText" data-args="${esc(JSON.stringify([s]))}" title="Copy">${esc(s)}</button></td>
        <td class="acts">${button('Edit', 'editCan', [m.uid])} ${button('Duplicate', 'duplicateCan', [m.uid])} ${cross('deleteCan', [m.uid], 'Delete ' + m.label)}</td></tr>`; }).join('')}</tbody></table></div>`;
    const receive = app.doc.can.filter(m => m.kind === 'receive'), send = app.doc.can.filter(m => m.kind === 'send'), write = app.doc.can.filter(m => m.kind === 'write');
    const bus = app.doc.bus;
    return `<div class="panel fields">${field('CAN Enable', paramControl(param('can', 'enabled'), app.doc.params.can.enabled), 'w110')}
        ${field('CAN speed (kbit/s)', select('doc.bus.baud', bus.baud, B.BAUDS.map(n => [n, n]), { 'data-t': 'int' }), 'w140')}
        ${field('CAN Query Sampling Rate (ms)', input('doc.bus.query', bus.query, 'int', { placeholder: '1000' }), 'w200')}
        <span class="hint" style="padding-bottom:6px">Every unit on the bus must use the same speed.</span></div>
      <div class="head"><h2>Query Frames (${send.length})</h2><p class="hint grow">Messages this unit sends to ask for data. Only needed when a device stays silent until asked.</p><div class="right">${button('Add Query Frame', 'addCan', ['send'], 'primary')}</div></div>
      ${send.length ? table(send, false) : '<div class="panel empty">No Query Frames yet.</div>'}
      <div class="head" style="margin-top:26px"><h2>Broadcast Filters (${receive.length})</h2><p class="hint grow">Which incoming messages this unit keeps, including the answers to queries. List the values inside a message to use them in a rule.</p><div class="right">${button('Add Broadcast Filter', 'addCan', ['receive'], 'primary')}</div></div>
      ${receive.length ? table(receive, true) : '<div class="panel empty">No Broadcast Filters yet.</div>'}
      <div class="head" style="margin-top:26px"><h2>Write Frames (${write.length})</h2><p class="hint grow">Commands for other units, for example fan on. Sent only when a rule says so, never on their own.</p><div class="right">${button('Add Write Frame', 'addCan', ['write'], 'primary')}</div></div>
      ${write.length ? table(write, false) : '<div class="panel empty">No Write Frames yet.</div>'}
      <div class="head" style="margin-top:26px"><h2>Immobilizer</h2><p class="hint grow">Take the ID and data from the maker's CAN document. On a vehicle, a wrong command can affect the motor or the brakes.</p></div>
      <div class="panel">${['immobilize', 'mobilize'].map(n => paramRow(param('can', n))).join('')}</div>`;
  }

  const KIND = { receive: 'Broadcast Filter', send: 'Query Frame', write: 'Write Frame' };
  function canForm(m) {
    const receive = m.kind === 'receive';
    const bytes = m.data.map((v, i) => { const inside = i < m.dlc, on = i in m.match; return `<div class="byte${on ? ' match' : ''}${inside ? '' : ' outside'}">B${i}
      ${input('can.data.' + i, v, 'byte', { maxlength: 2, disabled: !inside, 'aria-label': 'Byte ' + i })}
      ${receive ? `<label><input type="checkbox" data-act-change="matchByte" data-args="[${i}]"${on ? ' checked' : ''}${inside ? '' : ' disabled'}>filter</label>` : ''}</div>`; }).join('');
    const signals = m.signals.map((s, i) => { const at = `can.signals.${i}.`; return `<tr>
      <td>${input(at + 'name', s.name, 'draft', { class: 'name', placeholder: 'pack_temp', 'aria-label': 'Name' })}</td>
      <td class="w90">${select(at + 'byte', s.byte, Array.from({ length: Math.max(m.dlc, 1) }, (_, n) => [n, 'B' + n]), { 'data-t': 'int', 'aria-label': 'First byte' })}</td>
      <td class="w110">${select(at + 'type', s.type, CAN_TYPE_OPTIONS, { 'aria-label': 'Data type' })}</td>
      <td class="w140">${s.type === 'string' ? select(at + 'len', s.len, [1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, n === 1 ? '1 letter' : n + ' letters']), { 'data-t': 'int', 'aria-label': 'Length' })
        : s.type === 'bool' ? select(at + 'bit', s.bit, [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n, 'Bit ' + n + (n === 0 ? ' (lowest)' : n === 7 ? ' (highest)' : '')]), { 'data-t': 'int', 'aria-label': 'Bit' }) : B.BYTES[s.type] > 1 ? select(at + 'order', s.order, [['big', 'High byte first'], ['little', 'Low byte first']], { 'aria-label': 'Byte order' }) : '<span class="hint">one byte</span>'}</td>
      ${s.type === 'string' || s.type === 'bool' ? `<td colspan="2"><span class="hint">${s.type === 'bool' ? '1 = ON, 0 = OFF' : 'text'}</span></td>` : `<td class="w90">${input(at + 'mul', s.mul, 'draft', { inputmode: 'decimal', 'aria-label': 'Multiplier' })}</td>
      <td class="w90">${input(at + 'add', s.add, 'draft', { inputmode: 'decimal', 'aria-label': 'Add' })}</td>`}
      <td class="acts">${cross('deleteSignal', [i], 'Remove value')}</td></tr>`; }).join('');
    return `<div class="head"><h2>${m.uid ? 'Edit' : 'Add'} ${KIND[m.kind]}</h2><div class="right">${button('Cancel', 'cancelCan', [], '')}${button('Save', 'saveCan', [], 'primary')}</div></div>${errorBox()}
      ${m.kind === 'write' ? '<p class="note" style="margin:0 0 14px">Take the ID and bytes from the maker\'s CAN document. On a vehicle, a wrong frame can affect the motor or the brakes.</p>' : ''}
      <div class="panel"><div class="fields">
        ${field(receive ? 'Data State Persistence Tag' : m.kind === 'write' ? 'Name' : 'Query Description Label', input('can.label', m.label, 'draft', { placeholder: receive ? 'BMS_Temps' : m.kind === 'write' ? 'Fan_on' : 'Ask_engine_speed' }), 'w260')}
        ${field('CAN Identifier (Hex)', input('can.id', m.id, 'hex', { maxlength: m.ext ? 8 : 3, placeholder: m.ext ? '18FF50E5' : '2A1', class: 'mono' }), 'w140')}
        <div class="field"><span>CAN ID type</span><div class="seg"><button data-act="canExt" data-args="[false]" aria-pressed="${!m.ext}">Standard (11-bit)</button><button data-act="canExt" data-args="[true]" aria-pressed="${m.ext}">Extended (29-bit)</button></div></div>
        ${field('DLC (Data Length)', select('can.dlc', m.dlc, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => [n, n]), { 'data-t': 'int' }), 'w140')}
        ${receive ? '' : `<label class="check"><input type="checkbox" data-act-change="canRtr"${m.rtr ? ' checked' : ''}><span>RTR Frame (no data)</span></label>`}</div></div>
      ${m.rtr ? '' : `<div class="panel"><h3>${receive ? 'State Separation Filters' : 'Data Payload Bytes (Hex)'}</h3>
        <p class="hint">${receive ? 'Only needed when one CAN ID carries several kinds of message. Type the bytes that must match and tick "filter" under each. The other bytes are not used.' : 'Two hex digits per byte.'}</p>
        <div class="bytes">${bytes}</div><p class="note" id="loose" hidden></p></div>`}
      <div class="panel canstring"><span class="hint">CAN string</span><code id="canString"></code></div>
      ${receive ? `<div class="panel"><div class="head"><h3>Values in this message</h3><p class="hint grow">Real value = number in the bytes × multiplier + add. Take these from the unit's CAN document.</p><div class="right">${button('Add value', 'addSignal')}</div></div>
        ${signals ? `<div class="scroll"><table style="min-width:800px"><thead><tr><th>Name</th><th>First byte</th><th>Data type</th><th>Byte order, bit or length</th><th>Multiplier</th><th>Add</th><th></th></tr></thead><tbody>${signals}</tbody></table></div>`
          : '<p class="hint">No values yet. A rule can only use values listed here.</p>'}</div>
      <div class="panel"><h3>Telemetry</h3><p class="hint">Sends the values of this message to the cloud, once every interval. A rule can still send telemetry in between.</p>
        <div class="fields" style="margin-top:8px"><label class="check"><input type="checkbox" data-act-change="canTelemetry"${m.telemetry ? ' checked' : ''}><span>Send to telemetry</span></label>
        ${m.telemetry ? field('Interval (seconds)', input('can.telemetry.every_s', m.telemetry.every_s, 'draft', { inputmode: 'numeric' }), 'w140') : ''}</div></div>` : ''}`;
  }

  /* The message as it will be saved. */
  function draftCan(d) {
    const m = { uid: d.uid, kind: d.kind, id: d.id.padStart(d.ext ? 8 : 3, '0'), ext: d.ext, rtr: d.rtr, dlc: d.dlc, label: d.label.trim() || B.defaultLabel(d.kind, d.id.padStart(d.ext ? 8 : 3, '0')), data: d.data.map((v, i) => (i < d.dlc ? (v || '').padStart(2, '0') : '00')), match: {},
      ...(B.isOff(d) ? { on: false } : {}), ...(d.kind === 'write' ? { frame: d.frame } : {}), ...(d.telemetry ? { telemetry: { every_s: num(d.telemetry.every_s) } } : {}),
      signals: d.signals.map(s => ({ ...(s.type === 'string' ? { len: s.len } : s.type === 'bool' ? { bit: s.bit } : {}), id: s.id, name: B.cleanName(s.name), byte: s.byte, type: s.type, order: s.order, mul: s.type === 'string' || s.type === 'bool' ? 1 : num(s.mul), add: s.type === 'string' || s.type === 'bool' ? 0 : num(s.add) })) };
    for (const i in d.match) m.match[i] = m.data[i];
    return m;
  }

  /* What follows from the open CAN form, updated on every key. */
  function showCanString() {
    if (!app.can || app.tab !== 'can') return;
    const m = draftCan(app.can), loose = $('loose');
    $('canString').textContent = app.can.id ? B.encodeCan(m) : 'Enter the CAN Identifier first.';
    if (loose) {
      const list = m.kind === 'receive' ? m.data.map((v, i) => [i, v]).filter(([i, v]) => v !== '00' && !(i in m.match)).map(([i]) => 'B' + i) : [];
      loose.hidden = !list.length;
      loose.textContent = `${list.join(', ')} ${list.length > 1 ? 'are' : 'is'} not used yet. To filter on ${list.length > 1 ? 'them' : 'it'}, tick "filter" underneath.`;
    }
  }

  // ---------- Onboard I/O tab ----------
  function boardView() {
    const part = (k, hint) => {
      const o = B.ONBOARD[k], rows = app.doc.board[k].map((x, i) => {
        const at = `doc.board.${k}.${i}.`, used = pinUses(x.pin);
        return `<tr><td class="w140">${input(at + 'pin', x.pin, 'name', { class: 'mono', 'data-lazy': true, maxlength: 11, 'aria-label': 'Pin' })}</td>
          <td>${input(at + 'name', x.name, 'name', { class: o.out ? 'out' : 'name', 'data-lazy': true, 'aria-label': 'Name' })}</td>
          ${o.scale ? `<td class="w110">${input(at + 'mul', x.mul, 'num', { 'aria-label': 'Multiplier' })}</td><td class="w110">${input(at + 'add', x.add, 'num', { 'aria-label': 'Add' })}</td>` : ''}
          <td class="hint">${used ? esc(used) : 'Not used'}</td><td class="acts">${cross('deleteOnboard', [k, i], 'Delete ' + x.name)}</td></tr>`;
      }).join('');
      return `<div class="panel"><div class="head"><h3>${o.label}</h3><p class="hint grow">${hint}</p><div class="right">${button('Add ' + o.label, 'addOnboard', [k])}</div></div>
        ${rows ? `<div class="scroll"><table style="min-width:560px"><thead><tr><th>Pin</th><th>Name</th>${o.scale ? '<th>Multiplier</th><th>Add</th>' : ''}<th>Used in</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="hint">None yet.</p>'}</div>`;
    };
    return `<div class="head"><h2>Inputs</h2><p class="hint grow">What is wired to the unit itself. The names here appear in the Rules tab.</p></div>
      ${part('digital_in', 'ON or OFF, for example a door switch.')}
      ${part('analog_in', 'A changing voltage, for example a fuel sensor. Real value = reading × multiplier + add.')}
      ${part('one_wire_in', `A 1-wire sensor, for example temperature. Real value = reading × multiplier + add. The ${B.BOARD.name} parameter list has no 1-wire pin, so ask the hardware team for its name.`)}
      <div class="head" style="margin-top:26px"><h2>Outputs</h2></div>
      ${part('digital_out', 'Switched ON or OFF by a rule, for example a hooter.')}`;
  }

  // ---------- Parameters: the Connections, Device and Power tabs, and some of the CAN tab ----------
  const HEADS = {
    connections: 'How the unit reaches the cloud: its SIM card and its MQTT servers.',
    device: 'How often the unit sends, how it updates itself, and how it knows about ignition and motion.',
    power: 'When the unit saves power, and for how long.'
  };
  /* The parameters that point at a pin of the Onboard I/O tab. */
  const pinParams = pin => P.PARAMS.filter(d => d.type === 'pin' && app.doc.params[d.section][d.name] === pin);
  const paramAt = d => `doc.params.${d.section}.${d.name}`;
  const param = (section, name) => P.PARAMS.find(d => d.section === section && d.name === name);
  const NOT_SET = ['', 'Not set'];

  function paramsView(section) {
    const list = P.PARAMS.filter(d => d.section === section);
    return `<div class="head"><p class="hint grow">${HEADS[section]} Leave a field empty to keep what the unit already has. Only filled-in fields are exported.</p></div>`
      + [...new Set(list.map(d => d.group))].map(g => `<section class="panel"><h2>${esc(g)}</h2>${list.filter(d => d.group === g && P.visible(d, app.doc.params[section])).map(paramRow).join('')}</section>`).join('');
  }

  function paramRow(d) {
    const values = app.doc.params[d.section], v = values[d.name];
    const notes = esc(d.hint || '')
      + (P.unused(d, values) ? ' <span class="alert">Not used by the source chosen above.</span>' : '')
      + (lost().includes(d) ? ' <span class="alert">This was filled in before. Passwords are forgotten when the browser tab is closed, so enter it again.</span>' : '');
    if (d.type === 'filters' || d.type === 'frames') return `<div class="param wide"><div class="head"><h3>${esc(d.label)}</h3><p class="hint grow">${notes}</p><div class="right">${listButton(d, v)}</div></div>${paramList(d, v)}</div>`;
    return `<div class="param"><div class="lead">${esc(d.label)}</div><div class="ctl">${paramControl(d, v)}</div><p class="hint">${notes}</p></div>`;
  }

  function paramControl(d, v) {
    const at = paramAt(d), more = { 'aria-label': d.label + (d.unit ? `, ${d.unit}` : '') };
    if (d.type === 'choice') return select(at, v === undefined ? '' : v, [NOT_SET, ...d.options], { ...more, 'data-t': 'oint' });
    if (d.type === 'pin') return select(at, v === undefined ? '' : v, [NOT_SET, ...app.doc.board[d.from].map(x => [x.pin, x.name === x.pin ? x.pin : `${x.name} (${x.pin})`])], { ...more, 'data-t': 'otext' });
    if (d.type === 'bool') return select(at, v === undefined ? '' : v, [NOT_SET, ...(d.options || [[true, 'Yes'], [false, 'No']])], { ...more, 'data-t': 'obool' });
    if (d.type === 'bits') return `<div class="bits">${d.options.map(([n, label]) => `<label class="check"><input type="checkbox" data-act-change="paramBit" data-args="${esc(JSON.stringify([d.section, d.name, n]))}"${v & n ? ' checked' : ''}><span>${esc(label)}</span></label>`).join('')}
      <span class="hint">${v === undefined ? 'Not set' : v ? '' : 'Set to no condition'}</span>${v === undefined ? '' : button('Clear', 'clearParam', [d.section, d.name], 'small quiet')}</div>`;
    const type = { text: 'otext', digits: 'otext', int: 'oint', number: 'onum' }[d.type];
    let box = input(at, v, type, { ...more, inputmode: { int: 'numeric', digits: 'numeric', number: 'decimal' }[d.type] });
    if (d.secret && !app.shown[d.name]) box = box.replace('type="text"', 'type="password"').replace('autocomplete="off"', 'autocomplete="new-password"');
    return `<div class="with-unit">${box}${d.unit ? `<span class="hint">${esc(d.unit)}</span>` : ''}${d.secret ? button(app.shown[d.name] ? 'Hide' : 'Show', 'showSecret', [d.name]) : ''}</div>`;
  }

  const listButton = (d, v) => ((v || []).length < d.max ? button(d.type === 'frames' ? 'Add command' : 'Add filter', 'addToList', [d.section, d.name]) : `<span class="hint">${d.max === 1 ? '' : `All ${d.max} are used`}</span>`);

  /* CAN Filters, or commands with a repeat time. */
  function paramList(d, v) {
    if (!v || !v.length) return '<p class="hint">None yet.</p>';
    const frames = d.type === 'frames';
    const rows = v.map((x, i) => {
      const at = `${paramAt(d)}.${i}.`, args = JSON.stringify([d.section, d.name, i]), id = `<td class="w110">${input(at + 'can_id', x.can_id, 'canid', { class: 'mono', maxlength: 8, placeholder: '2A1', 'aria-label': 'CAN ID (hex)' })}</td>`;
      const cells = frames ? `${id}
        <td>${input(at + 'data', x.data, 'hex', { class: 'mono', maxlength: 16, placeholder: '1122334455667788', 'aria-label': 'CAN data (hex)' })}</td>
        <td class="w90"><input type="checkbox" data-act-change="frameRepeat" data-args="${esc(args)}"${x.repeat ? ' checked' : ''} aria-label="Repeat"></td>
        <td class="w140">${x.repeat ? input(at + 'repeat_ms', x.repeat_ms, 'int', { 'aria-label': 'Repeat time in milliseconds' }) : ''}</td>` : `${id}
        <td class="w170">${input(at + 'filter', x.filter, 'hex', { class: 'mono', maxlength: 16, 'aria-label': 'Filter (hex)' })}</td>
        <td class="w170">${select(at + 'byte_order', x.byte_order, [['big', 'High byte first'], ['little', 'Low byte first']], { 'aria-label': 'Byte order' })}</td>
        <td class="w70">${input(at + 'shift', x.shift, 'sint', { 'aria-label': 'Shift' })}</td>
        <td class="w90">${input(at + 'resolution', x.resolution, 'num', { 'aria-label': 'Resolution' })}</td>
        <td class="w70">${input(at + 'offset', x.offset, 'num', { 'aria-label': 'Offset' })}</td>
        <td><input type="checkbox" data-act-change="filterAbs" data-args="${esc(args)}"${x.abs ? ' checked' : ''} aria-label="Absolute value"></td>
        <td class="w110">${select(at + 'compare', x.compare, P.COMPARE, { 'aria-label': 'Compare' })}</td>
        <td class="w90">${input(at + 'threshold1', x.threshold1, 'num', { 'aria-label': 'Threshold 1' })}</td>
        <td class="w90">${P.twoThresholds(x) ? input(at + 'threshold2', x.threshold2, 'num', { 'aria-label': 'Threshold 2' }) : ''}</td>`;
      return `<tr>${cells}<td class="acts">${cross('deleteFromList', [d.section, d.name, i], 'Delete line ' + (i + 1))}</td></tr>`;
    }).join('');
    return `<div class="scroll"><table style="min-width:${frames ? 560 : 1060}px"><thead><tr>${(frames ? ['CAN ID', 'CAN data (hex bytes)', 'Repeat', 'Every (ms)'] : ['CAN ID', 'Filter (hex)', 'Byte order', 'Shift', 'Resolution', 'Offset', 'Absolute', 'Compare', 'Threshold 1', 'Threshold 2']).map(h => `<th>${h}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${frames ? '' : '<p class="hint">Real value = (data and Filter, shifted) × resolution + offset. A positive shift goes right (&gt;&gt;), a negative one left (&lt;&lt;). Absolute drops the minus sign before comparing.</p>'}`;
  }

  // ---------- Rules tab ----------
  function rulesView() {
    if (app.rule) return ruleForm(app.rule);
    const rows = app.doc.rules.map((r, i) => { const d = B.describeRule(app.doc, r), c = r.on === false ? ' class="off"' : '', off = B.disabledIn(app.doc, r); return `<tr>
      <td class="w70"><input type="checkbox" data-act-change="ruleOn" data-args="[${i}]"${r.on === false ? '' : ' checked'}${off.length && B.isOff(r) ? ' disabled' : ''} aria-label="Enable ${esc(r.name)}"></td>
      <td><span${c}><b>${esc(r.name)}</b></span>${off.length ? `<div class="needs">Enable ${esc(off.join(' and '))} first</div>` : ''}</td><td${c}>${esc(d.when)}</td><td${c}><span class="out">${esc(d.then)}</span></td>
      <td class="acts">${button('Edit', 'editRule', [i])} ${button('Duplicate', 'duplicateRule', [i])} ${cross('deleteRule', [i], 'Delete ' + r.name)}</td></tr>`; }).join('');
    return `<div class="head"><h2>Rules</h2><p class="hint grow">When an input meets a condition, do something.</p><div class="right">${button('Add rule', 'addRule', [], 'primary')}</div></div>
      <div class="panel scroll">${rows ? `<table style="min-width:760px"><thead><tr><th>Enabled</th><th>Name</th><th>When</th><th>Then</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
        : '<div class="empty">No rules yet. Set up the Modbus or CAN values first, then add a rule.</div>'}</div>`;
  }

  /* The dropdowns of one line. Each choice narrows the next one. */
  function choices(line, write) {
    const list = B.points(app.doc).filter(q => (write ? q.write : q.fn) === line.fn && (!write || !q.wide));
    const groups = [...new Map(list.filter(q => q.group).map(q => [q.group, q.groupName + (q.off ? ' (disabled)' : '')])).entries()];
    const grouped = !['di', 'ai', 'ow', 'do', 'send', 'canframe', ''].includes(line.fn);
    const names = list.filter(q => q.group === line.group || !grouped);
    return { list, groups, grouped, names, point: names.find(q => q.id === line.id) };
  }
  function narrow(line, write) { // pick the only choice when there is just one
    const a = choices(line, write);
    if (!a.groups.some(g => g[0] === line.group)) line.group = a.grouped && a.groups.length === 1 ? a.groups[0][0] : '';
    const b = choices(line, write);
    if (!b.point) line.id = b.names.length === 1 && (line.group || !b.grouped) ? b.names[0].id : '';
    const q = choices(line, write).point;
    if (q && !write) {
      if (!B.AGG[line.agg].kinds.includes(q.kind)) { line.agg = 'last'; line.value = ''; }
      if (!(line.op in (q.kind === 'text' && line.agg === 'last' ? B.TEXT_OPS : B.OPS))) line.op = '==';
    }
    if (q && q.onoff && (write || line.agg === 'last')) { line.op = '=='; if (!['0', '1'].includes(line.value)) line.value = '1'; if (write && !['0', '1', ''].includes(line.back)) line.back = ''; }
    return line;
  }

  function lineSelects(at, line, write, args) { // the three dropdowns that say which input or output
    const c = choices(line, write), what = line.fn === 'can' ? 'Broadcast Filter with values' : 'device with this type';
    return [`${select(at + 'fn', line.fn, (write ? B.WRITE : B.READ).map(f => [f.id, f.label]), { class: write ? 'out' : '', 'aria-label': write ? 'Write to' : 'Read from' })}`,
      `${!c.grouped ? '' : c.groups.length ? select(at + 'group', line.group, c.groups, { 'aria-label': 'Device' }) : `<span class="hint">No ${what}</span>`}`,
      `${!c.grouped && line.fn && line.fn !== 'send' && !c.names.length ? `<span class="hint">${line.fn === 'canframe' ? 'No Write Frames in the CAN tab' : 'None in the Onboard I/O tab'}</span>` : line.fn === 'send' || !line.fn || (c.grouped && !line.group) ? '' : select(at + 'id', line.id, [...c.names.map(q => [q.id, q.name + (q.pin && q.pin !== q.name ? ` (${q.pin})` : q.off && !c.grouped ? ' (disabled)' : '')]), ...(!write && c.names.length > 1 ? [['*', 'Choose several…']] : [])], { class: 'name', 'data-args': JSON.stringify(args), 'aria-label': 'Name' })}`];
  }

  const ONOFF = [['1', 'ON'], ['0', 'OFF']];
  function ruleForm(r) {
    const ends = r.then.filter(t => t.fn === 'canframe' && t.end).map(t => choices({ ...t, id: t.end }, true).point);
    const off = [...new Set([...r.when.map(w => choices(w).point), ...r.then.map(t => choices(t, true).point), ...ends].map(q => q && q.off).filter(Boolean))];
    const when = r.when.map((w, i) => {
      const at = `rule.when.${i}.`, q = choices(w).point, pick = lineSelects(at, w, false, [i]), last = w.agg === 'last', onoff = q && q.onoff && last, text = q && q.kind === 'text' && last, seconds = !last && B.AGG[w.agg].seconds;
      const f = B.AGG[w.agg], by = x => (x && typeof x === 'object' ? x[q.kind] : x); // some labels depend on the type of value
      const ops = text ? Object.entries(B.TEXT_OPS) : Object.entries(B.OPS).filter(([op]) => !seconds || op === '>' || op === '>=');
      return `<div class="cond"><div class="fields">${field('Read from', pick[0], 'grow2')}${pick[1] ? field('Device', pick[1], 'grow2') : ''}${pick[2] ? field('Name', pick[2], 'grow2') : ''}${cross('deleteWhen', [i], 'Remove line')}</div>
        ${!q ? '' : `<div class="fields">
          ${field('Aggregation function', select(at + 'agg', w.agg, Object.entries(B.AGG).filter(([, f]) => f.kinds.includes(q.kind)).map(([id, f]) => [id, f.label])), 'w260')}
          ${B.AGG[w.agg].wanted ? field('Text to count', input(at + 'wanted', w.wanted, 'draft', { placeholder: 'text', maxlength: 16 }), 'w110') : ''}
          ${last || seconds ? '' : field('Min points', input(at + 'points', w.points, 'draft', { inputmode: 'numeric', placeholder: '1' }), 'w90')}
          ${last || seconds ? '' : field('Within (seconds)', input(at + 'time', w.time, 'draft', { inputmode: 'decimal', placeholder: '60' }), 'w110')}
          ${onoff ? '' : field('Compare', select(at + 'op', w.op, ops), text ? 'w170' : 'w70')}
          ${text && B.noValue(w.op) ? '' : field(by(f.value), onoff ? select(at + 'value', w.value, ONOFF) : input(at + 'value', w.value, 'draft', text ? { placeholder: 'text', maxlength: 16 } : { inputmode: 'decimal', placeholder: seconds ? '60' : f.value === 'Number of times' ? '5' : 'number' }), 'w110')}
          ${last ? field('For (seconds)', input(at + 'time', w.time, 'draft', { inputmode: 'decimal', placeholder: '0' }), 'w110') : ''}</div>
        <p class="hint info">${esc([by(f.info), f.more].filter(Boolean).join(' '))}</p>`}</div>`; }).join('');
    const then = r.then.map((t, i) => { const at = `rule.then.${i}.`, q = choices(t, true).point;
      const pick = lineSelects(at, t, true, [i]).map(x => `<td>${x}</td>`).join('');
      if (q && t.fn === 'canframe') return `<tr>${pick}
        <td>${input(at + 'every', t.every, 'draft', { inputmode: 'decimal', placeholder: 'once', 'aria-label': 'Repeat every, seconds', title: 'Repeat every so many seconds while the rule is true. Empty: once.' })}</td>
        <td>${select(at + 'end', t.end, [['', 'Send nothing'], ...choices(t, true).names.map(x => [x.id, `Send ${x.name}${x.off ? ' (disabled)' : ''}`])], { 'aria-label': 'When it ends' })}</td>
        <td>${cross('deleteThen', [i], 'Remove action')}</td></tr>`;
      return `<tr>${pick}
      <td class="w110">${!q ? (t.fn === 'send' ? '<span class="hint">values in this rule</span>' : '') : q.onoff ? select(at + 'value', t.value, ONOFF, { 'aria-label': 'Set to' }) : input(at + 'value', t.value, 'draft', { inputmode: 'decimal', placeholder: 'number', 'aria-label': 'Set to' })}</td>
      <td>${!q ? '' : q.onoff ? select(at + 'back', t.back, [['', 'Leave as it is'], ...ONOFF], { 'aria-label': 'When it ends' }) : input(at + 'back', t.back, 'draft', { inputmode: 'decimal', placeholder: 'leave as it is', 'aria-label': 'When it ends' })}</td>
      <td>${cross('deleteThen', [i], 'Remove action')}</td></tr>`; }).join('');
    return `<div class="head"><h2>${r.isNew ? 'Add rule' : 'Edit rule'}</h2><div class="right">${button('Cancel', 'cancelRule', [], '')}${button('Save', 'saveRule', [], 'primary')}</div></div>${errorBox()}
      ${off.length ? `<p class="note" style="margin:0 0 14px">This rule uses something that is disabled: ${esc(off.join(', '))}. It will be saved as disabled.</p>` : ''}
      <div class="panel">
        <div class="form-row"><label class="lead" for="ruleName">Name</label><div class="w260">${input('rule.name', r.name, 'draft', { id: 'ruleName', placeholder: 'Door open too long', maxlength: 60 })}</div></div>
        <div class="form-row"><div class="lead">When</div><div><div class="inline">${select('rule.match', r.match, [['all', 'all'], ['any', 'any']], { 'aria-label': 'All or any' })} of these are true</div>
          ${when}
          ${button('Add line', 'addWhen')}</div></div>
        <div class="form-row"><div class="lead">Then</div><div>
          <div class="scroll"><table class="lines" style="margin-top:0"><thead><tr><th>Write to</th><th>Device</th><th>Name</th><th class="w140">${r.then.some(t => t.fn === 'canframe') ? (r.then.every(t => t.fn === 'canframe') ? 'Repeat every (s)' : 'Set to / repeat (s)') : 'Set to'}</th><th>When it ends</th><th></th></tr></thead><tbody>${then}</tbody></table></div>
          ${button('Add action', 'addThen')}</div></div></div>`;
  }

  const newWhen = () => ({ fn: '', group: '', id: '', agg: 'last', wanted: '', op: '==', value: '', time: '', points: '' });
  const newThen = () => ({ fn: '', group: '', id: '', value: '1', back: '0', every: '', end: '' });
  function openRule(r, isNew) {
    const list = B.points(app.doc);
    const line = (x, write) => {
      const q = B.findPoint(list, x);
      if (!q) return write ? newThen() : newWhen();
      let { op = '==', value } = x;
      if (write && x.do === 'can') return { ...newThen(), fn: 'canframe', id: q.id, every: x.every_s ? String(x.every_s) : '', end: x.end_frame === undefined ? '' : String(x.end_frame) };
      const known = !write && B.AGG[B.aggOf(x)] && B.AGG[B.aggOf(x)].kinds.includes(q.kind), agg = known ? B.aggOf(x) : 'last';
      if (!write && !known) return { ...newWhen(), fn: q.fn, group: q.group, id: q.id }; // a function that no longer exists: choose again
      if (q.onoff && !write && agg === 'last') { // show any comparison of an ON/OFF input as ON or OFF
        const t = v => ({ '==': v === value, '!=': v !== value, '>': v > value, '>=': v >= value, '<': v < value, '<=': v <= value }[op]);
        value = t(1) === t(0) ? '' : t(1) ? 1 : 0; op = '==';
      }
      const time = agg === 'last' ? x.for_s : x.over_s;
      return { ...(write ? newThen() : newWhen()), ...(write ? {} : { agg, wanted: String(x.text || ''), time: time ? String(time) : '', points: x.min_points > 1 ? String(x.min_points) : '' }),
        fn: write ? q.write || '' : q.fn, group: q.group, id: q.id, op, value: String(value === undefined ? '' : value), back: x.back === undefined ? '' : String(x.back) };
    };
    app.errors = [];
    app.rule = { id: r.id, on: r.on, isNew, name: String(r.name || ''), match: r.match === 'any' ? 'any' : 'all',
      when: r.when.map(x => line(x)), then: r.then.map(x => (x.do === 'send' ? { ...newThen(), fn: 'send' } : line(x, true))) };
    app.rule.before = JSON.stringify({ ...app.rule });
  }

  /* The form as a rule in the file format, plus anything that is missing. */
  function closeRule() {
    const r = app.rule, errors = [], out = { id: r.id, name: r.name.trim() };
    if (!out.name) errors.push('Give the rule a name.');
    if (r.on === false) out.on = false;
    out.match = r.match;
    out.when = r.when.map((w, i) => {
      const q = choices(w).point, at = `Line ${i + 1}`;
      if (!q) { errors.push(`${at}: choose what to read.`); return null; }
      const text = q.kind === 'text' && w.agg === 'last', v = text ? w.value.trim() : num(w.value), bare = text && B.noValue(w.op), time = w.time.trim() === '' ? 0 : num(w.time), points = w.points.trim() === '' ? 1 : num(w.points);
      const seconds = B.AGG[w.agg].seconds;
      if (!bare && (text ? !v : !Number.isFinite(v))) { const l = B.AGG[w.agg].value; errors.push(`${at}: fill in "${typeof l === 'object' ? l[q.kind] : l}" for ${q.name}.`); }
      if (!Number.isFinite(time) || time < 0) errors.push(`${at}: the time must be a number of seconds.`);
      else if (w.agg !== 'last' && !seconds && !time) errors.push(`${at}: enter the time for "${B.AGG[w.agg].label}", in seconds.`);
      if (w.agg !== 'last' && !seconds && !(Number.isInteger(points) && points > 0)) errors.push(`${at}: the minimum points must be a whole number, 1 or more.`);
      const ref = B.pointRef(q);
      if (w.agg === 'last') return { ...ref, op: w.op, ...(bare ? {} : { value: v }), ...(time ? { for_s: time } : {}) };
      if (seconds) return { ...ref, agg: w.agg, op: w.op, value: v };
      const wanted = B.AGG[w.agg].wanted ? { text: w.wanted.trim() } : {};
      if (wanted.text === '') errors.push(`${at}: enter the text to count.`);
      return { ...ref, agg: w.agg, ...wanted, over_s: time, ...(points > 1 ? { min_points: points } : {}), op: w.op, value: v };
    });
    out.then = r.then.map((t, i) => {
      if (t.fn === 'send') return { do: 'send' };
      const q = choices(t, true).point, v = num(t.value);
      if (!q) { errors.push(`Action ${i + 1}: choose what to write to.`); return null; }
      if (t.fn === 'canframe') {
        const every = t.every.trim() === '' ? 0 : num(t.every);
        if (!Number.isFinite(every)) errors.push(`Action ${i + 1}: "Repeat every" must be a number of seconds.`);
        return { do: 'can', frame: Number(q.id), ...(every ? { every_s: every } : {}), ...(t.end === '' ? {} : { end_frame: Number(t.end) }) };
      }
      if (!Number.isFinite(v)) errors.push(`Action ${i + 1}: enter a value for ${q.name}.`);
      const a = { do: 'set', ...B.pointRef(q), value: v };
      if (t.back.trim() !== '') { a.back = num(t.back); if (!Number.isFinite(a.back)) errors.push(`Action ${i + 1}: "When it ends" must be a number.`); }
      return a;
    });
    if (!out.when.length) errors.push('Add at least one line under When.');
    if (!out.then.length) errors.push('Add at least one action under Then.');
    if (!errors.length && B.disabledIn(app.doc, out).length) out.on = false;
    if (!errors.length) errors.push(...B.check({ ...app.doc, rules: [out] }).filter(x => x.tab === 'rules' && x.level === 'error').map(x => x.text));
    return { out, errors };
  }

  // ---------- Drawing the page ----------
  function render() {
    const el = document.activeElement, key = el && el.dataset ? el.dataset.b || null : null;
    $('main').innerHTML = ({ modbus: modbusView, can: canView, board: boardView, rules: rulesView }[app.tab] || paramsView)(app.tab);
    if (key) { const again = $('main').querySelector(`[data-b="${CSS.escape(key)}"]`); if (again) again.focus(); }
    showCanString(); refresh();
  }
  /* Leaves unchanged HTML alone: replacing a button while it is being pressed would lose the click. */
  const shown = {};
  function setHtml(id, html) { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } }
  /* Everything outside the open tab: tab labels, preview and checks. Safe to call while typing. */
  function refresh() {
    const problems = B.check(app.doc), errors = problems.filter(p => p.level === 'error');
    setHtml('tabs', [['connections', 'Connections'], ['device', 'Device'], ['modbus', 'Modbus'], ['can', 'CAN'], ['board', 'Onboard I/O'], ['rules', 'Rules'], ['power', 'Power']].map(([id, label]) => {
      const n = errors.filter(e => e.tab === id).length;
      return `<button data-act="tab" data-args='["${id}"]'${app.tab === id ? ' aria-current="page"' : ''}>${label}${n ? `<span class="bad">${n} to fix</span>` : ''}</button>`;
    }).join(''));
    if (document.activeElement !== $('site')) $('site').value = app.doc.name;
    $('layout').classList.toggle('open', app.open);
    $('previewBtn').setAttribute('aria-pressed', app.open);
    $('partNote').hidden = !SECRETS.some(d => app.doc.params[d.section][d.name] !== undefined);
    showUnsaved();
    if (app.open) {
      setHtml('problems', problems.length ? problems.map(p => `<button class="${p.level}" data-act="tab" data-args='["${p.tab}"]'>${esc(p.text)}</button>`).join('') : '<p>No problems found.</p>');
      $('json').innerHTML = esc(previewText()).replace(/(&quot;(?:\\.|(?!&quot;).)*?&quot;)(\s*:)?|(-?\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b)/g,
        (all, s, colon, n) => (n ? `<span class="n">${n}</span>` : `<span class="${colon ? 'k' : 's'}">${s}</span>${colon || ''}`));
    }
    document.documentElement.style.setProperty('--top', document.querySelector('.top').offsetHeight + 'px');
    store();
  }
  const STRINGS = { js: '.js', c: '.h', raw: '.txt' }; // the CAN tool's outputs, and their file types
  function showUnsaved() {
    const open = unsaved();
    $('unsaved').hidden = !open.length;
    $('unsaved').textContent = `Your changes to the open ${open.join(' and ')} are not in this preview yet. Press Save to add them.`;
  }
  function previewText(real) { // passwords are dots, unless the real text is asked for
    if (STRINGS[app.part]) return B.canStrings(app.doc, app.part);
    const f = real ? B.toFile(app.doc) : B.hideSecrets(B.toFile(app.doc)); return B.format(app.part === 'all' ? f : f[app.part] || {});
  }

  let toastTimer;
  function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4500); }

  /* Opens a dialog. `ok` gets the dialog element and returns an error text to keep it open. */
  function dialog(title, body, okText, ok) {
    const d = $('dialog');
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}<p class="problem" role="alert"></p><div class="buttons">${okText ? `<button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${esc(okText)}</button>` : '<button class="btn primary">Close</button>'}</div></form>`;
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const problem = ok && ok(d);
      if (problem) { d.querySelector('.problem').textContent = problem; return; }
      d.close();
    };
    const c = d.querySelector('[data-close]'); if (c) c.onclick = () => d.close();
    d.showModal();
    const first = d.querySelector('input, textarea'); if (first) { first.focus(); if (first.select) first.select(); }
  }
  const confirmBox = (title, text, okText, ok) => dialog(title, `<p>${esc(text)}</p>`, okText, () => { ok(); });

  // ---------- Fields: from the screen into the project ----------
  function setPath(path, value) {
    const parts = path.split('.'), last = parts.pop();
    let o = app; for (const p of parts) o = o[p];
    if (value === undefined) delete o[last]; else o[last] = value;
  }
  function getPath(path) { return path.split('.').reduce((o, p) => o[p], app); }

  function readField(el) { // { value } or { bad: true }
    const v = el.value, t = el.dataset.t;
    if (t[0] === 'o' && v.trim() === '') return { value: undefined }; // an empty parameter is not set
    if (t === 'otext') return { value: v.trim() };
    if (t === 'oint' || t === 'sint') return /^\s*-?\d+\s*$/.test(v) ? { value: Number(v) } : { bad: true };
    if (t === 'onum') return Number.isFinite(num(v)) ? { value: num(v) } : { bad: true };
    if (t === 'int') return /^\s*\d+\s*$/.test(v) ? { value: Number(v) } : { bad: true };
    if (t === 'num') return Number.isFinite(num(v)) ? { value: num(v) } : { bad: true };
    if (t === 'name') return B.cleanName(v) ? { value: B.cleanName(v) } : { bad: true };
    if (t === 'hex' || t === 'byte' || t === 'canid') return { value: v.replace(/[^0-9a-fA-F]/g, '').toUpperCase() };
    return { value: v };
  }

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'site') { app.doc.name = el.value.trim() || 'New site'; refresh(); return; }
    if (!el.dataset || !el.dataset.b || el.tagName === 'SELECT' || 'lazy' in el.dataset) return;
    const r = readField(el);
    el.classList.toggle('invalid', !!r.bad);
    if (r.bad) return;
    setPath(el.dataset.b, r.value); showUnsaved();
    if (el.dataset.b.startsWith('can.')) {
      const b = /^can\.data\.(\d)$/.exec(el.dataset.b);
      if (b && b[1] in app.can.match) app.can.match[b[1]] = r.value.padStart(2, '0');
      showCanString();
    } else if (el.dataset.b.startsWith('doc.')) refresh();
  });

  document.addEventListener('change', e => {
    const el = e.target, d = el.dataset || {};
    if (el.id === 'part') { app.part = el.value; refresh(); return; }
    if (d.actChange) { changes[d.actChange](el, ...JSON.parse(d.args || '[]')); return; }
    if (!d.b) return;
    if (el.tagName === 'SELECT') { selected(el); return; }
    const r = readField(el);
    if (r.bad) toast(d.t === 'name' ? 'Use letters, numbers and _ in a name.' : 'Enter a number.');
    else if ('lazy' in d) lazy(d.b, r.value);
    else if (d.t === 'byte') setPath(d.b, r.value.padStart(2, '0'));
    else if (d.t === 'canid' && r.value) { setPath(d.b, r.value.padStart(r.value.length > 3 ? 8 : 3, '0')); refresh(); }
    el.classList.remove('invalid');
    const now = getPath(d.b); el.value = now === undefined ? '' : now; // show what is stored
  });

  /* Values other parts of the project refer to: changed only when typing is finished. */
  function lazy(path, value) {
    const pin = /^doc\.board\.(\w+)\.(\d+)\.(pin|name)$/.exec(path);
    if (pin) {
      const x = app.doc.board[pin[1]][pin[2]], all = Object.values(app.doc.board).flat(), old = x[pin[3]];
      if (value === old) return;
      if (all.some(y => y !== x && y[pin[3]].toLowerCase() === value.toLowerCase())) { toast(`${value} is already in the list.`); return; }
      x[pin[3]] = value;
      if (pin[3] === 'pin') { // rules and some parameters point at the pin
        pinParams(old).forEach(d => { app.doc.params[d.section][d.name] = value; });
        if (x.name === old && !all.some(y => y !== x && y.name === value)) x.name = value;
        for (const r of app.doc.rules) for (const y of [...r.when, ...r.then]) if (y.src === 'board' && y.pin === old) y.pin = value;
        if (app.rule) for (const y of [...app.rule.when, ...app.rule.then]) if (Object.values(B.ONBOARD).some(o => o.fn === y.fn) && y.id === old) y.id = value;
      }
      const row = $('main').querySelector(`[data-b="${path}"]`).closest('tr'), del = row.querySelector('[data-act=deleteOnboard]'); // only this row: a redraw could lose what is typed next
      row.querySelector('[aria-label=Name]').value = x.name; del.title = 'Delete ' + x.name; del.setAttribute('aria-label', del.title);
      refresh(); return;
    }
    const m = app.doc.modbus, dev = /^doc\.modbus\.devices\.(\d+)\.id$/.exec(path);
    if (dev) {
      const old = m.devices[dev[1]].id;
      if (value === old) return;
      if (m.devices.some(d => d.id === value)) { toast(`Another device already has the ID ${value}.`); return; }
      m.devices[dev[1]].id = value;
      for (const r of app.doc.rules) for (const x of [...r.when, ...r.then]) if (x.src === 'modbus' && x.dev === old) x.dev = value;
      if (app.rule) for (const x of [...app.rule.when, ...app.rule.then]) if (B.BLOCKS[x.fn] && x.group === String(old)) x.group = String(value);
    } else {
      const id = path.split('.').pop();
      if (Object.entries(m.keys).some(([k, n]) => k !== id && n.toLowerCase() === value.toLowerCase())) { toast(`The name ${value} is already in the list.`); return; }
      m.keys[id] = value;
    }
    refresh();
  }

  function selected(el) {
    const path = el.dataset.b, line = /^rule\.(when|then)\.(\d+)\.(fn|group|id|agg)$/.exec(path);
    if (line && el.value === '*') { chooseSeveral(Number(line[2])); return; }
    const type = /^doc\.modbus\.templates\.(\d+)\.(\d+)\.type$/.exec(path), data = /^(doc\.modbus\.templates\.\d+\.\d+\.map\.\d+)\.2$/.exec(path);
    const t = el.dataset.t, unset = t && t[0] === 'o' && el.value === '';
    setPath(path, unset ? undefined : t === 'int' || t === 'oint' ? Number(el.value) : t === 'obool' ? el.value === 'true' : el.value);
    const filter = /^(doc\.params\..+)\.compare$/.exec(path);
    if (filter && !P.twoThresholds(getPath(filter[1]))) delete getPath(filter[1]).threshold2;
    if (line) { // a new source or device: the later choices start again
      const x = app.rule[line[1]][line[2]];
      if (line[3] === 'agg') { x.value = ''; x.op = el.value === 'last' ? '==' : '>'; }
      if (line[3] === 'fn') { if (line[1] === 'when') x.agg = 'last'; x.group = ''; x.id = ''; x.value = line[1] === 'then' && el.value !== 'register' ? '1' : ''; if (line[1] === 'then') x.back = el.value === 'register' ? '' : '0'; }
      narrow(x, line[1] === 'then');
    }
    if (type && B.BLOCKS[el.value].onoff) { // an ON/OFF value is always read as it is
      Object.values(app.doc.modbus.templates[type[1]][type[2]].map).forEach(a => { a[1] = 1; a[2] = 'uint8'; a[3] = 1; a[4] = 0; });
    }
    if (data) { const a = getPath(data[1]); a[1] = el.value === 'string' ? 4 : B.words(el.value); if (el.value === 'string') { a[3] = 1; a[4] = 0; } }
    const signal = /^can\.signals\.(\d+)\.type$/.exec(path);
    if (signal) { const x = app.can.signals[signal[1]]; if (el.value === 'string') x.len = x.len || Math.min(8, Math.max(1, app.can.dlc - x.byte)); if (el.value === 'bool') x.bit = x.bit || 0; }
    if (path === 'can.dlc') for (const i in app.can.match) if (Number(i) >= app.can.dlc) delete app.can.match[i];
    render();
  }

  function chooseSeveral(i) {
    const line = app.rule.when[i], names = choices(line).names;
    render(); // puts the dropdown back while the dialog is open
    dialog('Choose names', `<p class="hint">Each name you tick becomes its own line.</p><label class="check" style="margin-bottom:6px"><input type="checkbox" id="tickAll"><span>All</span></label>
      <div class="ticks">${names.map(q => `<label class="check"><input type="checkbox" name="n" value="${esc(q.id)}"${q.id === line.id ? ' checked' : ''}><span>${esc(q.name)}</span></label>`).join('')}</div>`, 'Add lines', d => {
      const ids = [...d.querySelectorAll('[name=n]:checked')].map(x => x.value);
      if (!ids.length) return 'Tick at least one name.';
      app.rule.when.splice(i, 1, ...ids.map(id => narrow({ ...line, id })));
      render();
    });
    $('tickAll').onchange = e => $('dialog').querySelectorAll('[name=n]').forEach(x => { x.checked = e.target.checked; });
  }

  const TELEMETRY_S = 60; // the interval a new tick starts with
  const changes = {
    paramBit(el, section, name, n) { const v = app.doc.params[section]; v[name] = el.checked ? (v[name] || 0) | n : (v[name] || 0) & ~n; render(); },
    frameRepeat(el, section, name, i) { const x = app.doc.params[section][name][i]; x.repeat = el.checked; if (!el.checked) delete x.repeat_ms; render(); },
    filterAbs(el, section, name, i) { app.doc.params[section][name][i].abs = el.checked; refresh(); },
    rekey(el, tpl, i, old) {
      const map = app.doc.modbus.templates[tpl][i].map;
      map[el.value] = map[old]; delete map[old]; render();
    },
    matchByte(el, i) { if (el.checked) app.can.match[i] = app.can.data[i]; else delete app.can.match[i]; render(); },
    deviceTelemetry(el, i) { const d = app.doc.modbus.devices[i]; if (el.checked) d.telemetry = { every_s: TELEMETRY_S }; else delete d.telemetry; render(); },
    canTelemetry(el) { if (el.checked) app.can.telemetry = { every_s: String(TELEMETRY_S) }; else delete app.can.telemetry; render(); },
    canRtr(el) { app.can.rtr = el.checked; render(); },
    deviceOn(el, i) { const d = app.doc.modbus.devices[i]; enable(d, el.checked, B.deviceName(d)); },
    canOn(el, uid) { const m = app.doc.can.find(x => x.uid === uid); enable(m, el.checked, m.label); },
    ruleOn(el, i) { const r = app.doc.rules[i], off = B.disabledIn(app.doc, r); if (el.checked && off.length) { render(); toast(`Enable ${off.join(' and ')} first.`); return; } if (el.checked) delete r.on; else r.on = false; app.doc.rules[i] = orderRule(r); render(); }
  };
  /* Enables or disables a device or CAN message. Rules that use it are disabled with it, after asking.
   * They stay disabled when it comes back: the user decides which ones to start again. */
  function enable(x, on, name) {
    const uses = () => { const list = B.points(app.doc); return r => B.disabledIn(app.doc, r, list).includes(name); };
    if (on) {
      const waiting = app.doc.rules.filter(uses());
      delete x.on; render();
      const free = waiting.filter(r => !B.disabledIn(app.doc, r).length).map(r => r.name);
      toast(`Enabled ${name}.${free.length ? ` You can now enable ${free.join(', ')} in the Rules tab.` : ''}`);
      return;
    }
    x.on = false;
    const stop = app.doc.rules.filter(r => !B.isOff(r)).filter(uses());
    if (!stop.length) { render(); return; }
    delete x.on; render(); // stays enabled until the user agrees
    const many = stop.length > 1;
    dialog(`Disable ${name}?`, `<p>${many ? `${stop.length} rules use it and will be disabled too:` : 'A rule uses it and will be disabled too:'}</p><ul>${stop.map(r => `<li>${esc(r.name)}</li>`).join('')}</ul>
      <p style="margin-top:10px">You can enable ${many ? 'these rules' : 'this rule'} again only after ${esc(name)} is enabled.</p>`, many ? 'Disable all' : 'Disable both', () => {
      x.on = false;
      app.doc.rules = app.doc.rules.map(r => (stop.includes(r) ? B.switchOff(r) : r));
      if (app.rule && stop.some(r => r.id === app.rule.id)) app.rule.on = false;
      render();
    });
  }
  const orderRule = r => { const { id, name, on, ...rest } = r; return on === undefined ? { id, name, ...rest } : { id, name, on, ...rest }; };

  // ---------- Buttons ----------
  const ruleNames = test => app.doc.rules.filter(r => [...r.when, ...r.then].some(test)).map(r => r.name).join(', ');
  const pinUses = pin => [ruleNames(r => r.src === 'board' && r.pin === pin), ...pinParams(pin).map(d => `${d.label} (Device tab)`)].filter(Boolean).join(', ');
  const inUse = (what, where) => dialog(`${what} is in use`, `<p>${esc(where)}</p>`, '');

  /* Turns "door_1, door_2" into IDs in the names list, adding the ones that are new. */
  function nameIds(text) {
    const keys = app.doc.modbus.keys;
    return [...new Set(text.split(',').map(B.cleanName).filter(Boolean).map(n => {
      const known = Object.entries(keys).find(([, v]) => v.toLowerCase() === n.toLowerCase());
      if (known) return known[0];
      const id = String(B.nextId(Object.keys(keys))); keys[id] = n; return id;
    }))];
  }
  const nameList = () => `<datalist id="known">${Object.values(app.doc.modbus.keys).map(n => `<option value="${esc(n)}">`).join('')}</datalist>`;

  function templateId(title, okText, value, make) {
    dialog(title, `<label class="field"><span>Template ID (a number)</span><input name="id" inputmode="numeric" value="${value}" autocomplete="off"></label>`, okText, d => {
      const id = d.querySelector('[name=id]').value.trim(), all = app.doc.modbus.templates;
      if (!/^[1-9]\d{0,8}$/.test(id)) return 'Enter a whole number.';
      if (all[id]) return `Template ${id} already exists.`;
      all[id] = make(); render();
    });
  }

  const unsaved = () => [app.can && JSON.stringify({ ...app.can, before: undefined }) !== app.can.before && 'CAN message',
    app.rule && JSON.stringify({ ...app.rule, before: undefined }) !== app.rule.before && 'rule'].filter(Boolean);
  function replaceDoc(doc, message) { app.doc = doc; app.lost = []; app.can = app.rule = null; app.errors = []; render(); toast(message); }

  const nextFrameId = () => B.nextId(app.doc.can.map(m => m.frame));
  function openCan(m) {
    app.errors = [];
    app.can = { ...copy(m), signals: m.signals.map(s => ({ ...s, mul: String(s.mul), add: String(s.add) })), ...(m.telemetry ? { telemetry: { every_s: String(m.telemetry.every_s || '') } } : {}) };
    app.can.before = JSON.stringify(app.can);
  }

  const actions = {
    clearParam(section, name) { delete app.doc.params[section][name]; render(); },
    showSecret(name) { app.shown[name] = !app.shown[name]; render(); },
    addToList(section, name) { const v = app.doc.params[section], d = param(section, name); v[name] = [...(v[name] || []), d.type === 'frames' ? P.newFrame() : P.newFilter()]; render(); },
    deleteFromList(section, name, i) { const v = app.doc.params[section]; v[name].splice(i, 1); if (!v[name].length) delete v[name]; render(); },
    tab(id) { app.tab = id; app.errors = []; render(); window.scrollTo(0, 0); },
    sub(id) { app.sub = id; render(); },
    preview() { app.open = !app.open; refresh(); },
    copyText(text) { copyText(text, 'Copied ' + text); },
    copyJson() { copyText(previewText(true), $('partNote').hidden ? 'Copied.' : 'Copied, with the real passwords.'); },
    downloadPart() { if (app.part === 'all') actions.export(); else if (STRINGS[app.part]) download(previewText(), '-can', STRINGS[app.part]); else download(previewText(true), '-' + app.part); },
    new() { confirmBox('Start a new site?', 'This clears every tab. Export the JSON first if you want to keep it.', 'Clear everything', () => replaceDoc(B.empty(), 'Started a new site.')); },
    example() {
      dialog('Load an example', `<label class="field"><span>Example</span><select name="which">${B.EXAMPLES.map(x => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select></label>
        <p style="margin-top:10px">This replaces what is in every tab. Export the JSON first if you want to keep it.</p>`, 'Load example',
        d => { replaceDoc(B.EXAMPLES.find(x => x.id === d.querySelector('[name=which]').value).make(), 'Loaded the example.'); });
    },
    import() {
      dialog('Import', `<p class="hint">Choose or paste one of these: an IO Builder file (replaces everything), a unit's own config or a *set,158 command (adds its CAN lists), a Modbus Builder config (replaces the Modbus tab), or CAN tool strings (added to the CAN tab).</p>
        <input type="file" id="file" accept=".json,.txt,.h,.js,application/json,text/plain"><textarea id="text" spellcheck="false" aria-label="Text to import" placeholder='{ "schema": 1, … }'></textarea>`, 'Import', () => {
        let r;
        try { r = B.importText($('text').value, app.doc); } catch (e) { return e.message; }
        replaceDoc(r.project, r.what + '.');
        if (r.notes.length) setTimeout(() => dialog('Imported, with notes', `<ul>${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`, ''), 0);
      });
      $('file').onchange = async e => { const f = e.target.files[0]; if (f) $('text').value = await f.text(); };
    },
    export() {
      const errors = B.check(app.doc).filter(p => p.level === 'error'), open = unsaved(), gone = lost();
      if (!errors.length && !open.length && !gone.length) { download(); return; }
      dialog('Before you export', (open.length ? `<p>You have an unsaved ${open.join(' and an unsaved ')}. It will not be in the file.</p>` : '')
        + (gone.length ? `<p>These were filled in before, but passwords are forgotten when the browser tab is closed. They will not be in the file: ${esc(gone.map(d => d.label).join(', '))}.</p>` : '')
        + (errors.length ? `<p>The firmware would refuse or misread this file:</p><ul>${errors.map(e => `<li>${esc(e.text)}</li>`).join('')}</ul>` : ''), 'Export anyway', () => { download(); });
    },

    addDevice() {
      const m = app.doc.modbus, last = m.devices[m.devices.length - 1], tpl = Object.keys(m.templates)[0];
      if (!tpl) { app.sub = 'templates'; render(); toast('Add a template first. It says which values the device has.'); return; }
      m.devices.push({ id: B.nextId(m.devices.map(d => d.id)), slave: Math.min(B.nextId(m.devices.map(d => d.slave)), 247), host: last ? last.host : '192.168.22.1', port: last ? last.port : 502,
        model: 'Modbus device', group: last ? last.group : 'iat', tpl_id: Number(tpl) });
      render();
    },
    cloneDevice(i) { const m = app.doc.modbus; m.devices.push({ ...copy(m.devices[i]), id: B.nextId(m.devices.map(d => d.id)), slave: Math.min(B.nextId(m.devices.map(d => d.slave)), 247) }); render(); },
    deleteDevice(i) {
      const m = app.doc.modbus, d = m.devices[i], used = ruleNames(x => x.src === 'modbus' && x.dev === d.id);
      if (used) { inUse(B.deviceName(d), `Change these rules first: ${used}.`); return; }
      confirmBox('Delete this device?', B.deviceName(d), 'Delete', () => { m.devices.splice(i, 1); render(); });
    },
    addTemplate() { templateId('Add template', 'Add', B.nextId([100, ...Object.keys(app.doc.modbus.templates)]), () => [{ addr: 0, count: 2, type: 'register', map: {} }]); },
    cloneTemplate(id) { templateId(`Clone template ${id}`, 'Clone', B.nextId(Object.keys(app.doc.modbus.templates)), () => copy(app.doc.modbus.templates[id])); },
    deleteTemplate(id) {
      const m = app.doc.modbus, users = m.devices.filter(d => String(d.tpl_id) === id).map(B.deviceName);
      if (users.length) { inUse(`Template ${id}`, `These devices use it: ${users.join(', ')}. Give them another template first.`); return; }
      confirmBox(`Delete template ${id}?`, 'Its blocks are deleted too. The names stay in the list.', 'Delete', () => { delete m.templates[id]; render(); });
    },
    addBlock(tpl) { app.doc.modbus.templates[tpl].push({ addr: 0, count: 2, type: 'register', map: {} }); render(); },
    cloneBlock(tpl, i) { const t = app.doc.modbus.templates[tpl]; t.splice(i + 1, 0, { ...copy(t[i]), addr: t[i].addr + t[i].count, map: {} }); render(); toast('Cloned the block after this one, without its names.'); },
    deleteBlock(tpl, i) {
      const t = app.doc.modbus.templates[tpl], n = Object.keys(t[i].map).length;
      const go = () => { t.splice(i, 1); render(); };
      if (n) confirmBox('Delete this block?', `It has ${n} name${n > 1 ? 's' : ''}. Rules that use them will be listed as a problem.`, 'Delete', go); else go();
    },
    addMapping(tpl, i) {
      dialog('Add names to this block', `<label class="field"><span>One name, or several separated by commas</span><input name="n" list="known" placeholder="door_1, door_2, door_3" autocomplete="off"></label>${nameList()}`, 'Add', d => {
        const b = app.doc.modbus.templates[tpl][i], text = d.querySelector('[name=n]').value;
        const taken = text.split(',').map(B.cleanName).find(n => Object.keys(b.map).some(k => (app.doc.modbus.keys[k] || '').toLowerCase() === n.toLowerCase()));
        if (taken) return `${taken} is already in this block.`;
        const ids = nameIds(text);
        if (!ids.length) return 'Enter a name. Use letters, numbers and _.';
        for (const id of ids) {
          const next = Object.values(b.map).reduce((x, a) => Math.max(x, a[0] + (B.BLOCKS[b.type].onoff ? 1 : size(a))), 0);
          b.map[id] = [next, 1, B.BLOCKS[b.type].onoff ? 'uint8' : 'int16', 1, 0];
          b.count = Math.max(b.count, next + 1);
        }
        render();
      });
    },
    cloneMapping(tpl, i, k) {
      dialog(`Clone ${app.doc.modbus.keys[k] || 'key ' + k}`, `<label class="field"><span>Name for the copy</span><input name="n" list="known" autocomplete="off"></label>${nameList()}`, 'Clone', d => {
        const b = app.doc.modbus.templates[tpl][i], n = B.cleanName(d.querySelector('[name=n]').value);
        if (!n) return 'Enter a name. Use letters, numbers and _.';
        const id = nameIds(n)[0];
        if (b.map[id]) return `${n} is already in this block.`;
        const a = b.map[k], step = B.BLOCKS[b.type].onoff ? 1 : size(a);
        b.map[id] = [a[0] + step, ...a.slice(1)]; b.count = Math.max(b.count, a[0] + step * 2); render();
      });
    },
    deleteMapping(tpl, i, k) {
      const m = app.doc.modbus, devs = m.devices.filter(d => String(d.tpl_id) === tpl).map(d => d.id), used = ruleNames(x => x.src === 'modbus' && devs.includes(x.dev) && String(x.key) === k);
      if (used) { inUse(m.keys[k] || `Key ${k}`, `Change these rules first: ${used}.`); return; }
      delete m.templates[tpl][i].map[k]; render();
    },
    addNames() {
      dialog('Add names', '<label class="field"><span>One name, or several separated by commas</span><input name="n" autocomplete="off"></label>', 'Add', d => {
        if (!nameIds(d.querySelector('[name=n]').value).length) return 'Enter a name. Use letters, numbers and _.';
        render();
      });
    },
    deleteName(id) {
      const m = app.doc.modbus, used = Object.entries(m.templates).filter(([, bs]) => bs.some(b => id in b.map)).map(([t]) => t);
      if (used.length) { inUse(m.keys[id], `Remove it from template ${used.join(', ')} first.`); return; }
      delete m.keys[id]; render();
    },

    addOnboard(k) {
      const o = B.ONBOARD[k], all = Object.values(app.doc.board).flat(); let n = 1;
      while (all.some(x => x.pin === o.prefix + n || x.name === o.prefix + n)) n++;
      app.doc.board[k].push({ pin: o.prefix + n, name: o.prefix + n, ...(o.scale ? { mul: 1, add: 0 } : {}) });
      render(); const el = $('main').querySelector(`[data-b="doc.board.${k}.${app.doc.board[k].length - 1}.name"]`); el.focus(); el.select();
    },
    deleteOnboard(k, i) {
      const x = app.doc.board[k][i], used = pinUses(x.pin);
      if (used) { inUse(x.name, `Change these first: ${used}.`); return; }
      app.doc.board[k].splice(i, 1); render();
    },
    addCan(kind) { openCan({ kind, ...(kind === 'write' ? { frame: nextFrameId() } : {}), id: '', ext: false, rtr: false, dlc: 8, label: '', data: Array(8).fill('00'), match: {}, signals: [] }); render(); focusFirst(); },
    editCan(uid) { openCan(app.doc.can.find(m => m.uid === uid)); render(); window.scrollTo(0, 0); },
    duplicateCan(uid) {
      const m = copy(app.doc.can.find(x => x.uid === uid)); delete m.uid;
      let id = nextSignalId(); m.signals.forEach(s => { s.id = id++; s.name += '_copy'; });
      if (m.kind === 'write') m.frame = nextFrameId();
      m.label += '_copy'; openCan(m); app.can.before = ''; render(); toast('This is a copy. Change it, then save.');
    },
    deleteCan(uid) {
      const m = app.doc.can.find(x => x.uid === uid), used = ruleNames(x => (m.kind === 'write' ? x.do === 'can' && (x.frame === m.frame || x.end_frame === m.frame) : x.src === 'can' && m.signals.some(s => s.id === x.signal)));
      if (used) { inUse(m.label, `Change these rules first: ${used}.`); return; }
      confirmBox(`Delete ${m.label}?`, m.signals.length ? 'Its values are deleted too.' : 'This CAN message will be removed.', 'Delete', () => { app.doc.can = app.doc.can.filter(x => x !== m); render(); });
    },
    canExt(ext) { app.can.ext = ext; if (!ext) app.can.id = app.can.id.replace(/^0+(?=.{3})/, '').slice(-3); render(); },
    addSignal() {
      const s = app.can.signals, free = s.reduce((n, x) => Math.max(n, x.byte + B.signalSize(x)), Math.max(-1, ...Object.keys(app.can.match).map(Number)) + 1);
      s.push({ id: Math.max(nextSignalId(), B.nextId(s.map(x => x.id))), name: '', byte: Math.min(free, Math.max(app.can.dlc - 1, 0)), type: 'uint8', order: 'big', mul: '1', add: '0' }); render();
    },
    deleteSignal(i) {
      const s = app.can.signals[i], used = ruleNames(x => x.src === 'can' && x.signal === s.id);
      if (used) { inUse(s.name, `Change these rules first: ${used}.`); return; }
      app.can.signals.splice(i, 1); render();
    },
    cancelCan() { app.can = null; app.errors = []; render(); },
    saveCan() {
      const d = app.can, max = d.ext ? 0x1FFFFFFF : 0x7FF, others = app.doc.can.filter(x => x.uid !== d.uid), errors = [], m = draftCan(d);
      if (!d.id) errors.push('Enter the CAN ID.');
      else if (parseInt(d.id, 16) > max) errors.push(`${d.ext ? 'An Extended' : 'A Standard'} CAN ID can be at most ${max.toString(16).toUpperCase()}. ${d.ext ? '' : 'Choose Extended for a longer one.'}`.trim());
      // Like the CAN tool, a new message replaces the one it is equal to, but only after asking. Values are never dropped.
      const same = errors.length ? null : others.find(x => B.canIdentity(x) === B.canIdentity(m)), replace = same && !m.uid && !(same.signals.length && m.signals.length);
      if (replace && !m.signals.length) m.signals = copy(same.signals);
      if (replace && !m.telemetry && same.telemetry) m.telemetry = copy(same.telemetry);
      // Values find their message by its tag, so a tag may only be used twice when there are no values
      if (d.kind === 'receive' && others.some(x => x.kind === 'receive' && !(replace && x === same) && [x, m].some(y => y.signals.length || y.telemetry) && B.encodeLabel(x.label) === B.encodeLabel(m.label))) errors.push('Another Broadcast Filter already has this tag. Values and telemetry need a tag of their own.');
      if (!errors.length) {
        if (same && !replace) errors.push(d.kind !== 'receive' ? `The ${KIND[d.kind]} ${same.label} is exactly the same.` : `The Broadcast Filter ${same.label} already has this CAN ID with the same filter bytes. Add the values there, or change the filter bytes.`);
        const names = others.flatMap(x => (replace && x === same ? [] : x.signals.map(s => s.name)));
        m.signals.forEach((s, i) => { if (s.name && (names.includes(s.name) || m.signals.findIndex(y => y.name === s.name) !== i)) errors.push(`Another CAN value is already called ${s.name}.`); });
        errors.push(...B.check({ ...B.empty(), can: [m] }).filter(x => x.level === 'error').map(x => x.text));
      }
      app.errors = errors;
      if (errors.length) { render(); window.scrollTo(0, 0); return; }
      const put = () => {
        if (m.uid) app.doc.can = app.doc.can.map(x => (x.uid === m.uid ? m : x));
        else { m.uid = 'm' + B.nextId(app.doc.can.map(x => x.uid.slice(1))); app.doc.can.push(m); }
        app.can = null; render(); toast(`Saved ${m.label}.`);
      };
      if (!replace) { put(); return; }
      confirmBox(`Replace ${same.label}?`, d.kind !== 'receive' ? `It is exactly the same ${KIND[d.kind]}.` : `It has the same CAN ID and the same filter bytes.${same.signals.length ? ' Its values are kept.' : ''}${same.telemetry ? ' It stays in telemetry.' : ''}`, 'Replace', () => { m.uid = same.uid; if (m.kind === 'write') m.frame = same.frame; put(); }); // rules keep pointing at it
    },

    addRule() { openRule({ id: B.nextId(app.doc.rules.map(r => r.id)), when: [], then: [] }, true); app.rule.when.push(newWhen()); app.rule.then.push(newThen()); app.rule.before = JSON.stringify({ ...app.rule, before: undefined }); render(); focusFirst(); },
    editRule(i) { openRule(app.doc.rules[i], false); render(); window.scrollTo(0, 0); },
    duplicateRule(i) { const r = copy(app.doc.rules[i]); openRule({ ...r, id: B.nextId(app.doc.rules.map(x => x.id)), name: r.name + ' copy' }, true); app.rule.before = ''; render(); toast('This is a copy. Change it, then save.'); },
    deleteRule(i) { confirmBox('Delete this rule?', app.doc.rules[i].name, 'Delete', () => { app.doc.rules.splice(i, 1); render(); }); },
    addWhen() { const w = app.rule.when, last = w[w.length - 1]; w.push(last ? { ...last, id: '' } : newWhen()); render(); },
    deleteWhen(i) { app.rule.when.splice(i, 1); render(); },
    addThen() { app.rule.then.push(newThen()); render(); },
    deleteThen(i) { app.rule.then.splice(i, 1); render(); },
    cancelRule() { app.rule = null; app.errors = []; render(); },
    saveRule() {
      const closed = closeRule(), errors = closed.errors, wasOn = app.rule.on !== false;
      const out = B.isOff(closed.out) ? B.switchOff(closed.out) : closed.out;
      app.errors = errors;
      if (errors.length) { render(); window.scrollTo(0, 0); return; }
      const i = app.doc.rules.findIndex(r => r.id === out.id);
      if (app.rule.isNew || i < 0) app.doc.rules.push(out); else app.doc.rules[i] = out;
      app.rule = null; render(); toast(`Saved ${out.name}.${wasOn && B.isOff(out) ? ` It is disabled, because it uses something that is disabled: ${B.disabledIn(app.doc, out).join(', ')}.` : ''}`);
    }
  };
  const nextSignalId = () => B.nextId(app.doc.can.flatMap(m => m.signals.map(s => s.id)));
  const focusFirst = () => { const el = $('main').querySelector('input[type=text]'); if (el) el.focus(); };

  function copyText(text, done) {
    const old = () => { // pages opened from a file may not have clipboard access
      const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select();
      const ok = document.execCommand('copy'); t.remove(); toast(ok ? done : 'Could not copy. Select the text and copy it by hand.');
    };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(done), old); else old();
  }
  function download(text = B.format(B.toFile(app.doc)), suffix = '', type = '.json') {
    const a = document.createElement('a'), name = (app.doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site') + suffix + type;
    a.href = URL.createObjectURL(new Blob([text + '\n'], { type: type === '.json' ? 'application/json' : 'text/plain' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Exported ${name}.`);
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) actions[el.dataset.act](...JSON.parse(el.dataset.args || '[]'));
  });
  window.addEventListener('resize', () => document.documentElement.style.setProperty('--top', document.querySelector('.top').offsetHeight + 'px'));

  load(); render();
})();
