# ArduinoSim Droid (React + TypeScript Web IDE)

An all-in-one browser-based electronics & embedded development studio combining a multi-file C++ / MicroPython code editor, client-side compiler & VM, interactive 2D/3D breadboard electronics simulator, virtual Wi-Fi/MQTT/BLE protocol simulator, oscilloscope & logic analyzer, and real hardware flashing via Web Serial & `arduino-cli` bridge.

## Implemented Features

- **Code Editor & Compiler**: Multi-file tabs (`.ino`, `.cpp`, `.h`, `.py`), syntax highlighting, autocomplete, error gutter, find/replace, undo/redo, code folding, auto-save, `.zip` project import/export, and client-side C++ AST + MicroPython compilers with Flash/SRAM budget diagnostics.
- **2D & 3D Breadboard Simulator**: 23 boards (Arduino Uno/Mega/Nano, ESP32/S2/S3/C3, ESP8266, RP2040/Pico, STM32), 35+ built-in components + custom JSON/SVG plugin builder, drag-and-drop breadboard hole snapping, Bezier wiring, 3D ISO/TOP/SIDE/BOARD views, and Code-to-Circuit auto-sync.
- **Electrical & Netlist Engine**: Union-Find netlist solver with digital, analog, PWM, and DAC propagation, per-net voltage/current estimation, and short-circuit / pin-conflict / open-circuit diagnostics.
- **Testing Tools**: Simulation-driven Virtual Oscilloscope, Multi-channel Digital Logic Analyzer, live Voltage/Current/PWM Meter, and Serial Monitor & Plotter.
- **Virtual Wi-Fi & Bluetooth Simulator**: Clearly labeled protocol simulation (not physical RF) supporting virtual `WiFi` STA/AP, `HTTPClient`, `PubSubClient` (MQTT), `BluetoothSerial`, `BLEDevice`, and manual RX packet injection.
- **Real Hardware Flashing**: Browser-native Web Serial (`STK500v1` AVR, `SLIP` ESP32/ESP8266, Flash/SRAM readout, `.hex`/`.bin`/`.uf2` export) plus optional local `arduino_bridge.py` (`arduino-cli`) integration.
- **Themes & Languages**: Dark, Light, and Black-Red-White (`BLACK_RED`) themes with Bahasa Melayu and English UI support.

## Development

```bash
npm install
npm run dev       # Starts Vite on http://localhost:3000
npm run lint      # Runs tsc --noEmit
npm run build     # Builds production bundle into dist/
```

## Platform Scope

This repository is the React + TypeScript web application. Native Android `.apk` packaging, Windows `.exe` installers, and bundled local Ollama AI runtimes require native desktop/mobile build toolchains outside a web runtime.
