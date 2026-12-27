# Fors Plotter Serie

Plots live numbers from an Arduino or any other board that prints to a serial port. It reads the same output as the Arduino IDE's Serial Plotter, so sketches work as they are.

## Install

Download the file for your computer from [Releases](https://github.com/marcfs31/fors-plotter-serie/releases/latest):

| Computer | File |
| --- | --- |
| Mac with Apple silicon | `mac-arm64.dmg` |
| Mac with Intel | `mac-x64.dmg` |
| Windows | `win-x64.exe` |
| Linux | `linux-x86_64.AppImage` |

The app is not signed with a paid developer certificate, so the first start shows a warning. On macOS, try to open it once, then go to System Settings, Privacy & Security, and press **Open Anyway**. On Windows, press **More info** and then **Run anyway**.

### Inside Arduino IDE 2

The extension shows the same plotter in a tab of the IDE. It works on Windows, macOS and Linux.

1. Download the file ending in `arduino-ide.vsix` from [Releases](https://github.com/marcfs31/fors-plotter-serie/releases/latest) and quit Arduino IDE.
2. Copy the file into the `plugins` folder, and create that folder if it isn't there:
   - Windows: `C:\Users\<your name>\.arduinoIDE\plugins`
   - macOS and Linux: `~/.arduinoIDE/plugins`
3. Start the IDE and press **Fors Plotter** at the bottom right.

The plotter starts on the port chosen in the IDE. Close the IDE's own Serial Monitor and Serial Plotter on Windows, where a port has one user at a time. To update or remove the extension, delete the old file from `plugins`.

## Use

Choose the port, set the speed to match `Serial.begin()`, and press **Connect**. Without a board, press **Try the demo**.

To plot more boards, choose the next port and press **Add source**. Signals then show which source they come from.

**Add calculated signal**, under the signal list, plots a moving average, a moving median, the change per second, a scaled value, or two signals added, subtracted, multiplied or divided. A calculated signal can use another one.

The app is in English, Spanish and Catalan. Change it at the end of the toolbar.

## Build it

Needs [Node.js](https://nodejs.org) 22.12 or later.

```sh
npm ci
npx install-electron
npm run dev     # run it
npm run dist    # build the app for this computer, into dist/
```

## Compared with the Arduino Serial Plotter

| | Arduino IDE 2 | Fors Plotter Serie |
| --- | --- | --- |
| Labelled and unlabelled values | Yes | Yes |
| Show and hide signals | Yes | Yes |
| Stop, run and clear | Yes | Yes, recording continues while paused, and clear can be undone |
| Interpolate | Yes | Yes |
| Values at the pointer | While stopped | Always |
| Send messages, line endings, speed | Yes | Yes |
| Light and dark | Yes | Yes |
| Names from a header line (`temp,hum`) | No | Yes |
| Signals | 8 | 64 |
| Samples on screen | 50 | All, or the last N samples or seconds, up to 1,000,000 kept |
| Zoom and move | No | Yes |
| Fixed vertical scale | No | Yes |
| One panel per signal | No | Yes |
| Minimum, mean, maximum | No | Yes |
| Save CSV and image, reopen recordings | No | Yes |
| Several boards at once | No | Yes |
| Calculated signals | No | Yes |
| Network source | No | Yes |
| Reconnects by itself | No | Yes |

## What a sketch can print

| Line | Result |
| --- | --- |
| `21.5` or `21.5,40` | `Value 1`, `Value 2` |
| `Temp:21.5,Hum:40` or `Temp=21.5 Hum=40` | Named signals |
| `Temp: 21.5 C` | Units are skipped |
| `Temp,Hum` and then `21.5,40` | Names from the first line |
| `{"temp":21.5,"imu":{"x":1}}` | `temp`, `imu.x` |
| `Temp:nan` | A break in the line |
| `# ready` or `Starting…` | Shown in the monitor, not plotted |

## Sharing the port

On macOS and Linux the app never locks the port. It checks about once a second whether another program, such as an Arduino upload, has opened it. If so, the app closes the port, waits until the other program is done and connects again.

Windows gives a port to one program at a time. The IDE extension therefore lets go of the port each time the IDE finishes compiling, and connects again 5 seconds later or once the upload is done. In the separate app, press **Free port** before uploading and **Reconnect** after. The same button is there on macOS and Linux if you want to be certain.

Opening a port restarts some boards, such as the Uno. That comes from the board, and the Arduino IDE does the same.

## Keys and gestures

Drag over the chart to zoom, scroll to zoom, Shift-scroll to move, double-click to go back to live. Space pauses. Drag the borders between panes to resize the chart.

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e   # the real app against pretend boards; on Linux without a screen use xvfb-run
```

- `src/core`: parser, storage and view, without any interface code.
- `src/main`: serial port, network, files.
- `src/renderer`: the window.
- `src/ide`: the Arduino IDE extension, around the same window. `npm run build:ide` packs it into `dist/`, and `npm run test:ide` runs it in the Arduino IDE named by `ARDUINO_IDE`.

To release, set the version in `package.json` and `CHANGELOG.md`, run `npm run notices`, and push an annotated tag such as `v0.2.0`. The release is published once every platform has built.

## Licence

Copyright © 2026 Marc Fors. All rights reserved. The source is published for reference only, see [LICENSE](LICENSE). Third-party software and fonts keep their own licences, listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
