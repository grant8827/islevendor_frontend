import { WifiOff, X } from 'lucide-react';

// Popup right after a driver logs in while they're offline. Offline means no
// jobs at all — no live offers, nothing on the job board, nothing to accept
// — and only the driver turns it on or off (backend-node's isDriverOnline).
export default function OfflineNoticeModal({ onGoOnline, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 shadow-xl rounded-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-bold text-navy flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-slate-500" />
            You're offline
          </h2>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-navy">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-3 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">You won't get any jobs as long as you're offline.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>No pickup offers are sent to you.</li>
            <li>The job board stays empty, and you can't accept a job.</li>
          </ul>
          <p className="text-xs text-slate-500">
            Once you go online you stay online — even if you log out or close the app — until you switch yourself offline.
          </p>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex gap-2">
          <button type="button" onClick={onGoOnline} className="btn-primary text-xs font-bold px-4 py-2.5 rounded-lg transition">
            Go online
          </button>
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-4 py-2.5 rounded-lg transition"
          >
            Stay offline
          </button>
        </div>
      </div>
    </div>
  );
}
