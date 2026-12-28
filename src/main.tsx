import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { SessionProvider } from './auth';
import { configured } from './firebase';
import './styles.css';

document.documentElement.dataset.theme = (() => {
  try { return localStorage.getItem('theme') || 'dark'; } catch { return 'dark'; }
})();

createRoot(document.getElementById('root')!).render(
  configured ? (
    <HashRouter><SessionProvider><App /></SessionProvider></HashRouter>
  ) : (
    <div className="center-card">
      <h1>git rop needs its Firebase keys</h1>
      <p>Copy <code>.env.example</code> to <code>.env</code>, fill it in, then rebuild. The README walks through it.</p>
    </div>
  ),
);
