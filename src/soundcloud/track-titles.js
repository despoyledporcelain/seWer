/* ─── разбор имени трека для тегов и имени файла ──────────────────────────
   В SC мусорный мета-текст: «Artist - Song (feat. X)», «Song feat. X»,
   «Artist & Other — Song», «[4K] Song», «Song (prod. Y)».
   Разбираем в три части: исполнитель, название, feat-участники
   (feat из имени исполнителя убираем — в тегах он засоряет артиста). */
const TITLE_NOISE = [
  /\[[^\]]*\]/g,                       /* [4K], [Official Video] */
  /* в скобках может быть несколько слов до маркера: «(Official Audio)»,
     «(prod. metro)», «(Audio Version)» — поэтому \\b не сразу после ( */
  /\((?:[^)]*?\b)?(?:prod|produced|official|audio|video|lyrics?|visualizer|hq)\b[^)]*\)/gi,
  /\bofficial\s*(?:music\s*)?video\b/gi,
  /\bhq\b/gi,
];
const FEAT_RE = /\s*[([]?\s*\b(?:feat|ft|featuring|feat\.)[\s.][^)\]]*[)\]]?\s*$/i;
/* «исполнитель — название»: тире в разных кодировках, сократки */
const DASH_RE = /\s+[-–—]\s+/;

function cleanTrackMeta(rawTitle, rawArtist, artistReal, uploader) {
  let title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  /* artistReal = publisher_metadata.artist (настоящий исполнитель).
     uploader = username аккаунта: часто это канал/лейбл, а не артист */
  let artist = String(artistReal || '').replace(/\s+/g, ' ').trim()
            || String(rawArtist || '').replace(/\s+/g, ' ').trim()
            || String(uploader || '').replace(/\s+/g, ' ').trim();

  for (const re of TITLE_NOISE) title = title.replace(re, ' ');
  title = title.replace(/\s*[([]\s*[)\]]\s*/g, ' ');   /* остатки пустых скобок */
  title = title.replace(/\s+/g, ' ').trim();

  /* feat вытаскиваем ДО разбора на артиста/название, иначе «feat. X» уедет
     в имя трека через разделитель */
  const feats = []
  const featM = title.match(FEAT_RE)
  if (featM) {
    const f = featM[0].replace(/^[\s([]+|[)\]]+$/g, '')
      .replace(/\s*\b(feat|ft|featuring)\b\.?\s*/i, '').trim()
    if (f) feats.push(f)
    title = title.replace(FEAT_RE, '').trim()
  }
  const artistFeatM = artist.match(FEAT_RE)
  if (artistFeatM) {
    const f = artistFeatM[0].replace(/^[\s([]+|[)\]]+$/g, '')
      .replace(/\s*\b(feat|ft|featuring)\b\.?\s*/i, '').trim()
    if (f && !feats.includes(f)) feats.push(f)
    artist = artist.replace(FEAT_RE, '').trim()   /* feat из артиста — выкидываем */
  }

  /* «Исполнитель - Название» в поле title. если исполнитель уже известен —
     не разбираем, а ВЫРЕЗАЕМ префикс из названия: иначе в теги уехало бы
     «GloRilla — Glowing» целиком. если неизвестен — левая часть и есть артист,
     и она важнее uploader'а (канал/лейбл) */
  if (DASH_RE.test(title)) {
    const [a, ...rest] = title.split(DASH_RE)
    const right = rest.join(' ').trim()
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    if (right) {
      if (!artistReal && a.length <= 60) { title = right; artist = a.trim() }
      else if (norm(a) === norm(artist)) { title = right }   /* артист уже назван — отрезаем */
    }
  }

  const featStr = feats.filter(Boolean).join(', ')
  return {
    title: title || '—',
    artist: artist || (featStr || '—'),
    /* для тегов: артист без feat + feat отдельной строкой в comment */
    comment: featStr ? `feat. ${featStr}` : '',
  }
}

/* ─── что печатаем в выдаче поиска и чем ищем в soundcloud ─────────────────
   Названия в soundcloud пишут как хотят: «мило #333 #333planet #ripraywan»,
   «song prod. junoes», «трек w/ @user, @other», «lux aeterna (archive)».
   Плеер такие уже разбирает (cleanTrackMeta), а выдача поиска печатала
   сырое поле title — строка читалась как лента хэштегов.

   Второе, и главное: по такой строке НЕ НАХОДИТСЯ трек. Поиск api-v2
   почти буквальный, и «lux aeterna (archive)» промахивается мимо
   «lux aeterna»: в индексе скобочной пометки нет. То же с эмодзи и
   знаками-украшениями — «✞трек✞» человек ищет как «трек». Поэтому одна
   и та же чистка применяется дважды: к строке на экране и к запросу,
   который уходит в soundcloud.

   Чистим ТОЛЬКО строки: id, обложки, ссылки и ручные переименования
   (scTitleOf) не трогаем — по ним ищутся дубли и живёт заголовок, который
   дал человек. */
