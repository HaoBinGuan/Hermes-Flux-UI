import React from 'react';
import { createRoot } from 'react-dom/client';
import { bootstrapAppUrls } from '@hermes-flux/ui-prototype';
import App from './App.js';
import '@hermes-flux/ui-prototype/styles/tokens.css';
import '@hermes-flux/ui-prototype/styles/shells.css';
import '@hermes-flux/ui-prototype/styles/flux-card.css';
import '@hermes-flux/components-catalog/styles.css';
import './styles.css';

bootstrapAppUrls(import.meta.env, import.meta.env.PROD);

const el = document.getElementById('root');
if (!el) throw new Error('root not found');
createRoot(el).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
