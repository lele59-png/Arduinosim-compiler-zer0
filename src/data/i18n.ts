import type { LanguageCode } from '../types/models';

export interface TranslationDictionary {
  appName: string;
  navEditor: string;
  navSimulator: string;
  navSerial: string;
  navBoards: string;
  navLibraries: string;
  navSketches: string;
  navPlugins: string;
  navTeaching: string;
  navSettings: string;
  verify: string;
  runSim: string;
  stopSim: string;
  pauseSim: string;
  stepSim: string;
  resetSim: string;
  uploadUsb: string;
  uploadBoard: string;
  fullscreenLandscape: string;
  save: string;
  saveAs: string;
  newSketch: string;
  exportZip: string;
  importZip: string;
  addFile: string;
  findReplace: string;
  undo: string;
  redo: string;
  clear: string;
  send: string;
  close: string;
  apply: string;
  install: string;
  remove: string;
  update: string;
  addComponent: string;
  deleteWire: string;
  fitView: string;
  findPlaceholder: string;
  replacePlaceholder: string;
  replaceOne: string;
  replaceAll: string;
  autoSaved: string;
  unsaved: string;
  lineLabel: string;
  colLabel: string;
  foldBlock: string;
  unfoldBlock: string;
  newFilePrompt: string;
  cannotDeleteMain: string;
  autocompleteHint: string;
  compiling: string;
  compileSuccess: string;
  compileFailed: string;
  flashUsage: string;
  sramUsage: string;
  errorAtLine: string;
  missingLibraryHint: string;
  installSuggested: string;
  noErrors: string;
  usbConnected: string;
  usbNotSupported: string;
  usbUploading: string;
  usbUploadDone: string;
  boardsTitle: string;
  boardsSubtitle: string;
  boardSelected: string;
  selectBoard: string;
  mcu: string;
  clock: string;
  flash: string;
  sram: string;
  voltage: string;
  digitalPins: string;
  analogPins: string;
  pwmPins: string;
  jsonSpec: string;
  switchNote: string;
  libsTitle: string;
  libsSubtitle: string;
  libsSearchPlaceholder: string;
  filterAll: string;
  filterSimulated: string;
  filterStub: string;
  filterUnsupported: string;
  detectedIncludes: string;
  uploadZip: string;
  zipInstalled: string;
  zipInvalid: string;
  statusSimulated: string;
  statusStub: string;
  statusUnsupported: string;
  installed: string;
  notInstalled: string;
  sketchesTitle: string;
  sketchesSubtitle: string;
  examples: string;
  recent: string;
  sketchName: string;
  loadExample: string;
  openRecent: string;
  emptyRecent: string;
  newSketchName: string;
  create: string;
  simSpeed: string;
  wireColor: string;
  wireHint: string;
  wiringActive: string;
  cancelWire: string;
  paletteTitle: string;
  inspectorTitle: string;
  selectHint: string;
  netLabel: string;
  voltageLabel: string;
  currentLabel: string;
  shortCircuitWarning: string;
  componentValue: string;
  distanceCm: string;
  temperatureC: string;
  humidityPct: string;
  lightLux: string;
  potentiometerPct: string;
  tapRfid: string;
  triggerPir: string;
  pressButton: string;
  toggleSwitch: string;
  irRemote: string;
  keypadLabel: string;
  removeComponent: string;
  rotateComponent: string;
  clearWires: string;
  zoomLabel: string;
  breadboardNote: string;
  serialMonitor: string;
  serialPlotter: string;
  oscilloscopeTitle: string;
  wirelessTitle: string;
  baudRate: string;
  lineEnding: string;
  autoScroll: string;
  timestamp: string;
  inputPlaceholder: string;
  emptyMonitor: string;
  emptyPlotter: string;
  usbPort: string;
  pluginsTitle: string;
  pluginsSubtitle: string;
  componentId: string;
  componentName: string;
  modelType: string;
  jsonLabel: string;
  svgLabel: string;
  registerPlugin: string;
  pluginAdded: string;
  pluginError: string;
  settingsTitle: string;
  language: string;
  theme: string;
  dark: string;
  light: string;
  blackRed: string;
  fontSize: string;
  layoutMode: string;
  autoLayoutMode: string;
  tabletMode: string;
  phoneMode: string;
  buzzerSound: string;
  tactileSound: string;
  archTitle: string;
  archSummary: string;
}

