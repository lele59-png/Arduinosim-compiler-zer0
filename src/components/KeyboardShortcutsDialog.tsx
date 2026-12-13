import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useIde } from '../state/useIdeStore';

interface ShortcutItem {
  keys: string[];
  altKeys?: string[];
  labelEn: string;
  labelMs: string;
  noteEn?: string;
  noteMs?: string;
}

interface ShortcutGroup {
  titleEn: string;
  titleMs: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    titleEn: 'Build, Run & Upload',
    titleMs: 'Kompil, Jalankan & Muat Naik',
    items: [
      {
        keys: ['Ctrl', 'R'],
        altKeys: ['Ctrl', 'B'],
        labelEn: 'Verify / Build sketch',
        labelMs: 'Semak / Kompil kod projek',
      },
      {
        keys: ['Ctrl', 'Shift', 'R'],
        labelEn: 'Run circuit simulation',
        labelMs: 'Jalankan simulasi litar',
      },
      {
        keys: ['Ctrl', 'U'],
        labelEn: 'Verify & open Real Board Uploader (or flash when open)',
        labelMs: 'Semak & buka dialog Muat Naik Board (atau flash terus jika dibuka)',
      },
      {
        keys: ['Ctrl', 'Shift', 'U'],
        labelEn: 'Verify & flash directly to connected board',
        labelMs: 'Semak & muat naik terus ke board yang disambung',
      },
    ],
  },
  {
    titleEn: 'Save & Dialogs',
    titleMs: 'Simpan & Dialog',
    items: [
      {
        keys: ['Ctrl', 'S'],
        labelEn: 'Save sketch (active save location)',
        labelMs: 'Simpan projek (lokasi simpanan aktif)',
      },
      {
        keys: ['Ctrl', 'Shift', 'S'],
        labelEn: 'Save sketch to Storage Folder (Android/MicroControlSim)',
        labelMs: 'Simpan projek ke Folder Storan (Android/MicroControlSim)',
      },
      {
        keys: ['Esc'],
        labelEn: 'Dismiss unsaved changes prompt or close open dialog',
        labelMs: 'Tutup dialog aktif atau gesaan perubahan belum disimpan',
      },
    ],
  },
  {
    titleEn: 'Search & Workspace',
    titleMs: 'Carian & Ruang Kerja',
    items: [
      {
        keys: ['Ctrl', 'F'],
        labelEn: 'Find text in active code editor',
        labelMs: 'Cari teks dalam editor kod aktif',
      },
      {
        keys: ['Ctrl', 'H'],
        labelEn: 'Find and Replace in active code editor',
        labelMs: 'Cari dan Ganti dalam editor kod aktif',
      },
      {
        keys: ['Ctrl', 'Shift', 'F'],
        labelEn: 'Find across all files in project',
        labelMs: 'Cari teks merentasi semua fail projek',
      },
      {
        keys: ['↑', '↓'],
        altKeys: ['Enter'],
        labelEn: 'Navigate & jump to matched search line',
        labelMs: 'Navigasi & lompat ke baris padanan carian',
      },
      {
        keys: ['Mouse Wheel'],
        altKeys: ['Drag / ← →'],
        labelEn: 'Scroll top IDE toolbar horizontally',
        labelMs: 'Tatal bar alat IDE di bahagian atas secara mendatar',
      },
      {
        keys: ['←', '→'],
        altKeys: ['↑', '↓'],
        labelEn: 'Resize focused split divider (Double-click resets 50/50)',
        labelMs: 'Ubah saiz pemisah ruang kerja (Klik dua kali untuk 50/50)',
      },
    ],
  },
  {
    titleEn: 'Code Editor',
    titleMs: 'Editor Kod',
    items: [
      {
        keys: ['Ctrl', '/'],
        labelEn: 'Toggle line comment (selected lines or current line)',
        labelMs: 'Komen / nyahkomen baris yang dipilih atau baris semasa',
      },
      {
        keys: ['F2'],
        labelEn: 'Refactor: Rename symbol across files, extract function & wrap code',
        labelMs: 'Refactor: Tukar nama simbol serentak, ekstrak fungsi & bungkus kod',
      },
      {
        keys: ['Ctrl', 'Shift', '\\'],
        labelEn: 'Jump between matching brackets ( ), { }, [ ]',
        labelMs: 'Lompat antara kurungan pembuka dan penutup ( ), { }, [ ]',
      },
      {
        keys: ['Shift', 'Alt', 'F'],
        altKeys: ['Ctrl', 'T'],
        labelEn: 'Format Arduino C++ / MicroPython code',
        labelMs: 'Format kod Arduino C++ / MicroPython',
      },
      {
        keys: ['Tab'],
        labelEn: 'Accept autocomplete suggestion or insert 2-space indentation',
        labelMs: 'Terima cadangan autolengkap atau masukkan inden 2 ruang',
      },
    ],
  },
  {
    titleEn: 'Component Library & Breadboard',
    titleMs: 'Pustaka Komponen & Breadboard',
    items: [
      {
        keys: ['Ctrl', 'Z'],
        labelEn: 'Undo breadboard action (components & wires)',
        labelMs: 'Buat asal tindakan breadboard (komponen & wayar)',
      },
      {
        keys: ['Ctrl', 'Y'],
        altKeys: ['Ctrl', 'Shift', 'Z'],
        labelEn: 'Redo breadboard action',
        labelMs: 'Buat semula tindakan breadboard',
      },
      {
        keys: ['Ctrl', 'C'],
        altKeys: ['Ctrl', 'X'],
        labelEn: 'Copy or Cut selected component on canvas (2D)',
        labelMs: 'Salin (Copy) atau Potong (Cut) komponen dipilih (2D)',
      },
      {
        keys: ['Ctrl', 'V'],
        altKeys: ['Ctrl', 'D'],
        labelEn: 'Paste copied component or Duplicate selected component (2D)',
        labelMs: 'Tampal (Paste) atau Duplikasi komponen dipilih (2D)',
      },
      {
        keys: ['Delete'],
        altKeys: ['Backspace'],
        labelEn: 'Remove selected component or wire (2D)',
        labelMs: 'Padam komponen atau wayar yang dipilih (2D)',
      },
      {
        keys: ['Enter'],
        labelEn: 'Add previewed component from palette search',
        labelMs: 'Tambah komponen pratonton daripada carian palet',
      },
      {
        keys: ['Drag & Drop'],
        labelEn: 'Drag library parts onto breadboard, or drop .ino/.zip/.arduinosim.json files',
        labelMs: 'Seret komponen pustaka ke breadboard, atau lepas fail projek .ino/.zip',
      },
      {
        keys: ['Esc'],
        labelEn: 'Clear palette search or close Component Palette',
        labelMs: 'Kosongkan carian atau tutup Palet Komponen',
      },
      {
        keys: ['Shift', 'Drag'],
        labelEn: 'Snap rotation to 15° increments (2D) or move part (3D)',
        labelMs: 'Snap putaran setiap 15° (2D) atau alih komponen (3D)',
      },
      {
        keys: ['Alt', 'Drag'],
        labelEn: 'Bypass breadboard grid, rotation, or scale snap (2D)',
        labelMs: 'Alih, putar atau ubah saiz bebas tanpa snap grid breadboard (2D)',
      },
      {
        keys: ['Double-Click'],
        labelEn: 'Edit component properties (on part) or reset rotation/scale (on handle)',
        labelMs: 'Edit sifat komponen (pada part) atau set semula putaran/skala (pada pemegang)',
      },
      {
        keys: ['Right-Click'],
        labelEn: 'On part: Copy/Cut/Paste/Duplicate/Delete · Outside breadboard & MCU: Return to Code + Simulator',
        labelMs: 'Pada komponen: Copy/Cut/Paste/Duplicate/Padam · Luar breadboard & MCU: Kembali ke Kod + Simulator',
      },
      {
        keys: ['Mouse Wheel'],
        labelEn: 'Zoom in / out smoothly toward cursor (2D)',
        labelMs: 'Zum masuk / keluar menghala ke kursor tetikus (2D)',
      },
      {
        keys: ['Space', 'Drag'],
        altKeys: ['Middle-Click', 'Drag'],
        labelEn: 'Pan across breadboard & dense circuits (2D)',
        labelMs: 'Alih / pan merentasi breadboard & litar padat (2D)',
      },
      {
        keys: ['Esc'],
        labelEn: 'Cancel in-progress wire or exit Wire Tool (2D)',
        labelMs: 'Batal sambungan wayar semasa atau keluar Alat Wayar (2D)',
      },
    ],
  },
];

