import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@shared/design-system/tokens.css';
import '@shared/design-system/base.css';
import '@shared/components/components.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
