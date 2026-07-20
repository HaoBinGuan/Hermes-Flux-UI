import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { bootstrapAppUrls } from '@hermes-flux/ui-prototype';
import App from './App.js';
import './styles.css';

bootstrapAppUrls(import.meta.env, import.meta.env.PROD);

const el = document.getElementById('root');
if (!el) throw new Error('root not found');
createRoot(el).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
