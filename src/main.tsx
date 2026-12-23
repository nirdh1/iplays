import './theme/tokens.css';
import './theme/base.css';
import './theme/components.css';
import './theme/pro-night.css';
import { i18nReady } from './i18n';

/**
 * The language is loaded before the app's modules, so text kept in module
 * constants is already in the chosen language. Changing language reloads.
 */
void i18nReady.then(() => import('./boot'));
