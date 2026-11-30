import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthGate } from './app/App';
import { installLinkInterception } from './lib/router';
import './styles/index.css';

installLinkInterception();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
);
