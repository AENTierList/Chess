import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// StrictMode is intentionally not used: it would mount the engine scheduler twice in
// development, creating two Stockfish instances.
createRoot(document.getElementById('root')!).render(<App />);
