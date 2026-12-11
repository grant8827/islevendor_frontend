import { Outlet } from 'react-router-dom';
import { ShieldCheck, Store, Truck } from 'lucide-react';
import Navbar from './components/marketplace/Navbar.jsx';

const POINTS = [
  { icon: Store, text: 'Compare local offers and order from Jamaican businesses.' },
  { icon: Truck, text: 'Delivered to your door by IsleDash, or pick it up yourself for free.' },
  { icon: ShieldCheck, text: 'Pay securely by card, and track every order from your account.' },
];

// Login and register: a full-page split under the shopping navbar. A brand
// panel fills the left half on wide screens; the form sits in the right.
// `.simple-page` (index.css) still styles the form's inputs and buttons —
// kept outside Navbar's own `<header>` so its rules don't bleed onto it.
export default function Layout() {
  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <Navbar />
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2">
        <aside className="hidden lg:flex flex-col justify-center bg-navy text-white px-12 xl:px-20 py-16 border-t border-white/10">
          <h1 className="text-4xl xl:text-5xl font-black leading-tight tracking-tight">
            Shop Local.
            <span className="block text-primary">Support Local.</span>
          </h1>
          <p className="mt-4 text-slate-300 text-lg max-w-md">Build a stronger Jamaica, one order at a time.</p>
          <ul className="mt-10 space-y-5 max-w-md">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-sm text-slate-200">
                <span className="shrink-0 w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-primary" />
                </span>
                <span className="pt-2">{text}</span>
              </li>
            ))}
          </ul>
        </aside>
        <div className="simple-page flex items-center justify-center px-4 sm:px-6 py-10">
          <main>
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
