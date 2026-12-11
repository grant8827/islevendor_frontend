import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { nextQuery, safeReturnPath } from '../lib/returnTo.js';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  // Where to go after logging in (e.g. back to a checkout).
  const [searchParams] = useSearchParams();
  const next = safeReturnPath(searchParams.get('next'), null);
  const returnTo = next ?? '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(returnTo);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <h2>Log in</h2>
      <form onSubmit={handleSubmit}>
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button type="submit" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      <p className="text-sm text-slate-600 mt-4">
        New to IsleVendor? <Link to={`/register${nextQuery(next)}`}>Create an account</Link>
      </p>
    </section>
  );
}
