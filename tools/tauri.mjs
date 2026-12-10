/**
 * Обёртка над tauri cli: подкладывает cargo в PATH и запускает сборку.
 *
 * Зачем: rustup кладёт cargo в %USERPROFILE%\.cargo\bin, а tauri cli ищет
 * его через `cargo metadata` — то есть в PATH. У кого-то rustup прописал
 * путь при установке, у кого-то (как здесь, с --no-modify-path) нет, и
 * сборка падает с невнятным «program not found», хотя cargo есть.
 *
 *   node tools/tauri.mjs dev
 *   node tools/tauri.mjs build
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { homedir } from 'node:os'

const CARGO_DIRS = [
  join(homedir(), '.cargo', 'bin'),
  'C:\\Program Files\\Rust stable MSVC 1.98\\bin',
]

const found = CARGO_DIRS.filter(dir => existsSync(join(dir, 'cargo.exe')) || existsSync(join(dir, 'cargo')))

const path = [found.join(delimiter), process.env.PATH].filter(Boolean).join(delimiter)

if (!found.length) {
  console.error('cargo не найден ни в %USERPROFILE%\\.cargo\\bin, ни в Program Files\\Rust stable MSVC.')
  console.error('Поставь rustup (https://rustup.rs) — cargo обязателен для сборки tauri.')
  process.exit(1)
}

console.error(`[tauri] cargo: ${found[0]}`)

const env = { ...process.env, PATH: path }
const devProxyFile = new URL('../.sewer-dev-proxy', import.meta.url)
if (process.platform === 'win32' && process.argv[2] === 'dev' && existsSync(devProxyFile)) {
  const proxy = readFileSync(devProxyFile, 'utf8').trim()
  if (!/^127\.0\.0\.1:[1-9]\d{0,4}$/.test(proxy) || Number(proxy.split(':')[1]) > 65535) {
    console.error('[tauri] .sewer-dev-proxy: нужен адрес 127.0.0.1:порт')
    process.exit(1)
  }
  // WebView2 loads audio, HLS segments and artwork itself. Keep Vite and IPC direct.
  const pac = `function FindProxyForURL(url, host) {
    if (host === 'soundcloud.com' || dnsDomainIs(host, '.soundcloud.com') ||
        host === 'sndcdn.com' || dnsDomainIs(host, '.sndcdn.com') ||
        host === 'media-streaming.soundcloud.cloud' || dnsDomainIs(host, '.media-streaming.soundcloud.cloud')) {
      return 'PROXY ${proxy}';
    }
    return 'DIRECT';
  }`
  const pacUrl = `data:application/x-ns-proxy-autoconfig;base64,${Buffer.from(pac).toString('base64')}`
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = [
    env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,
    `--proxy-pac-url=${pacUrl}`,
  ].filter(Boolean).join(' ')
  env.SEWER_DEV_SC_PROXY = `http://${proxy}`
  console.error(`[tauri] SoundCloud dev proxy: ${proxy}`)
}

const child = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['tauri', ...process.argv.slice(2)],
  { stdio: 'inherit', env, shell: process.platform === 'win32' },
)

child.on('exit', code => process.exit(code ?? 1))
