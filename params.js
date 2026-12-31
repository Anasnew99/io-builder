/* IO Builder parameters: the single settings of a unit, such as the MQTT address or the deepsleep times.
 * Everything about them is defined here. The screens, the file format and the checks all follow this list.
 *
 * section  where it is in the file: "connections", "device", "power" or "can"
 * name     its name in that section
 * type     text, digits, int, number, bool, choice, bits, pin, filters or frames. A pin is one of the Onboard I/O tab */
(function (root) {
  'use strict';

  const MQTT = (n, title) => {
    const p = `mqtt${n}_`, l = `MQTT ${n ? n + ' ' : ''}`, g = { section: 'connections', group: title };
    return [
      { ...g, name: p + 'url', label: l + 'URL', type: 'text', hint: 'Address of the MQTT server.' },
      { ...g, name: p + 'port', label: l + 'Port', type: 'int', min: 1, max: 65535, hint: 'Usually 1883, or 8883 with encryption.' },
      { ...g, name: p + 'keep_alive', label: l + 'Keep Alive Time', type: 'int', min: 0, max: 65535, unit: 's', hint: 'The unit contacts the server at least this often, so the connection stays open.' },
      { ...g, name: p + 'client_id', label: l + 'Client ID', type: 'text', imei: true, hint: 'Must be different for every unit. {imei} is replaced by the IMEI of the unit.' },
      { ...g, name: p + 'username', label: l + 'Username', type: 'text', imei: true, hint: '{imei} can be used here too.' },
      { ...g, name: p + 'password', label: l + 'Password', type: 'text', secret: true },
      { ...g, name: p + 'telemetry_topic', label: l + 'Telemetry Topic', type: 'text', imei: true, hint: 'Where the unit sends its readings, for example /track/{imei}/telemetry.' },
      { ...g, name: p + 'response_topic', label: l + 'Response Topic', type: 'text', imei: true, hint: 'Where the unit answers commands, for example /track/{imei}/response.' },
      { ...g, name: p + 'command_topic', label: l + 'Command Topic', type: 'text', imei: true, hint: 'Where the unit listens for commands, for example /track/{imei}/command.' },
      ...(n ? [] : [{ ...g, name: p + 'qos', label: l + 'QoS', type: 'choice', options: [[0, '0 - sent once, not checked'], [1, '1 - arrives at least once'], [2, '2 - arrives exactly once']], hint: 'How sure delivery must be. A higher number uses more data.' }])
    ];
  };

  const CONDITIONS = [[1, 'Input voltage'], [2, 'Motion'], [4, 'Ignition'], [8, 'CAN messages'], [16, 'CAN Filter']];
  const conditions = { type: 'bits', options: CONDITIONS };
  const seconds = { type: 'int', min: 0, unit: 's' };
  const filter = max => ({ type: 'filters', max });

  const E = { section: 'power', group: 'Efficiency mode' }, D = { section: 'power', group: 'Deepsleep mode' };
  const V = { section: 'device', group: 'Device' }, I = { section: 'device', group: 'Ignition' }, M = { section: 'device', group: 'Motion' };
  const S = { section: 'connections', group: 'SIM card' }, C = { section: 'can', group: 'CAN' };

  const PARAMS = [
    { ...S, name: 'sim_apn', label: 'SIM APN Name', type: 'text', hint: 'Access point of the mobile network. The SIM provider gives it.' },
    { ...S, name: 'sim_apn_username', label: 'SIM APN Username', type: 'text', hint: 'Only if the SIM provider gives one.' },
    { ...S, name: 'sim_apn_password', label: 'SIM APN Password', type: 'text', secret: true, hint: 'Only if the SIM provider gives one.' },
    ...MQTT('', 'MQTT'),
    ...MQTT('2', 'Second MQTT connection'),

    { ...C, name: 'enabled', label: 'CAN Enable', type: 'bool', hint: 'Turns the CAN bus of the unit on or off.' },
    { ...C, name: 'immobilize', label: 'CAN Immobilization Commands', type: 'frames', max: 5, hint: 'Sent to stop the vehicle from being driven.' },
    { ...C, name: 'mobilize', label: 'CAN Mobilization Commands', type: 'frames', max: 5, hint: 'Sent to let the vehicle be driven again.' },

    { ...V, name: 'type', label: 'Device Type', type: 'text', hint: 'Model name, written exactly as the firmware knows it.' },
    { ...V, name: 'security_code', label: 'Device Security Code', type: 'digits', secret: true, hint: 'Code for the Bluetooth (BLE) connection. Digits only.' },
    { ...V, name: 'motion_interval', label: 'Motion Interval', type: 'int', min: 0, unit: 'ms', hint: 'Time between two sends while moving.' },
    { ...V, name: 'non_motion_interval', label: 'Non-Motion Interval', type: 'int', min: 0, unit: 'ms', hint: 'Time between two sends while standing still.' },
    { ...V, name: 'ota_retries', label: 'HTTPS OTA Retry Times', type: 'int', min: 0, hint: 'How many times a failed firmware update is tried again.' },
    { ...V, name: 'ota_status_by_https', label: 'OTA Status Update', type: 'bool', options: [[false, 'By MQTT'], [true, 'By HTTPS Post API']], hint: 'How the unit reports the progress of a firmware update.' },

    { ...I, name: 'ignition_source', label: 'Ignition Source', type: 'choice', options: [[0, 'Digital input (DIN)'], [1, 'CAN']], hint: 'What tells the unit that the ignition is on.' },
    { ...I, name: 'ignition_din', label: 'Ignition DIN Source', type: 'pin', from: 'digital_in', only: ['ignition_source', 0], hint: 'The input the ignition wire is connected to. The list comes from the Onboard I/O tab.' },
    { ...I, name: 'ignition_din_threshold', label: 'Ignition DIN Threshold', type: 'number', only: ['ignition_source', 0], hint: 'Above this reading the ignition counts as on.' },
    { ...I, name: 'ignition_can', label: 'Ignition CAN', ...filter(1), only: ['ignition_source', 1], hint: 'The CAN message that says the ignition is on.' },

    { ...M, name: 'motion_source', label: 'Motion Source', type: 'choice', options: [[0, 'Accelerometer'], [1, 'GPS speed'], [2, 'Ignition'], [3, 'CAN']], hint: 'What tells the unit that it is moving.' },
    ...['X', 'Y', 'Z'].map(a => ({ ...M, name: 'motion_threshold_' + a.toLowerCase(), label: `Motion Threshold ${a}`, type: 'number', only: ['motion_source', 0], hint: `Raw accelerometer value for the ${a} direction.` })),
    { ...M, name: 'motion_gps_speed', label: 'Motion GPS Speed', type: 'number', min: 0, unit: 'knots', only: ['motion_source', 1], hint: 'Above this speed the unit counts as moving. 1 knot is 1.85 km/h.' },
    { ...M, name: 'motion_can', label: 'Motion CAN', ...filter(1), only: ['motion_source', 3], hint: 'The CAN message that says the vehicle is moving.' },

    { ...E, name: 'efficiency_enabled', label: 'Efficiency Mode Enable', type: 'bool', hint: 'Lets the unit save power when the vehicle is not used.' },
    { ...E, name: 'efficiency_entry', label: 'Efficiency Entry Conditions', ...conditions, hint: 'What makes the unit go into efficiency mode.' },
    { ...E, name: 'efficiency_cutoff_voltage', label: 'Input Cutoff Voltage', type: 'int', min: 0, unit: 'mV', hint: 'Input voltage used by the condition "Input voltage".' },
    { ...E, name: 'efficiency_non_motion_interval', label: 'Non-Motion Interval', ...seconds, hint: 'How long there must be no motion.' },
    { ...E, name: 'efficiency_ignition_off_interval', label: 'Ignition Off Interval', ...seconds, hint: 'How long the ignition must be off.' },
    { ...E, name: 'efficiency_no_can_interval', label: 'No-CAN Interval', ...seconds, hint: 'How long there must be no CAN messages.' },
    { ...E, name: 'efficiency_can', label: 'CAN Parameter Filter', ...filter(5), hint: 'CAN values used by the condition "CAN Filter".' },
    { ...E, name: 'efficiency_sleep_time', label: 'Sleep Time', ...seconds, hint: 'How long the unit sleeps each time.' },
    { ...E, name: 'efficiency_on_time', label: 'On Time', ...seconds, hint: 'How long it stays awake in between.' },
    { ...E, name: 'efficiency_exit', label: 'Efficiency Mode Exit Conditions', ...conditions, hint: 'What makes the unit leave efficiency mode.' },
    { ...E, name: 'efficiency_data_log', label: 'Data Log Enable', type: 'bool', hint: 'Keeps storing data during efficiency mode.' },

    { ...D, name: 'deepsleep_enabled', label: 'Deepsleep Enable', type: 'bool', hint: 'Lets the unit switch almost everything off to save the battery.' },
    { ...D, name: 'deepsleep_entry', label: 'Deepsleep Entry Conditions', ...conditions, hint: 'What makes the unit go into deepsleep.' },
    { ...D, name: 'deepsleep_cutoff_voltage', label: 'Input Cutoff Voltage', type: 'int', min: 0, unit: 'mV', hint: 'Decides which of the two deepsleep times below is used.' },
    { ...D, name: 'deepsleep_time_above_cutoff', label: 'Above Cutoff Voltage Deepsleep Time', ...seconds, hint: 'Sleep time while the voltage is above the cutoff. Usually the shorter one.' },
    { ...D, name: 'deepsleep_time_below_cutoff', label: 'Below Cutoff Voltage Deepsleep Time', ...seconds, hint: 'Sleep time while the voltage is below the cutoff. Usually the longer one.' },
    { ...D, name: 'deepsleep_non_motion_interval', label: 'Non-Motion Interval', ...seconds, hint: 'How long there must be no motion.' },
    { ...D, name: 'deepsleep_ignition_interval', label: 'Ignition Interval', ...seconds, hint: 'How long the ignition must be off.' },
    { ...D, name: 'deepsleep_no_can_interval', label: 'No CAN Message Interval', ...seconds, hint: 'How long there must be no CAN messages.' },
    { ...D, name: 'deepsleep_can', label: 'CAN Parameter Filter', ...filter(5), hint: 'CAN values used by the condition "CAN Filter".' },
    { ...D, name: 'deepsleep_sleep_time', label: 'Sleep Time', ...seconds, hint: 'How long the unit sleeps each time.' },
    { ...D, name: 'deepsleep_check_interval', label: 'Check Interval', ...seconds, hint: 'How often the unit wakes up shortly to check the wakeup conditions.' },
    { ...D, name: 'deepsleep_check_on_time', label: 'Check On Time', ...seconds, hint: 'How long such a check takes.' },
    { ...D, name: 'deepsleep_on_time', label: 'On Time', ...seconds, hint: 'How long the unit stays awake after sleeping.' },
    { ...D, name: 'deepsleep_wakeup', label: 'Deepsleep Wakeup/Exit Conditions', ...conditions, hint: 'What makes the unit leave deepsleep.' }
  ];

  // How a CAN Filter compares its value. The last two use both thresholds.
  const COMPARE = [['==', '='], ['!=', '≠'], ['>', '>'], ['>=', '≥'], ['<', '<'], ['<=', '≤'], ['between', 'between'], ['outside', 'outside']];
  const twoThresholds = f => f.compare === 'between' || f.compare === 'outside';
  const newFilter = () => ({ can_id: '', filter: 'FFFFFFFFFFFFFFFF', byte_order: 'big', shift: 0, resolution: 1, offset: 0, abs: false, compare: '>', threshold1: 0 });
  const newFrame = () => ({ can_id: '', data: '', repeat: false });

  const SECTIONS = ['connections', 'can', 'device', 'power'];
  const empty = () => Object.fromEntries(SECTIONS.map(s => [s, {}]));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const isNum = v => typeof v === 'number' && Number.isFinite(v);

  /* What is wrong with a value, as texts that can be shown. */
  function problems(d, v) {
    const n = d.group === d.label ? d.label : `${d.group}, ${d.label}`, out = [], say = t => out.push(`${n}: ${t}`);
    const range = `${'min' in d ? d.min : ''}${'max' in d ? ` to ${d.max}` : ' or more'}`;
    const canId = (x, at) => { if (!/^([0-7][0-9A-F]{2}|[01][0-9A-F]{7})$/.test(x.can_id)) say(`${at}: enter a CAN ID, 000 to 7FF or 00000000 to 1FFFFFFF.`); };
    if (d.type === 'text') {
      if (typeof v !== 'string') say('must be text.');
      else if (/[{}]/.test(d.imei ? v.replace(/\{imei\}/g, '') : v)) say(d.imei ? 'only {imei} can be used in { }.' : '{ and } cannot be used here.');
    } else if (d.type === 'digits') { if (typeof v !== 'string' || !/^\d+$/.test(v)) say('use digits only.'); }
    else if (d.type === 'pin') { if (typeof v !== 'string') say('must be the pin of an input, as text.'); }
    else if (d.type === 'bool') { if (typeof v !== 'boolean') say('must be true or false.'); }
    else if (d.type === 'choice') { if (!d.options.some(o => o[0] === v)) say(`${JSON.stringify(v)} is not one of the choices.`); }
    else if (d.type === 'bits') { const all = d.options.reduce((s, o) => s + o[0], 0); if (!Number.isInteger(v) || v < 0 || v > all) say(`must be a whole number, 0 to ${all}.`); }
    else if (d.type === 'int' || d.type === 'number') {
      if (!isNum(v) || (d.type === 'int' && !Number.isInteger(v))) say(d.type === 'int' ? 'must be a whole number.' : 'must be a number.');
      else if (('min' in d && v < d.min) || ('max' in d && v > d.max)) say(`must be ${range}.`);
    } else if (!Array.isArray(v) || v.some(x => !isObj(x))) say('must be a list.');
    else {
      if (v.length > d.max) say(`has ${v.length} entries. There is room for ${d.max}.`);
      v.forEach((x, i) => {
        const at = `line ${i + 1}`;
        canId(x, at);
        if (d.type === 'frames') {
          if (typeof x.data !== 'string' || !/^([0-9A-F]{2}){0,8}$/.test(x.data)) say(`${at}: the data must be 0 to 8 bytes, two hex digits each.`);
          if (typeof x.repeat !== 'boolean') say(`${at}: "repeat" must be true or false.`);
          if (x.repeat && !(Number.isInteger(x.repeat_ms) && x.repeat_ms > 0)) say(`${at}: enter the repeat time, a whole number above 0.`);
          return;
        }
        if (typeof x.filter !== 'string' || !/^[0-9A-F]{1,16}$/.test(x.filter)) say(`${at}: Filter must be 1 to 16 hex digits.`);
        if (!['big', 'little'].includes(x.byte_order)) say(`${at}: choose the byte order.`);
        if (!Number.isInteger(x.shift) || Math.abs(x.shift) > 63) say(`${at}: the shift must be a whole number, -63 to 63.`);
        if (!isNum(x.resolution) || x.resolution === 0) say(`${at}: the resolution cannot be 0.`);
        if (!isNum(x.offset)) say(`${at}: the offset must be a number.`);
        if (typeof x.abs !== 'boolean') say(`${at}: "abs" must be true or false.`);
        if (!COMPARE.some(c => c[0] === x.compare)) say(`${at}: choose how to compare.`);
        if (!isNum(x.threshold1)) say(`${at}: enter Threshold 1.`);
        if (twoThresholds(x)) { if (!isNum(x.threshold2)) say(`${at}: enter Threshold 2.`); else if (isNum(x.threshold1) && x.threshold2 < x.threshold1) say(`${at}: Threshold 2 must not be below Threshold 1.`); }
      });
    }
    return out;
  }

  /* Filled in, but the chosen source does not use it. */
  const unused = (d, values) => !!d.only && values[d.name] !== undefined && values[d.only[0]] !== undefined && values[d.only[0]] !== d.only[1];
  /* Shown in the form: when its source is chosen, and as long as it holds a value, so nothing is exported unseen. */
  const visible = (d, values) => !d.only || values[d.only[0]] === d.only[1] || values[d.name] !== undefined;

  const api = { PARAMS, SECTIONS, COMPARE, twoThresholds, newFilter, newFrame, empty, problems, unused, visible };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IOB_PARAMS = api;
})(this);
