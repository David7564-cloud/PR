import { HashRouter } from 'react-router-dom';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { ROUTER_FUTURE } from './router-future';
import { AppRoutes } from './routes';
import { ThemeProvider } from './theme';

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <HashRouter future={ROUTER_FUTURE}>
          <AppRoutes />
        </HashRouter>
      </I18nProvider>
    </ThemeProvider>
  );
}
