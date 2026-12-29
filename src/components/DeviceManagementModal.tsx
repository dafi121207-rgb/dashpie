import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Laptop, Smartphone, X } from 'lucide-react';
import type { DeviceSession } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';

function formatLastSeen(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

export function DeviceManagementModal({
  open,
  onClose,
  currentDeviceId,
  onLoadDevices,
  onRevoke,
}: {
  open: boolean;
  onClose: () => void;
  currentDeviceId: string;
  onLoadDevices: () => Promise<DeviceSession[]>;
  onRevoke: (deviceId: string) => Promise<void>;
}) {
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setDevices(await onLoadDevices());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load registered devices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void refresh();
  }, [open, onLoadDevices]);

  const revoke = async (device: DeviceSession) => {
    setBusyId(device.id);
    setError(null);
    try {
      await onRevoke(device.id);
      setConfirmingId(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Device revocation failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="devices-modal-title">
      <div ref={dialogRef} className="modal-panel modal-lg device-modal" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="devices-modal-title" className="modal-title">DEVICE MANAGEMENT</h2>
            <p className="muted-text">Review devices connected to this owner account and revoke access when needed.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close device management"><X size={20} /></button>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {loading ? (
          <p className="muted-text">Loading registered devices…</p>
        ) : devices.length === 0 ? (
          <div className="sync-summary-box">
            <Laptop size={20} className="lime-text" />
            <div><strong>No registered devices yet</strong><p className="muted-text">This device will appear after its first successful cloud sync.</p></div>
          </div>
        ) : (
          <div className="device-list">
            {devices.map((device) => {
              const current = device.id === currentDeviceId;
              const revoked = Boolean(device.revokedAt);
              const Icon = device.platform === 'android' ? Smartphone : Laptop;
              return (
                <article className="device-card" key={device.id}>
                  <div className="device-card-main">
                    <div className="device-icon"><Icon size={19} /></div>
                    <div className="device-card-copy">
                      <div className="device-name-row">
                        <strong>{device.label || 'Unnamed device'}</strong>
                        {current && <span className="pill-badge tone-lime">This device</span>}
                        {revoked && <span className="pill-badge tone-orange">Revoked</span>}
                      </div>
                      <span className="muted-text">{device.platform} · App {device.appVersion || 'unknown'}</span>
                      <span className="muted-text">Last active: {formatLastSeen(device.lastSeenAt)}</span>
                      <span className="muted-text mono">{device.id}</span>
                    </div>
                  </div>
                  <div className="device-card-action">
                    {revoked ? (
                      <span className="muted-text">Access revoked</span>
                    ) : current ? (
                      <span className="muted-text"><Check size={13} /> Active session protected</span>
                    ) : confirmingId === device.id ? (
                      <div className="device-confirm">
                        <span className="muted-text"><AlertTriangle size={13} /> Revoke this device?</span>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void revoke(device)} disabled={busyId === device.id}>
                          {busyId === device.id ? 'Revoking…' : 'Confirm'}
                        </button>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmingId(null)} disabled={busyId === device.id}>Cancel</button>
                      </div>
                    ) : (
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmingId(device.id)}>Revoke access</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="muted-text device-safety-note">The currently signed-in device cannot revoke itself here. This prevents accidental lockout; another device can revoke it if necessary.</p>
      </div>
    </div>
  );
}
