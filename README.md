# PrtScr Instant Capture

A GNOME Shell extension that makes Print Screen work like it does on Windows: drag to select an area and it is captured the moment you release the mouse button. There is no separate "Capture" button to click.

- Drag to select, release to capture. Press **Esc** (or make a tiny selection) to cancel.
- The screenshot is saved to `Pictures/Screenshots/` and copied to the clipboard.
- It takes over whatever key is bound to GNOME's "Take a screenshot interactively" shortcut (Print by default), and gives the stock screenshot UI back when disabled.

## Compatibility

Tested on GNOME Shell 50 (Wayland). Other versions are not declared in `metadata.json` because they haven't been tested.

## Install

Download the zip from the releases page, then:

```sh
gnome-extensions install prtscr-instant-capture@pranshug2704.github.io.shell-extension.zip
```

Log out and back in (GNOME on Wayland only discovers new extensions at login), then:

```sh
gnome-extensions enable prtscr-instant-capture@pranshug2704.github.io
```

## Build from source

```sh
gnome-extensions pack --force .
```

## Why an extension?

External tools can't do this on current GNOME. `grim`/`slurp` need the wlroots layer-shell protocol, which Mutter doesn't implement, and GNOME Shell 50 refuses `org.gnome.Shell.Screenshot` D-Bus calls from other processes. Code running inside the shell can use `Shell.Screenshot` directly.

## Development notes

GNOME imports an extension's JavaScript once per login session, so disabling and re-enabling does not reload edited code. Log out and back in to test changes. Errors show up in `journalctl --user -b | grep -i prtscr`.

## License

GPL-2.0-or-later
