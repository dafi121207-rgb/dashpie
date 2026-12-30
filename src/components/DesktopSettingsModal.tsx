import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Minimize2,
  Monitor,
  Power,
  Rocket,
  X,
} from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
  getDesktopAutostartEnabled,
  sendDesktopNotification,
  setDesktopAutostartEnabled,
  setDesktopReminderEnabled,
  isDesktopReminderEnabled,
  toggleDesktopMaximize,
  minimizeDesktopWindow,
} from '../platform/desktop';

export function DesktopSettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [autostart, setAutostart] = useState(false);
  const [reminders, setReminders] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setMessage(null);
    setError(null);
    setReminders(isDesktopReminderEnabled());
    void getDesktopAutostartEnabled()
      .then((enabled) => {
        if (active) setAutostart(enabled);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not read startup preference.');
      });
    return () => {
      active = false;
    };
  }, [open]);

  const toggleAutostart = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await setDesktopAutostartEnabled(!autostart);
      setAutostart(!autostart);
      setMessage(!autostart ? 'Dashpie will start when you sign in to Windows.' : 'Automatic startup has been disabled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update startup preference.');
    } finally {
      setBusy(false);
    }
  };

  const toggleReminders = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const next = !reminders;
      const applied = await setDesktopReminderEnabled(next);
      if (!applied) {
        setMessage('Windows notification permission was not granted. Deadline reminders remain disabled.');
        return;
      }
      setReminders(next);
      setMessage(next ? 'Deadline notifications are enabled on this desktop.' : 'Deadline notifications are disabled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notification preference.');
    } finally {
      setBusy(false);
    }
  };

  const sendTestNotification = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const sent = await sendDesktopNotification('Dashpie is ready', 'Native Windows notifications are connected.');
      setMessage(sent ? 'A test notification was sent to Windows.' : 'Notification permission is not available yet.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send a test notification.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="desktop-settings-title">
      <div ref={dialogRef} className="modal-panel desktop-settings-panel" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="desktop-settings-title" className="modal-title">DESKTOP SETTINGS</h2>
            <p className="muted-text">Windows integration and native app behavior.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close desktop settings">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <section className="modal-section">
          <h3 className="section-label">Startup &amp; background</h3>
          <div className="desktop-preference-row">
            <div className="desktop-preference-copy">
              <span className="desktop-preference-title"><Rocket size={16} /> Launch at Windows startup</span>
              <p className="muted-text">Optional. Dashpie stays disabled at startup until you turn this on.</p>
            </div>
            <button type="button" className={`btn ${autostart ? 'btn-primary' : 'btn-secondary'}`} onClick={() => void toggleAutostart()} disabled={busy} aria-pressed={autostart}>
              {autostart ? <Check size={14} /> : <Power size={14} />}
              {autostart ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <div className="desktop-info-row">
            <Monitor size={16} />
            <span>Closing the window hides Dashpie in the system tray. Choose <strong>Quit Dashpie</strong> from the tray menu to exit.</span>
          </div>
        </section>

        <section className="modal-section">
          <h3 className="section-label">Native notifications</h3>
          <div className="desktop-preference-row">
            <div className="desktop-preference-copy">
              <span className="desktop-preference-title"><Bell size={16} /> Deadline reminders</span>
              <p className="muted-text">Send Windows notifications for tasks due today or tomorrow. Permission is requested only when enabled.</p>
            </div>
            <button type="button" className={`btn ${reminders ? 'btn-primary' : 'btn-secondary'}`} onClick={() => void toggleReminders()} disabled={busy} aria-pressed={reminders}>
              {reminders ? <Check size={14} /> : <Bell size={14} />}
              {reminders ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <button type="button" className="btn btn-secondary desktop-test-notification" onClick={() => void sendTestNotification()} disabled={busy}>
            <Bell size={15} /> Send test notification
          </button>
        </section>

        <section className="modal-section">
          <h3 className="section-label">Window controls</h3>
          <div className="desktop-window-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void minimizeDesktopWindow()}>
              <Minimize2 size={15} /> Minimize to tray
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void toggleDesktopMaximize()}>
              <Monitor size={15} /> Toggle maximize
            </button>
          </div>
          <p className="muted-text desktop-shortcut-hint">Global quick search: <kbd className="search-kbd">Ctrl</kbd> + <kbd className="search-kbd">Shift</kbd> + <kbd className="search-kbd">Space</kbd></p>
        </section>

        {message && <p className="desktop-settings-message" role="status">{message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
