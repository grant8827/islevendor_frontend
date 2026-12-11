import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { LogIn, UserPlus, X } from 'lucide-react';
import { nextQuery } from '../lib/returnTo.js';

/**
 * "Log in or create an account" before buying. Both choices come back to
 * `returnTo` (a path on this site) once the shopper is signed in.
 */
export default function AuthPrompt({ returnTo, onClose, title = 'Log in to buy', message = 'Log in or create an account to check out. We’ll bring you straight back here.' }) {
  const first = useRef(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="auth-prompt-title">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white shadow-xl rounded-t-2xl sm:rounded-2xl w-full max-w-md p-6 space-y-4">
        <button type="button" onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700" aria-label="Close">
          <X className="w-5 h-5" />
        </button>
        <div>
          <h2 id="auth-prompt-title" className="text-lg font-black text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600 mt-1">{message}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Link ref={first} to={`/login${nextQuery(returnTo)}`} className="btn-primary w-full text-sm py-3 flex items-center justify-center gap-2">
            <LogIn className="w-4 h-4" /> Log in
          </Link>
          <Link to={`/register${nextQuery(returnTo)}`} className="btn-secondary w-full text-sm py-3 flex items-center justify-center gap-2">
            <UserPlus className="w-4 h-4" /> Create an account
          </Link>
        </div>
        <p className="text-xs text-slate-500 text-center">Your cart stays saved on this device either way.</p>
      </div>
    </div>
  );
}
