import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './midnight.css';
import './frame/theme.css';
import './frame/frame.css';
import './home/home.css';
import './fame/fame.css';
import { applyUiSettings, readUiSettings } from './frame/uiSettings';

applyUiSettings(readUiSettings());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