export const MS_DICTIONARY: TranslationDictionary = {
  appName: 'MicroControlSim',
  navEditor: 'Editor',
  navSimulator: 'Simulator',
  navSerial: 'Serial',
  navBoards: 'Board',
  navLibraries: 'Library',
  navSketches: 'Projek',
  navPlugins: 'Plugin',
  navTeaching: 'Panduan',
  navSettings: 'Tetapan',
  verify: 'Semak',
  runSim: 'Jalankan',
  stopSim: 'Henti',
  pauseSim: 'Jeda',
  stepSim: 'Langkah',
  resetSim: 'Set Semula',
  uploadUsb: 'Muat Naik USB',
  uploadBoard: 'Board Sebenar',
  fullscreenLandscape: 'Skrin Penuh',
  save: 'Simpan',
  saveAs: 'Simpan Sebagai',
  newSketch: 'Projek Baharu',
  exportZip: 'Eksport .ZIP',
  importZip: 'Import .ZIP',
  addFile: '+ Fail',
  findReplace: 'Cari & Ganti',
  undo: 'Buat Asal',
  redo: 'Buat Semula',
  clear: 'Kosongkan',
  send: 'Hantar',
  close: 'Tutup',
  apply: 'Guna',
  install: 'Pasang',
  remove: 'Buang',
  update: 'Kemas Kini',
  addComponent: 'Komponen',
  deleteWire: 'Padam Wayar',
  fitView: 'Muat Paparan',
  findPlaceholder: 'Cari dalam kod...',
  replacePlaceholder: 'Ganti dengan...',
  replaceOne: 'Ganti',
  replaceAll: 'Semua',
  autoSaved: 'Disimpan auto',
  unsaved: 'Belum disimpan',
  lineLabel: 'Baris',
  colLabel: 'Lajur',
  foldBlock: 'Lipat blok',
  unfoldBlock: 'Buka blok',
  newFilePrompt: 'Nama fail baharu (cth: main2.ino, sensor.h, utils.cpp atau main.py):',
  cannotDeleteMain: 'Fail utama tidak boleh dipadam.',
  autocompleteHint: 'Cadangan Arduino',
  compiling: 'Menyemak sintaks & menyusun AST...',
  compileSuccess: 'Selesai disusun tanpa ralat.',
  compileFailed: 'Kompilasi gagal — semak ralat di bawah.',
  flashUsage: 'Memori Program (Flash)',
  sramUsage: 'Pemboleh Ubah Global (SRAM)',
  errorAtLine: 'Ralat pada baris',
  missingLibraryHint: 'Header tidak ditemui dalam library yang dipasang.',
  installSuggested: 'Pasang',
  noErrors: 'Tiada ralat atau amaran. Sedia untuk simulasi atau muat naik.',
  usbConnected: 'Peranti USB Serial disambung',
  usbNotSupported: 'Pelayar tidak menyokong Web Serial API — guna Chrome/Edge desktop.',
  usbUploading: 'Menyediakan sambungan USB...',
  usbUploadDone: 'Hantaran selesai.',
  boardsTitle: 'Pengurus Board',
  boardsSubtitle: 'Pilih board sasaran untuk kompilasi, had memori, dan pinout simulator.',
  boardSelected: 'Board Aktif',
  selectBoard: 'Pilih Board',
  mcu: 'Mikropengawal',
  clock: 'Kelajuan Jam',
  flash: 'Flash',
  sram: 'SRAM',
  voltage: 'Voltan Logik',
  digitalPins: 'Pin Digital',
  analogPins: 'Pin Analog',
  pwmPins: 'Pin PWM',
  jsonSpec: 'Definisi JSON Board',
  switchNote: 'Tukar board mengemas kini susun atur pin simulator serta bajet Flash/SRAM secara automatik.',
  libsTitle: 'Pengurus Library',
  libsSubtitle: 'Pasang, kemas kini, atau import fail .zip library Arduino. Header #include dikesan automatik.',
  libsSearchPlaceholder: 'Cari library atau fail header (cth: Servo.h)...',
  filterAll: 'Semua',
  filterSimulated: 'Disimulasi',
  filterStub: 'Kompilasi Sahaja',
  filterUnsupported: 'Tidak Disokong',
  detectedIncludes: 'Dikesan dalam kod',
  uploadZip: 'Muat Naik Library (.zip)',
  zipInstalled: 'Library .zip berjaya dipasang.',
  zipInvalid: 'Fail .zip tidak sah atau tiada header .h/.cpp.',
  statusSimulated: 'Disimulasi Penuh',
  statusStub: 'Stub / Kompilasi',
  statusUnsupported: 'Perkakasan Sahaja',
  installed: 'Dipasang',
  notInstalled: 'Belum Dipasang',
  sketchesTitle: 'Projek & Contoh',
  sketchesSubtitle: 'Muatkan contoh litar sedia ada, buka projek terdahulu, import ZIP atau cipta projek baharu.',
  examples: 'Contoh Sedia Ada',
  recent: 'Projek Terdahulu',
  sketchName: 'Nama Projek',
  loadExample: 'Buka Contoh',
  openRecent: 'Buka Projek',
  emptyRecent: 'Belum ada projek disimpan.',
  newSketchName: 'Projek_Baharu',
  create: 'Cipta',
  simSpeed: 'Kelajuan',
  wireColor: 'Warna Wayar',
  wireHint: 'Ketik dua pin untuk sambung wayar, seret komponen ke lubang breadboard, atau cubit untuk zum.',
  wiringActive: 'Pilih pin kedua untuk melengkapkan wayar daripada',
  cancelWire: 'Batal Wayar',
  paletteTitle: 'Palet Komponen',
  inspectorTitle: 'Pemeriksa Litar',
  selectHint: 'Ketik komponen atau wayar pada breadboard untuk ubah nilai atau padam.',
  netLabel: 'Nod Net',
  voltageLabel: 'Voltan',
  currentLabel: 'Anggaran Arus',
  shortCircuitWarning: 'Amaran Litar Pintas: VCC dan GND bersambung terus! Periksa wayar merah/hitam.',
  componentValue: 'Nilai Komponen',
  distanceCm: 'Jarak Halangan (cm)',
  temperatureC: 'Suhu (°C)',
  humidityPct: 'Kelembapan (%)',
  lightLux: 'Keamatan Cahaya (%)',
  potentiometerPct: 'Putaran Tombol (%)',
  tapRfid: 'Sentuh Kad RFID',
  triggerPir: 'Cetus Gerakan PIR',
  pressButton: 'Tekan Butang',
  toggleSwitch: 'Tukar Suis',
  irRemote: 'Alat Kawalan IR',
  keypadLabel: 'Pad Kekunci 4x4',
  removeComponent: 'Buang Komponen',
  rotateComponent: 'Putar 90°',
  clearWires: 'Padam Semua Wayar',
  zoomLabel: 'Zum',
  breadboardNote: 'Jalur + / − bersambung melintang; baris A–E dan F–J bersambung menegak setiap lajur.',
  serialMonitor: 'Serial Monitor',
  serialPlotter: 'Serial Plotter',
  oscilloscopeTitle: 'Osiloskop & Logik',
  wirelessTitle: 'Simulasi Wi-Fi & BLE',
  baudRate: 'Baud',
  lineEnding: 'Akhiran Baris',
  autoScroll: 'Skrol Auto',
  timestamp: 'Masa',
  inputPlaceholder: 'Taip data untuk Serial.read()...',
  emptyMonitor: 'Tiada output Serial lagi. Jalankan simulasi untuk melihat bacaan.',
  emptyPlotter: 'Hantar nombor melalui Serial.println(nilai) untuk melukis graf gelombang.',
  usbPort: 'USB Serial',
  pluginsTitle: 'Plugin Komponen Tersuai',
  pluginsSubtitle: 'Daftar komponen baharu menggunakan JSON pinout dan bentuk SVG tanpa ubah kod teras.',
  componentId: 'ID Komponen',
  componentName: 'Nama Komponen',
  modelType: 'Model Tingkah Laku',
  jsonLabel: 'Definisi JSON Komponen',
  svgLabel: 'Kod SVG Grafik (Dalam ViewBox Komponen)',
  registerPlugin: 'Daftar Komponen ke Palet',
  pluginAdded: 'Komponen plugin berjaya ditambah ke palet simulator!',
  pluginError: 'JSON definisi tidak sah:',
  settingsTitle: 'Tetapan & Maklumat',
  language: 'Bahasa Antara Muka',
  theme: 'Tema Paparan',
  dark: 'Gelap (Hitam & Merah)',
  light: 'Cerah (Putih & Hijau)',
  blackRed: 'Hitam & Merah',
  fontSize: 'Saiz Fon Kod',
  layoutMode: 'Mod Susun Atur',
  autoLayoutMode: 'Auto (Orientasi)',
  tabletMode: 'Landskap (Kiri/Kanan)',
  phoneMode: 'Potret (Atas/Bawah)',
  buzzerSound: 'Bunyi Buzzer Audio Sebenar',
  tactileSound: 'Kesan Bunyi Taktil (Compile, Ralat, Klik & Serial)',
  archTitle: 'Seni Bina & Ketelusan Enjin',
  archSummary:
    'IDE web ini menjalankan pengkompil lexer/AST C++ & MicroPython, enjin VM Arduino masa nyata (analogWrite, Serial, Wire, Servo, LCD, OLED, DHT, WiFi/MQTT/BLE maya), penyelesai netlist Union-Find, dan Web Serial / arduino-cli bridge terus di pelayar anda.',
};

