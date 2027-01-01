# IO Builder

Sets up the inputs, outputs, rules and settings of an IoT device, as one JSON config for the device firmware.

It is made with React and Material UI, and can be used in two ways:

- as a **React component** in your own project
- as a **page of its own**, which also works offline

## Use it in a React project

```bash
npm install react-io-builder
```

Your project needs React 18 or 19 and Material UI 6 or 7.

```jsx
import { useState } from "react";
import { IoBuilder } from "react-io-builder";

function Setup() {
  const [config, setConfig] = useState({});
  return <IoBuilder value={config} onChange={setConfig} />;
}
```

It fills the width it is given and takes the colours of your Material UI theme. It saves nothing itself: you get the config and decide what to do with it.

| Prop | Meaning |
|---|---|
| `value` | The config, the same object as an exported file. Any part may be missing |
| `onChange(config, { unsaved })` | Called after every change. `unsaved` lists forms that are open with changes that are not in the config yet: `"CAN message"`, `"rule"`, both or none |
| `defaultTab` | The tab to open on: `connections`, `device`, `modbus`, `can`, `board`, `rules` or `power` |

The config contains the real passwords.

Also exported:

| Function | Result |
|---|---|
| `checkConfig(config)` | What is wrong: a list of `{ level, tab, text }`. `level` is `"error"` or `"warning"` |
| `summarizeConfig(config)` | One short line per tab, for example `{ rules: "3 rules, 1 disabled" }` |
| `normalizeConfig(config)` | The config as the builder would write it, so two can be compared |
| `TABS`, `PARAMS` | The tabs, and all settings with their names, types and hints |

## What it does

| Tab | What you set up |
|---|---|
| **Connections** | SIM card (APN) and up to two MQTT servers |
| **Device** | Sending intervals, firmware updates, and how the unit knows about ignition and motion |
| **Modbus** | Devices, templates and value names: coils, input status, holding registers and input registers |
| **CAN** | Query Frames (messages that ask for data), Broadcast Filters (messages to keep, and the values inside them) and Write Frames (commands a rule can send) |
| **Onboard I/O** | The unit's own pins: digital, analog and 1-wire inputs, and digital outputs |
| **Rules** | When an input meets a condition, do something |
| **Power** | Efficiency mode and deepsleep mode |

The CAN tab also has the CAN on/off setting and the immobilizer commands.

### Telemetry

Tick **Telemetry** on a Modbus device, or **Send to telemetry** on a CAN Broadcast Filter, to send its values to the cloud. Each has its own interval, 1 to 86400 seconds. A rule can also send telemetry at any moment.

### Enabled and disabled

Every Modbus device and every Query Frame, Broadcast Filter and Write Frame has an **Enabled** tick box. Disabling keeps the setup but stops the unit from using it.

Disabling something that a rule uses disables the rule too, after asking. The rule can be enabled again only when everything it uses is enabled. It does not come back by itself.

### Settings of the unit

The fields in Connections, Device and Power can stay empty. Only what is filled in is exported, so the unit keeps its own value for the rest.

- `{imei}` in a client ID, username or topic stands for the IMEI of the unit, so one setup can be used for many units. Whatever sends the setup to the unit has to replace it.
- Passwords are dots on the screen, but **the exported file contains the real ones**, because the unit needs them. The browser forgets them when the tab is closed.

### Rules

A rule has one or more conditions and one or more actions. Each condition has its own time in seconds. For example:

- A door is open for 60 seconds: turn on the hooter.
- A door opens more than 5 times in 60 seconds: turn on the hooter.
- The average temperature over 3600 seconds, from at least 10 readings, is above 78: send telemetry.

What a condition can look at depends on the type of value. Current value looks at the latest reading only, with no aggregation. The others work on the readings of a time you choose, except Seconds ON and Seconds OFF, which count without a break.

| Type | Functions |
|---|---|
| ON/OFF | Current value, Times turned ON, Times turned OFF, Seconds ON, Seconds OFF, Times changed |
| Number | Current value, Average, Minimum, Maximum, Sum |
| Text | Current value, Times changed, Times equal to |

Text can be compared with =, ≠, contains, does not contain, starts with, ends with, is empty and is not empty.