const KeyCombo: React.FC<{ keys: string[] }> = ({ keys }) => (
  <span className="inline-flex items-center gap-1 shrink-0">
    {keys.map((k, idx) => (
      <React.Fragment key={`${k}-${idx}`}>
        {idx > 0 && <span className="text-[10px] text-slate-400">+</span>}
        <kbd className="px-1.5 py-0.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-slate-800 dark:text-slate-100 font-mono-code text-[11px] font-semibold shadow-xs">
          {k}
        </kbd>
      </React.Fragment>
    ))}
  </span>
);

export const KeyboardShortcutsDialog: React.FC = () => {
  const { state, t, setShowKeyboardShortcuts } = useIde();
  const isMs = state.lang === 'ms';

  useEffect(() => {
    if (!state.showKeyboardShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowKeyboardShortcuts(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.showKeyboardShortcuts, setShowKeyboardShortcuts]);

  if (!state.showKeyboardShortcuts) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
      onClick={() => setShowKeyboardShortcuts(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keyboard-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90dvh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard className="w-5 h-5 text-teal-500 shrink-0" />
            <div className="min-w-0">
              <h2 id="keyboard-shortcuts-title" className="font-bold text-base truncate">
                {isMs ? 'Pintasan Papan Kekunci' : 'Keyboard Shortcuts'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isMs
                  ? 'Pada macOS, gunakan ⌘ Cmd sebagai ganti Ctrl.'
                  : 'On macOS, use ⌘ Cmd in place of Ctrl.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowKeyboardShortcuts(false)}
            title={t.close}
            aria-label={t.close}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Shortcut Groups */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {SHORTCUT_GROUPS.map((group) => (
            <section
              key={group.titleEn}
              className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden"
            >
              <div className="px-3 py-2 border-b border-[var(--ide-border-subtle)] text-[11px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                {isMs ? group.titleMs : group.titleEn}
              </div>
              <div className="divide-y divide-[var(--ide-border-subtle)]/60">
                {group.items.map((item) => (
                  <div
                    key={`${group.titleEn}-${item.labelEn}`}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-700 dark:text-slate-200 leading-snug">
                      {isMs ? item.labelMs : item.labelEn}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                      <KeyCombo keys={item.keys} />
                      {item.altKeys && (
                        <>
                          <span className="text-[10px] text-slate-400">
                            {isMs ? 'atau' : 'or'}
                          </span>
                          <KeyCombo keys={item.altKeys} />
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