const SC_MARK_RE = /(^|[\s_+])(?:[#@][\p{L}\p{N}_-]+)+/gu;
/* скобки вместе с содержимым — любой формы: «(archive)», «[Archive]» */
const SC_BRACKETS_RE = /[(（\[【{「『][^)）\]】}」』]*[)）\]】}」』]/g;
/* эмодзи: пиктограммы, флаги, оттенки кожи, склейки ZWJ, селекторы
   начертания (FE0E «текстовый» тоже: он остаётся после вырезанной эмодзи
   и висит в строке невидимым мусором) */
const SC_EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\uFE0E\u200D]/gu;
/* цифра/решётка/звёздочка в рамке-клавише: 1️⃣ #️⃣ *️⃣ — рисуются цифрой,
   поэтому в SC_EMOJI_RE не попадают */
const SC_KEYCAP_RE = /[0-9#*]\uFE0F?\u20E3/gu;
/* кресты, звёзды, ромбы, треугольники — украшение вокруг слова */
const SC_DECOR_RE = /[†‡✝✞☨☦☧♰♱✟✠★☆✦✧✩✪✫✬✭✮✯✰⋆⁂⁎❖◈◆◇■□▲△▼▽●○▪▫▸▹►◄❦❧☙✿❀☬⸸⛧⛥]+/gu;
/* египетские иероглифы: ими в этой сцене только украшают, словами они не
   пишутся. отдельной строкой от SC_DECOR_RE, потому что это диапазоны
   вне BMP, и в класс их удобнее вынести целиком */
const SC_HIEROGLYPH_RE = /[\u{13000}-\u{1345F}]/gu;
/* хвост «студии»: от «prod.», «pr.», «w/» до конца строки — там только
   отметки людей и пометки выпуска, а сам трек назван левее */
const SC_TAIL_RE = /\s+(?:w\/|prod\b\.?|pr\.)\s*\S[\s\S]*$/i;
/* разделители, оставшиеся от вырезанных кусков: « + - », «*, *» */
const SC_SEP_RE = /(?:\s*[+\-–—|,·*]\s*){2,}/g;

/* украшения и скобки — то, чего в индексе soundcloud нет */
function softenScText(raw) {
  return String(raw || '')
    .replace(SC_KEYCAP_RE, ' ')
    .replace(SC_EMOJI_RE, ' ')
    /* «<3» — сердце из двух знаков. иначе от него осталась бы голая «3» */
    .replace(/<+\s*3/g, ' ')
    .replace(SC_HIEROGLYPH_RE, ' ')
    .replace(SC_DECOR_RE, ' ')
    .replace(SC_BRACKETS_RE, ' ');
}

/* хвосты от вырезанных кусков: «авари  , evacry», «camilla , akiko!»,
   «issue +  - ». запятая в пустоте и двойные разделители — это след
   удалённой вставки, а не часть имени */
function tidyScSpacing(s) {
  return String(s || '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:.|+·*/\\\-–—]+|[\s,;:.|+·*/\\\-–—]+$/g, '')
    .trim();
}

function squeezeScTitle(raw) {
  let s = softenScText(raw).replace(SC_TAIL_RE, ' ');
  /* склейку перед отметкой убираем вместе с ней: «+@user», «song_#333» —
     иначе на их месте остался бы висячий плюс или подчёркивание */
  s = s.replace(SC_MARK_RE, (m, pre) => (pre === '_' || pre === '+' ? '' : pre));
  /* пометки выпуска, которые глушит плеер: [FREE DL], (Official Audio) */
  for (const re of TITLE_NOISE) s = s.replace(re, ' ');
  s = s.replace(/\s*[([]\s*[)\]]\s*/g, ' ');
  s = s.replace(SC_SEP_RE, ' ');
  /* висячие разделители по краям: «999 - », «999 +», «* 999» */
  s = s.replace(/^[\s+\-–—|,·*]+/, '').replace(/[\s+\-–—|,·*]+$/, '');
  return s.replace(/\s{2,}/g, ' ').trim();
}

/* ─── имя артиста в выдаче ────────────────────────────────────────────────
   Ники в этой сцене — витрина: «Syrit ငါ့အတွက်ပူတယ်»,
   «А Р Т Е М_ ል የ ፐ ይ ጠ», «𓇢𓆸𝘭𝘶𝘹 𝘢𝘦𝘵𝘦𝘳𝘯𝘢». Прочесть в них можно только
   латиницу/кириллицу, остальное — узор из чужих шрифтов (мьянманский,
   эфиопский, иероглифы, каомодзи), и в списке он читается как мусор
   посреди строки.

   Стилизованные ЛАТИНСКИЕ буквы остаются: «𝒮𝒾𝓁𝓋𝑒𝓇», «𝕤𝕖𝕒», «𝙡𝙪𝙭 𝙖𝙚𝙩𝙚𝙧𝙣𝙖»,
   «ＬＵＸ» — это то же имя, просто другим начертанием, и в этой сцене так
   и пишут. Поэтому в белом списке не только «A-Z», но и математические /
   полноширинные формы латиницы.

   Но если от имени не осталось НИЧЕГО (артист и правда пишется только
   японским), возвращаем исходное: пустая строка хуже, чем непривычная. */
/* ⚠️ дефис стоит ПЕРВЫМ и экранирован: в середине класса «&-–» читается
   как диапазон от «&» до «–», то есть весь алфавит подряд — и чистка не
   убирала бы ничего */
const SC_READABLE_RE = /[^\-\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{M}0-9\u{1D400}-\u{1D7FF}\u{2100}-\u{214F}\u{FF21}-\u{FF3A}\u{FF41}-\u{FF5A}\u{FF10}-\u{FF19}\s.,'’"“”«»!?&+_–—*÷()[\]/|·×:;%$]+/gu;

function tidyScArtist(raw) {
  const base = squeezeScTitle(raw) || String(raw || '').trim();
  const readable = tidyScSpacing(
    base
      .replace(SC_READABLE_RE, ' ')
      /* вырезанная вставка оставляла свои диакритики в начале слова:
         «ខ្ញុំ audio terror club» → «្ ុំ audio terror club» */
      .replace(/(^|\s)\p{M}+/gu, '$1')
      /* куски каомодзи, от которых осталась одна пунктуация-украшение:
         «deathkawaii ^_#» → «deathkawaii _». обычную пунктуацию
         (запятую между именами) это не трогает */
      .replace(/(^|\s)[_^~*=+|<>\\/·]+(?=\s|$)/gu, '$1')
  );
  /* одни скобки/знаки без единой буквы — это уже не имя: оставляем как было
     в soundcloud (у «(￣□￣」)» от чистки остаётся голая скобка) */
  return /[\p{L}0-9]/u.test(readable) ? readable : (String(raw || '').trim() || base);
}

/* Запрос для api-v2. Если после чистки не осталось ничего (вставили одни
   смайлики), пробуем ещё раз мягче — без «#» и «@»: по нику «@user» поиск
   надёжнее находит без собаки. Совсем пустой запрос не шлём: он дал бы
   «ничего не найдено» без всякой на то причины. */
function scQueryFor(raw) {
  const deep = squeezeScTitle(raw);
  if (deep) return deep;
  return String(raw || '').replace(/[#@]/g, ' ').replace(/\s{2,}/g, ' ').trim()
      || String(raw || '').trim();
}

function cleanScTrackForSearch(track) {
  if (!track) return track;
  const meta = cleanTrackMeta(track.title, track.artist, track.artistReal, track.uploaderUsername);
  return {
    ...track,
    /* пусто после чистки — значит в названии был только мусор (#333).
       тогда честнее показать авторское, чем прочерк */
    title: squeezeScTitle(meta.title) || track.title,
    artist: tidyScArtist(meta.artist) || track.artist,
  };
}

/* Имя аккаунта для ЗАПРОСА к api-v2. Чистим мягче, чем строку на экране:
   «(archive)» и смайлики вырезаем (с ними человек не находится), а «@» и
   «#» оставляем — в запросе это часть имени, а не пометка */
function softenScName(raw) {
  /* вырезанное «(╥_╥)» оставляло запятую в пустоте: «авари  , evacry» */
  return tidyScSpacing(softenScText(raw)) || String(raw || '').trim();
}

export { cleanTrackMeta, squeezeScTitle, tidyScArtist, scQueryFor, cleanScTrackForSearch, softenScName }
