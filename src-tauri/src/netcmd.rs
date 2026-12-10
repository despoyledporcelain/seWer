//! net-fetch: прямой https к сторонним сервисам.
//!
//! Отдельный канал от sc-fetch: там soundcloud-сессия с DataDome-кукой и
//! client_id в url. Здесь — обычный GET без куок, с браузерным User-Agent
//! (lrclib.net отвечает 403 на пустой/нечеловеческий UA, genius.com не
//! отдаёт CORS-заголовки, поэтому из рендерера напрямую не уехать).
//! Отдаём сырой текст: genius отвечает HTML, который разбирает рендерер.
//! Хосты зафиксированы — иначе это просто открытый прокси наружу.

use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Duration;

use serde_json::{json, Value};
use url::Url;

const NET_FETCH_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";
const NET_FETCH_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_LYRICS_RESPONSE: usize = 4 * 1024 * 1024;
pub const MAX_COVER_BYTES: usize = 8 * 1024 * 1024;

pub fn https_host(url: &Url) -> Option<&str> {
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    url.host_str()
}

pub fn is_soundcloud_api(url: &Url) -> bool {
    matches!(https_host(url), Some("api-v2.soundcloud.com" | "api.soundcloud.com"))
}

pub fn is_soundcloud_cdn(url: &Url) -> bool {
    https_host(url).is_some_and(|host| host == "sndcdn.com" || host.ends_with(".sndcdn.com"))
}

pub fn is_soundcloud_media(url: &Url) -> bool {
    is_soundcloud_cdn(url) || https_host(url) == Some("playback.media-streaming.soundcloud.cloud")
}

static SOUNDCLOUD_PROXY: OnceLock<Option<Url>> = OnceLock::new();
#[cfg(windows)]
const LOCAL_SOUNDCLOUD_PROXY: &str = "http://127.0.0.1:10809";

#[cfg(windows)]
pub fn configure_soundcloud_proxy() {
    use base64::{engine::general_purpose::STANDARD, Engine};

    let proxy = SOUNDCLOUD_PROXY.get_or_init(|| {
        let settings = crate::settings::load_settings();
        let configured = settings["scLocalProxy"].as_bool().unwrap_or(false)
            .then(|| Url::parse(LOCAL_SOUNDCLOUD_PROXY).expect("local SoundCloud proxy URL"));
        #[cfg(debug_assertions)]
        if let Some(proxy) = dev_soundcloud_proxy() {
            return Some(proxy);
        }
        configured
    });

    // Apply this before Tauri creates the first WebView2, preserving Wry's default arguments.
    // A restart launched by the updater can inherit the previous process's PAC argument.
    const ARGS: &str = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
    const PREVIOUS: &str = "SEWER_WEBVIEW_PROXY_ARG";
    let mut args = std::env::var(ARGS).unwrap_or_default();
    if let Ok(previous) = std::env::var(PREVIOUS) {
        args = args.replace(&previous, "");
        std::env::remove_var(PREVIOUS);
        std::env::set_var(ARGS, args.trim());
    }
    if let Some(proxy) = proxy {
        let port = proxy.port().expect("local SoundCloud proxy port");
        let pac = format!(r#"function FindProxyForURL(url, host) {{
            if (host === 'soundcloud.com' || dnsDomainIs(host, '.soundcloud.com') ||
                host === 'sndcdn.com' || dnsDomainIs(host, '.sndcdn.com') ||
                host === 'playback.media-streaming.soundcloud.cloud') {{
                return 'PROXY 127.0.0.1:{port}';
            }}
            return 'DIRECT';
        }}"#);
        let flag = format!("--proxy-pac-url=data:application/x-ns-proxy-autoconfig;base64,{}", STANDARD.encode(pac));
        std::env::set_var(ARGS, format!("{} {flag}", args.trim()).trim());
        std::env::set_var(PREVIOUS, flag);
        crate::settings::log(&format!("[sc-proxy] локальный прокси 127.0.0.1:{port}"));
    }
}

pub fn soundcloud_proxy_active() -> bool {
    SOUNDCLOUD_PROXY.get().is_some_and(Option::is_some)
}

pub fn soundcloud_client() -> reqwest::ClientBuilder {
    let builder = reqwest::Client::builder();
    if let Some(proxy) = SOUNDCLOUD_PROXY.get().and_then(Option::as_ref).cloned() {
        return builder.proxy(reqwest::Proxy::custom(move |url| {
            let host = https_host(url)?;
            (host == "soundcloud.com" || host.ends_with(".soundcloud.com") || is_soundcloud_media(url))
                .then(|| proxy.clone())
        }));
    }
    builder
}

#[cfg(all(windows, debug_assertions))]
fn dev_soundcloud_proxy() -> Option<Url> {
    let url = Url::parse(&std::env::var("SEWER_DEV_SC_PROXY").ok()?).ok()?;
    (url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port().is_some()
        && url.username().is_empty() && url.password().is_none()
        && url.path() == "/" && url.query().is_none() && url.fragment().is_none())
        .then_some(url)
}

fn is_lyrics_host(url: &Url) -> bool {
    matches!(https_host(url), Some("lrclib.net" | "genius.com" | "www.genius.com"))
}

pub fn restricted_redirect(allowed: fn(&Url) -> bool) -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 || !allowed(attempt.url()) {
            attempt.error("redirect_not_allowed")
        } else {
            attempt.follow()
        }
    })
}

pub async fn bounded_body(mut response: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
    if response.content_length().is_some_and(|size| size > limit as u64) {
        return Err("response_too_large".into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.without_url().to_string())? {
        if chunk.len() > limit - body.len() {
            return Err("response_too_large".into());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

pub async fn net_fetch(url: &str, headers: HashMap<String, String>) -> Value {
    let Ok(parsed) = Url::parse(url) else {
        return json!({ "error": "bad_url" });
    };
    if !is_lyrics_host(&parsed) {
        return json!({ "error": "host_not_allowed" });
    }

    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT.get_or_init(|| reqwest::Client::builder()
        .timeout(NET_FETCH_TIMEOUT)
        .redirect(restricted_redirect(is_lyrics_host))
        .build().expect("lyrics client"));
    let mut req = client
        .get(parsed)
        .header("User-Agent", NET_FETCH_UA)
        .header("Accept-Language", "en-US,en;q=0.9");
    for (k, v) in headers {
        if k.eq_ignore_ascii_case("accept") || k.eq_ignore_ascii_case("lrclib-client") {
            req = req.header(k, v);
        }
    }

    let res = match req.send().await {
        Ok(res) => res,
        Err(error) => return json!({ "error": error.without_url().to_string() }),
    };

    let status = res.status().as_u16();
    match bounded_body(res, MAX_LYRICS_RESPONSE).await {
        Ok(body) => json!({ "status": status, "body": String::from_utf8_lossy(&body) }),
        Err(error) => json!({ "error": error }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn soundcloud_hosts_are_specific_to_the_operation() {
        let api = Url::parse("https://api-v2.soundcloud.com/me").unwrap();
        let cdn = Url::parse("https://i1.sndcdn.com/artwork.jpg").unwrap();
        assert!(is_soundcloud_api(&api));
        assert!(is_soundcloud_cdn(&cdn));
        assert!(!is_soundcloud_api(&cdn));
        assert!(!is_soundcloud_cdn(&api));
        assert!(!is_soundcloud_cdn(&Url::parse("https://example.net/artwork.jpg").unwrap()));
        assert!(!is_soundcloud_api(&Url::parse("http://api-v2.soundcloud.com/me").unwrap()));
    }
}
