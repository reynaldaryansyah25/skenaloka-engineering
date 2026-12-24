import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
import './styles/workspace.css';
import './styles/insights.css';
import './styles/operations.css';
import './styles/industrial.css';
