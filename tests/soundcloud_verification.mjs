// Run with node --test tests/soundcloud_verification.mjs. No network or profile.
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { test } from "node:test"
import assert from "node:assert/strict"

const source = readFileSync(new URL("../src/soundcloudlogin.cpp", import.meta.url), "utf8")
const script = source.split('const auto script=QStringLiteral(R"JS(')[1].split(')JS"')[0]
const captcha = "https://geo.captcha-delivery.com/captcha/?fixture=1"
const flush = () => new Promise(resolve => setImmediate(resolve))

async function page({ graph = true, status = 403, body = "", initial = "", pending = false, verify = false } = {}) {
    let time = 100, frame = initial, finish
    const calls = []
    const window = {
        displayDataDomeResponsePage(url) { frame = url }
    }
    const document = {
        querySelectorAll: () => frame ? [{
            src: frame, getBoundingClientRect: () => ({width: 420, height: 380, top: 0, left: 0, bottom: 380, right: 420})
        }] : []
    }
    const args = ["write", "me", {}, {}, "fixture", "7", verify, "POST", graph]
    const result = runInNewContext(script.replace("%1", JSON.stringify(args)), {
        window, document, URL, innerWidth: 480, innerHeight: 500, Date: { now: () => time },
        location: { origin: "https://soundcloud.com" },
        fetch: async url => {
            calls.push(url)
            if (pending) await new Promise(resolve => { finish = resolve })
            return new Response(body, {status})
        }
    })
    assert.equal(result, true)
    await flush()
    return {
        calls, show(url) { frame = url }, finish: async () => { finish(); await flush() },
        read(ms = 0) { time += ms; return window.seWerReadLike()?.[0] ?? null }
    }
}

for (const graph of [true, false]) {
    test((graph ? "like" : "follow") + " waits for the real frame and allows one resume", async () => {
        const p = await page({graph, body: JSON.stringify({url:captcha})})
        assert.equal(p.read(), "challenge")
        p.show("")
        assert.equal(p.read(), null)
        assert.equal(p.read(800), "resume")
        assert.deepEqual(p.calls, ["write"])
    })
}

test("no write while an initial check is visible", async () => {
    const p = await page({initial: captcha})
    assert.equal(p.read(), "challenge")
    assert.deepEqual(p.calls, [])
})

test("site completes a suspended fetch without another write", async () => {
    const p = await page({pending: true, status: 200})
    p.show(captcha)
    assert.equal(p.read(), "challenge")
    p.show("")
    assert.equal(p.read(), null)
    assert.equal(p.read(800), "pending")
    await p.finish()
    assert.equal(p.read(), 200)
    assert.deepEqual(p.calls, ["write"])
})

test("a late refusal after the check allows resume without opening another frame", async () => {
    const p = await page({pending: true, body: JSON.stringify({url:captcha})})
    p.show(captcha)
    assert.equal(p.read(), "challenge")
    p.show("")
    assert.equal(p.read(), null)
    assert.equal(p.read(800), "pending")
    await p.finish()
    assert.equal(p.read(), "resume")
})

test("plain refusals and untrusted links never open a verification window", async () => {
    for (const body of ["Forbidden", '{"url":"https://geo.captcha-delivery.com.invalid/captcha/"}']) {
        const p = await page({body})
        assert.equal(p.read(1600), 403)
    }
})

test("a different account cannot receive the resumed write", async () => {
    const p = await page({verify:true, status:200, body:'{"id":8}'})
    assert.equal(p.read(), 401)
    assert.deepEqual(p.calls, ["me"])
})
