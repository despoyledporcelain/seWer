import React from 'react'
import { STRINGS } from './strings.js'

const LangContext = React.createContext('ru');
function useLang() {
  const lang = React.useContext(LangContext);
  return React.useCallback(key => STRINGS[lang]?.[key] ?? STRINGS.ru[key] ?? key, [lang]);
}
/* Язык как есть, без функции-переводчика. Нужен там, где значение
   ПРОИЗВОДИТСЯ из языка, а не переводится: имя своей темы по оттенку. */
function useLangCode() {
  return React.useContext(LangContext);
}

export { LangContext, useLang, useLangCode }
