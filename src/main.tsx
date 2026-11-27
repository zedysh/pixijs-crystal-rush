import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
// Latin subsets only: two display weights and two UI weights, about 70 KB of woff2 in total.
import '@fontsource/unbounded/latin-700.css';
import '@fontsource/unbounded/latin-800.css';
import '@fontsource/hanken-grotesk/latin-500.css';
import '@fontsource/hanken-grotesk/latin-700.css';
import './styles.css';
import App from './App';
import { store } from './game/store';
import { THEME } from './game/constants';

document.documentElement.dataset.theme = THEME.name;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>,
);
