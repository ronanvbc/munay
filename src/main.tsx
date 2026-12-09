import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Primero los idiomas: la web se pinta ya en el idioma de la persona.
import './lib/i18n';
import { AuthGate } from './app/App';
import { installLinkInterception } from './lib/router';
import './styles/index.css';

installLinkInterception();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
);
