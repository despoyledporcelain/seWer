/* значения RPC-настроек. мусор из settings.json (или значения из будущей
   версии) раньше уезжали в main как есть: 'Progress' не совпадал ни с одним
   чипом в ui и в main проваливался в ветку 'elapsed' молча, без ошибки */
const DISCORD_TS    = ['progress', 'elapsed', 'none'];
const DISCORD_PAUSE = ['show', 'hide'];
function cleanDiscordSettings(s) {
  s.discordRpc        = s.discordRpc   !== false;
  s.discordCover      = s.discordCover !== false;
  s.discordTimestamp  = DISCORD_TS.includes(s.discordTimestamp)    ? s.discordTimestamp    : 'progress';
  s.discordPause      = DISCORD_PAUSE.includes(s.discordPause)     ? s.discordPause        : 'show';
  return s;
}

export { cleanDiscordSettings }
