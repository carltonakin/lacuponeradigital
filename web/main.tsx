import {createRoot} from 'react-dom/client';
import {App} from './App';
import {language, t} from './i18n';
import './styles.css';
import './brand.css';
document.documentElement.lang = language;
document.title = t(document.title);
createRoot(document.getElementById('root')!).render(<App/>);
