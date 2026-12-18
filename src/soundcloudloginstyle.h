#pragma once

// Runs in WebView2 before parsing the document, including its child frames.
// Only change presentation. SoundCloud owns every field, action and challenge.
constexpr wchar_t soundCloudLoginStyle[]=LR"js(
(() => {
    const site = 'https://soundcloud.com'
    const path = location.pathname.replace(/\/$/, '')
    const page = self === top && location.origin === site && path === '/signin'
    const form = location.origin === 'https://secure.soundcloud.com' && path === '/web-auth'
        && (self === top || (parent === top && location.ancestorOrigins?.[0] === site))
    if (!page && !form) return

    const sheet = new CSSStyleSheet()
    sheet.replaceSync(page ? `
        html:has(.l-signin), body:has(.l-signin) {
            color-scheme: dark;
            background: #07070a !important;
            padding-bottom: 0 !important;
        }
        #app:has(.l-signin) .l-container {
            width: 100% !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
        }
        #app:has(.l-signin) .header {
            background: #07070a !important;
        }
        #app:has(.l-signin) .header__inner { justify-content: center !important }
        #app:has(.l-signin) .header__right { position: absolute !important; right: 0 }
        #app:has(.l-signin) .header__logoLink { margin: 0 !important }
        #app:has(.l-signin) :is(.header__navWrapper, .header__middle, .header__upload,
            .header__moreButtonIcon, .header__loginMenu > .sc-button, .playControls) {
            display: none !important;
        }
        .l-signin .l-content, body:has(.l-signin) .webAuthContainerWrapper {
            width: min(450px, calc(100% - 24px)) !important;
            margin-inline: auto !important;
        }
        .l-signin .l-content { margin-block: 18px !important }
        .l-signin .l-footer { width: auto !important; text-align: center }
        .l-signin .webAuthContainer__spacer { min-height: 100vh !important }
        body:has(.l-signin) .webAuthContainerWrapper {
            inset-inline: 0 !important;
            padding-inline: 0 !important;
        }
        body:has(.l-signin) .webAuthContainerWrapper > iframe {
            width: 100% !important;
            min-height: 640px !important;
        }
    ` : `
        :root { color-scheme: dark }
        html, body { background: transparent !important; color: #ededf4 !important }
        #app:has(.sign-in-up-form) {
            background: #111116 !important;
            border: 1px solid #25252c !important;
            border-radius: 22px !important;
            padding: 26px !important;
        }
        .sign-in-up-form, .sign-in-up-form :is(button, input, .wl-button__text, .entry-screen-title) {
            font-family: 'Segoe UI Variable', 'Segoe UI', sans-serif !important;
        }
        .sign-in-up-form .entry-screen-title {
            margin-bottom: 20px !important;
            color: #f5f5f8 !important;
            font-size: 21px !important;
            font-weight: 650 !important;
            line-height: 1.25 !important;
        }
        .connect-form-pane .connect-form { background: transparent !important }
        .sign-in-up-form .wl-button { border-radius: 13px !important }
        .provider-buttons-ui-evo > div + div { margin-top: 8px !important }
        .provider-buttons-ui-evo .wl-button {
            background: #1b1b22 !important;
            color: #ededf4 !important;
            border-color: #292930 !important;
            height: auto !important;
            min-height: 42px !important;
            max-height: none !important;
            padding-block: 7px !important;
        }
        .provider-buttons-ui-evo .wl-button__text {
            font-size: 14px !important;
            font-weight: 550 !important;
        }
        .provider-buttons-ui-evo .wl-button:hover { background: #25252e !important }
        .connect-form-pane .or-divider { margin: 10px 0 !important; color: #aaabb7 !important }
        .connect-form .form-element-wrapper > label {
            background-color: #09090d !important;
            border-radius: 13px !important;
            box-shadow: inset 0 0 0 1px #34343f;
        }
        .connect-form .form-element-wrapper > label:focus-within {
            box-shadow: inset 0 0 0 1px #b8b8c5;
        }
        .connect-form .ui-evo-input { color: #f5f5f8 !important }
        .connect-form .wl-button--primary {
            background: #ededf4 !important;
            color: #101015 !important;
        }
        .connect-form-pane .disclaimer-message {
            color: #b1b1be !important;
            font-size: 13px !important;
            margin-block: 16px 12px !important;
        }
        .sign-in-up-form a { color: #c1ccf6 !important }
        .sign-in-up-form :is(button, a):focus-visible {
            outline: 2px solid #c1ccf6 !important;
            outline-offset: 3px;
        }
    `)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
})()
)js";