A rule can write a Modbus coil or register, switch an onboard output, write a CAN frame, or send telemetry.

## Use it as a page

```bash
npm install
npm run dev
```

Open http://localhost:8090. Choose **Load example** to see a finished setup, or **New** to start from nothing. Choose **Export JSON** when you are done.

`npm run build:app` makes one file, `app/index.html`. It opens with a double-click, needs no server and works offline.

Your work is saved in the browser as you go. **Preview JSON** shows the file and lists anything that needs fixing.

**Import** accepts an exported file, a Modbus template configuration, or a list of CAN strings such as `t7DF802010C0000000000` and `Bt2A18@0:01;BMS_Temps`.

### Your own examples

To add examples that stay on your computer, put a file called `examples.local.js` next to `index.html` (for the one-file version, next to `app/index.html`). Git ignores it, it is never part of a build, and the page works the same without it.

```js
window.IOB_LOCAL = {
  examples: [{
    id: 'my-site',
    label: 'My site',
    file: { /* paste an exported JSON file here */ }
  }]
};
```

The first one opens when nothing is saved in the browser yet. It is a script and not a `.json` file, because a page opened by double-click is not allowed to read a `.json` file.

## The JSON file

```json
{
  "schema": 1,
  "name": "Site name",
  "modbus": { "keys": {}, "templates": {}, "devices": [] },
  "can": { "baud": 250, "query_ms": 1000, "query": [], "broadcast": [], "signals": [], "write": [] },
  "board": {
    "digital_in": [{ "pin": "DIN1", "name": "door" }],
    "analog_in": [],
    "one_wire_in": [],
    "digital_out": [{ "pin": "DOUT1", "name": "hooter" }]
  },
  "rules": [
    {
      "id": 1,
      "name": "Door open too long",
      "match": "all",
      "when": [{ "src": "board", "pin": "DIN1", "op": "==", "value": 1, "for_s": 60 }],
      "then": [{ "do": "set", "src": "board", "pin": "DOUT1", "value": 1, "back": 0 }]
    }
  ]
}
```

`back` is the value the output returns to when the rule ends.

Devices, CAN messages and rules are enabled unless the file says otherwise:

- A disabled Modbus device, Write Frame or rule has `"on": false`.
- Disabled Query Frames and Broadcast Filters are not in `query` and `broadcast`. They are in `"disabled": { "query": [], "broadcast": [] }` inside `can`, with their names, values and telemetry, so firmware never uses them by accident. A disabled rule may point at a value in there.

Telemetry is off unless the file says otherwise:

- A Modbus device that is sent has `"telemetry": { "every_s": 60 }`.
- CAN has a list, `"telemetry": [{ "from": "BMS_Temps", "every_s": 60 }]`, inside `can`. `from` is the tag of the Broadcast Filter.

Settings of the unit are in `connections`, `device`, `power` and `can`, each under its own name. Parts without any setting are left out:

```json
{
  "connections": { "mqtt_url": "mqtt.example.com", "mqtt_port": 1883, "mqtt_command_topic": "/track/{imei}/command" },
  "device": { "motion_interval": 10000, "motion_source": 1, "motion_gps_speed": 4 },
  "power": { "efficiency_enabled": true, "efficiency_exit": 12 }
}
```

All names, types and hints are in `src/core/params.js`.

## Files

| File | Contents |
|---|---|
| `src/index.js` | What the package exports |
| `src/IoBuilder.jsx` | The component |
| `src/components/` | The tabs, the preview and the shared fields |
| `src/core/` | File format, import, export, checks and settings. No screen code, so it also runs in Node |
| `src/app/` | The page of its own: site name, examples, export, and saving in the browser |

## Publish a new version

1. Raise `version` in `package.json`.
2. Run `npm publish`. It builds the package first. Only `dist/` and this README are published.

## Status and next plan

The builder works. **The exported rules do not run on a device yet**, because that needs firmware that can read this file.

The next plan is to create a **C library** that:

- loads the exported JSON and refuses a faulty file with a reason
- reads Modbus, CAN and onboard inputs through a few small functions each board provides
- runs the rules, switches the outputs, writes CAN frames and sends telemetry
- uses a fixed amount of memory, so it suits small controllers
- can be reused in different firmware projects

After that it will be tested on real hardware.
