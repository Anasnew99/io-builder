# IO Builder

A web page for setting up the inputs, outputs and rules of an IoT device. It exports everything as one JSON file for the device firmware.

It is plain HTML, CSS and JavaScript. There is nothing to install or build, and it works offline.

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

## How to use it

1. Download or clone this repository.
2. Open `index.html` in a browser.
3. Choose **Load example** to see a finished setup, or **New** to start from nothing.
4. Choose **Export JSON** when you are done.

Your work is saved in the browser as you go. The preview on the right shows the JSON and lists anything that needs fixing.

**Import** accepts an exported file, a Modbus template configuration, or a list of CAN strings such as `t7DF802010C0000000000` and `Bt2A18@0:01;BMS_Temps`.

### Your own examples

To add examples that stay on your computer, put a file called `examples.local.js` next to `index.html`. Git ignores it, and the page works the same without it.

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

All names, types and hints are in `params.js`.

## Files

| File | Contents |
|---|---|
| `index.html` | The page |
| `app.js` | The screens |
| `core.js` | File format, import, export and checks. It has no screen code, so it also runs in Node |
| `params.js` | The settings of the unit: names, types, hints and checks |
| `style.css` | Styles |

## Status and next plan

The builder works. **The exported rules do not run on a device yet**, because that needs firmware that can read this file.

The next plan is to create a **C library** that:

- loads the exported JSON and refuses a faulty file with a reason
- reads Modbus, CAN and onboard inputs through a few small functions each board provides
- runs the rules, switches the outputs, writes CAN frames and sends telemetry
- uses a fixed amount of memory, so it suits small controllers
- can be reused in different firmware projects

After that it will be tested on real hardware.