export const EN_DICTIONARY: TranslationDictionary = {
  appName: 'MicroControlSim',
  navEditor: 'Editor',
  navSimulator: 'Simulator',
  navSerial: 'Serial',
  navBoards: 'Boards',
  navLibraries: 'Libraries',
  navSketches: 'Sketches',
  navPlugins: 'Plugins',
  navTeaching: 'Guide',
  navSettings: 'Settings',
  verify: 'Verify',
  runSim: 'Run',
  stopSim: 'Stop',
  pauseSim: 'Pause',
  stepSim: 'Step',
  resetSim: 'Reset',
  uploadUsb: 'USB Upload',
  uploadBoard: 'Real Board',
  fullscreenLandscape: 'Fullscreen',
  save: 'Save',
  saveAs: 'Save As',
  newSketch: 'New Sketch',
  exportZip: 'Export .ZIP',
  importZip: 'Import .ZIP',
  addFile: '+ File',
  findReplace: 'Find & Replace',
  undo: 'Undo',
  redo: 'Redo',
  clear: 'Clear',
  send: 'Send',
  close: 'Close',
  apply: 'Apply',
  install: 'Install',
  remove: 'Remove',
  update: 'Update',
  addComponent: 'Components',
  deleteWire: 'Delete Wire',
  fitView: 'Fit View',
  findPlaceholder: 'Find in code...',
  replacePlaceholder: 'Replace with...',
  replaceOne: 'Replace',
  replaceAll: 'All',
  autoSaved: 'Auto-saved',
  unsaved: 'Unsaved changes',
  lineLabel: 'Ln',
  colLabel: 'Col',
  foldBlock: 'Fold block',
  unfoldBlock: 'Unfold block',
  newFilePrompt: 'New file name (e.g. main2.ino, sensor.h, utils.cpp, or main.py):',
  cannotDeleteMain: 'Primary sketch file cannot be deleted.',
  autocompleteHint: 'Arduino Suggestions',
  compiling: 'Parsing C++ / MicroPython syntax & building AST...',
  compileSuccess: 'Done compiling with zero errors.',
  compileFailed: 'Compilation failed — inspect diagnostics below.',
  flashUsage: 'Program Storage (Flash)',
  sramUsage: 'Global Variables (SRAM)',
  errorAtLine: 'Error at line',
  missingLibraryHint: 'Header not found in installed libraries.',
  installSuggested: 'Install',
  noErrors: 'No errors or warnings. Ready for simulator or hardware upload.',
  usbConnected: 'USB Serial device connected',
  usbNotSupported: 'Web Serial unsupported in this browser — use desktop Chrome/Edge.',
  usbUploading: 'Preparing USB link...',
  usbUploadDone: 'Transfer finished.',
  boardsTitle: 'Board Manager',
  boardsSubtitle: 'Select the target board for compiler diagnostics, memory budgets, and simulator pinouts.',
  boardSelected: 'Active Board',
  selectBoard: 'Select Board',
  mcu: 'Microcontroller',
  clock: 'Clock Speed',
  flash: 'Flash',
  sram: 'SRAM',
  voltage: 'Logic Voltage',
  digitalPins: 'Digital Pins',
  analogPins: 'Analog Pins',
  pwmPins: 'PWM Pins',
  jsonSpec: 'Board JSON Specification',
  switchNote: 'Switching boards updates simulator pin headers and Flash/SRAM limits automatically.',
  libsTitle: 'Library Manager',
  libsSubtitle: 'Install, update, or upload .zip Arduino libraries. Code #include directives are auto-checked.',
  libsSearchPlaceholder: 'Search libraries or headers (e.g. Servo.h)...',
  filterAll: 'All',
  filterSimulated: 'Simulated',
  filterStub: 'Compile Only',
  filterUnsupported: 'Unsupported',
  detectedIncludes: 'Detected in sketch',
  uploadZip: 'Upload Library (.zip)',
  zipInstalled: 'Library .zip installed successfully.',
  zipInvalid: 'Invalid .zip archive or no .h/.cpp headers found.',
  statusSimulated: 'Fully Simulated',
  statusStub: 'Stub / Compile Only',
  statusUnsupported: 'Hardware Only',
  installed: 'Installed',
  notInstalled: 'Not Installed',
  sketchesTitle: 'Sketches & Examples',
  sketchesSubtitle: 'Load built-in circuit examples, reopen recent sketches, import ZIP, or create a new project.',
  examples: 'Built-in Examples',
  recent: 'Recent Sketches',
  sketchName: 'Sketch Name',
  loadExample: 'Load Example',
  openRecent: 'Open Sketch',
  emptyRecent: 'No saved sketches yet.',
  newSketchName: 'New_Sketch',
  create: 'Create',
  simSpeed: 'Speed',
  wireColor: 'Wire Color',
  wireHint: 'Tap two pins to route a wire, drag parts onto breadboard holes, or pinch to zoom.',
  wiringActive: 'Select a second pin to complete wire from',
  cancelWire: 'Cancel Wire',
  paletteTitle: 'Component Palette',
  inspectorTitle: 'Circuit Inspector',
  selectHint: 'Tap a component or wire on the breadboard to adjust parameters or delete.',
  netLabel: 'Net Node',
  voltageLabel: 'Voltage',
  currentLabel: 'Est. Current',
  shortCircuitWarning: 'Short Circuit Alert: VCC and GND are directly shorted! Check red/black wiring.',
  componentValue: 'Component Value',
  distanceCm: 'Target Distance (cm)',
  temperatureC: 'Temperature (°C)',
  humidityPct: 'Humidity (%)',
  lightLux: 'Light Intensity (%)',
  potentiometerPct: 'Knob Rotation (%)',
  tapRfid: 'Tap RFID Card',
  triggerPir: 'Trigger PIR Motion',
  pressButton: 'Hold Button',
  toggleSwitch: 'Toggle Switch',
  irRemote: 'IR Remote Key',
  keypadLabel: '4x4 Keypad',
  removeComponent: 'Remove Component',
  rotateComponent: 'Rotate 90°',
  clearWires: 'Clear All Wires',
  zoomLabel: 'Zoom',
  breadboardNote: '+ / − rails connect horizontally; A–E and F–J strips connect vertically per column.',
  serialMonitor: 'Serial Monitor',
  serialPlotter: 'Serial Plotter',
  oscilloscopeTitle: 'Scope & Logic',
  wirelessTitle: 'Wi-Fi & BLE Sim',
  baudRate: 'Baud',
  lineEnding: 'Line Ending',
  autoScroll: 'Auto-scroll',
  timestamp: 'Timestamp',
  inputPlaceholder: 'Type data for Serial.read()...',
  emptyMonitor: 'No Serial output yet. Run the simulation to observe logs.',
  emptyPlotter: 'Print numbers via Serial.println(value) to plot live waveforms.',
  usbPort: 'USB Serial',
  pluginsTitle: 'Custom Component Plugins',
  pluginsSubtitle: 'Register custom electronics via JSON pinout and vector artwork without modifying core code.',
  componentId: 'Component ID',
  componentName: 'Component Name',
  modelType: 'Behavior Model',
  jsonLabel: 'Component JSON Definition',
  svgLabel: 'Custom SVG Graphics',
  registerPlugin: 'Register Component to Palette',
  pluginAdded: 'Custom plugin added to simulator palette!',
  pluginError: 'Invalid plugin JSON:',
  settingsTitle: 'Settings & Engine Info',
  language: 'Interface Language',
  theme: 'Color Theme',
  dark: 'Dark (Black & Red)',
  light: 'Light (White & Green)',
  blackRed: 'Black & Red',
  fontSize: 'Code Font Size',
  layoutMode: 'Workspace Layout',
  autoLayoutMode: 'Auto (Orientation)',
  tabletMode: 'Landscape (Left/Right)',
  phoneMode: 'Portrait (Top/Bottom)',
  buzzerSound: 'Real Piezo Audio Output',
  tactileSound: 'Tactile Audio Beeps (Compile, Error, Click & Serial)',
  archTitle: 'Engine Architecture & Transparency',
  archSummary:
    'This web IDE runs a client-side C++ & MicroPython AST compiler, an embedded Arduino VM (analogWrite, Serial, Wire, Servo, LCD, OLED, DHT, plus virtual WiFi/MQTT/BLE protocol sim), a Union-Find netlist solver, and Web Serial / arduino-cli flashing directly in your browser.',
};

export function getTranslation(lang: LanguageCode): TranslationDictionary {
  return lang === 'ms' ? MS_DICTIONARY : EN_DICTIONARY;
}
