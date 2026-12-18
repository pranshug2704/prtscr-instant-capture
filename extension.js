// SPDX-License-Identifier: GPL-2.0-or-later
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

const UI_MODES = Shell.ActionMode.ALL & ~Shell.ActionMode.LOGIN_SCREEN;

const SelectionOverlay = GObject.registerClass({
    Signals: {
        'selected': {param_types: [GObject.TYPE_JSOBJECT]},
        'cancelled': {},
    },
}, class SelectionOverlay extends St.Widget {
    constructor() {
        super({
            reactive: true,
            can_focus: true,
            x: 0,
            y: 0,
            width: global.stage.width,
            height: global.stage.height,
            style: 'background-color: rgba(0, 0, 0, 0.25);',
        });

        this._dragging = false;
        this._startX = 0;
        this._startY = 0;

        this._rect = new St.Widget({
            style: 'border: 2px solid #3584e4; background-color: rgba(53, 132, 228, 0.15);',
            visible: false,
        });
        this.add_child(this._rect);
    }

    vfunc_button_press_event(event) {
        const [x, y] = event.get_coords();
        this._dragging = true;
        this._startX = x;
        this._startY = y;
        this._rect.visible = true;
        this._updateRect(x, y);
        return Clutter.EVENT_STOP;
    }

    vfunc_motion_event(event) {
        if (!this._dragging)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = event.get_coords();
        this._updateRect(x, y);
        return Clutter.EVENT_STOP;
    }

    vfunc_button_release_event(event) {
        if (!this._dragging)
            return Clutter.EVENT_PROPAGATE;
        this._dragging = false;
        const [x, y] = event.get_coords();
        this._updateRect(x, y);

        const geometry = {
            x: Math.round(this._rect.x),
            y: Math.round(this._rect.y),
            width: Math.round(this._rect.width),
            height: Math.round(this._rect.height),
        };

        if (geometry.width > 2 && geometry.height > 2)
            this.emit('selected', geometry);
        else
            this.emit('cancelled');
        return Clutter.EVENT_STOP;
    }

    vfunc_key_press_event(event) {
        if (event.get_key_symbol() === Clutter.KEY_Escape) {
            this.emit('cancelled');
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _updateRect(x, y) {
        const left = Math.min(this._startX, x);
        const top = Math.min(this._startY, y);
        const width = Math.abs(x - this._startX);
        const height = Math.abs(y - this._startY);
        this._rect.set_position(left, top);
        this._rect.set_size(width, height);
    }
});

export default class PrtScrInstantCaptureExtension extends Extension {
    enable() {
        this._settings = new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'});

        Main.wm.removeKeybinding('show-screenshot-ui');
        Main.wm.addKeybinding(
            'show-screenshot-ui',
            this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            UI_MODES,
            () => this._startCapture()
        );
    }

    disable() {
        this._closeOverlay();

        Main.wm.removeKeybinding('show-screenshot-ui');
        Main.wm.addKeybinding(
            'show-screenshot-ui',
            this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            UI_MODES,
            () => Main.screenshotUI.open().catch(
                e => console.error(e, 'Error opening the screenshot UI'))
        );

        this._settings = null;
    }

    _startCapture() {
        if (this._overlay)
            return;

        this._overlay = new SelectionOverlay();
        this._overlaySignalIds = [
            this._overlay.connect('selected', (_o, geometry) => {
                this._closeOverlay();
                this._captureGeometry(geometry).catch(e => {
                    console.error(e, 'PrtScr Instant Capture failed');
                    Main.notifyError('Screenshot failed', e.message);
                });
            }),
            this._overlay.connect('cancelled', () => this._closeOverlay()),
        ];

        Main.layoutManager.screenshotUIGroup.add_child(this._overlay);
        this._grab = global.stage.grab(this._overlay);
        this._overlay.grab_key_focus();

        // A fullscreen window (e.g. a game) is normally scanned out directly,
        // bypassing the compositor, so the overlay wouldn't actually be drawn.
        global.display.get_compositor().disable_unredirect();
    }

    _closeOverlay() {
        if (this._grab) {
            this._grab.dismiss();
            this._grab = null;
        }
        if (this._overlay) {
            global.display.get_compositor().enable_unredirect();
            this._overlaySignalIds.forEach(id => this._overlay.disconnect(id));
            this._overlaySignalIds = [];
            this._overlay.destroy();
            this._overlay = null;
        }
    }

    async _captureGeometry(geometry) {
        const shooter = new Shell.Screenshot();
        const [content, scale] = await shooter.screenshot_stage_to_content();

        const stream = Gio.MemoryOutputStream.new_resizable();
        await Shell.Screenshot.composite_to_stream(
            content.get_texture(), geometry.x, geometry.y, geometry.width, geometry.height, scale,
            null, 0, 0, 1, stream
        );
        stream.close(null);
        const bytes = stream.steal_as_bytes();

        const picturesDir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ??
            GLib.build_filenamev([GLib.get_home_dir(), 'Pictures']);
        const dir = GLib.build_filenamev([picturesDir, 'Screenshots']);
        GLib.mkdir_with_parents(dir, 0o755);
        const now = GLib.DateTime.new_now_local();
        const path = GLib.build_filenamev(
            [dir, `Screenshot_${now.format('%Y-%m-%d_%H-%M-%S')}.png`]);
        await Gio.File.new_for_path(path).replace_contents_bytes_async(
            bytes, null, false, Gio.FileCreateFlags.NONE, null);

        St.Clipboard.get_default().set_content(
            St.ClipboardType.CLIPBOARD, 'image/png', bytes);

        Main.notify('Screenshot captured', `Saved to ${path} and copied to clipboard`);
    }
}
