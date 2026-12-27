# Changelog

This project follows [Semantic Versioning](https://semver.org).

## [0.3.0] - 2026-12-27

### Added

- Extension for Arduino IDE 2: the same plotter in a tab of the IDE. It starts on the port chosen in the IDE, and lets go of the port by itself while the IDE uploads, on Windows too.

### Changed

- The monitor starts closed where there is little height, so the chart has room.

## [0.2.0] - 2026-12-27

### Added

- English, Spanish and Catalan, chosen from the system language and changeable in the toolbar.
- Several sources at once, each with its own state, speed and controls. One board leaving does not interrupt the others.
- Calculated signals: moving average, moving median, change per second, scale and offset, and two signals combined. They also cover data already received.
- Monitor filter by source, and a choice of which board to send to.
- macOS builds for Intel as well as Apple silicon.

### Changed

- Disconnect, speed and **Free port** moved to a strip with one entry per source.

## [0.1.0] - 2026-12-27

### Added

- Live chart of serial, network, demo and file sources, compatible with the Arduino Serial Plotter protocol.
- Chart that fits all received data by default, with a selectable range, zoom, pan, pause, fixed scale, interpolation and one panel per signal.
- Resizable chart, signal list and monitor.
- Port sharing: steps aside when another program opens the port, and reconnects when a board returns.
- Monitor with sending, line endings and times.
- CSV and image export, and reopening of recordings.
- Light and dark themes in the Fors Corp brand.
