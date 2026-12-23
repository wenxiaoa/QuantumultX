(() => {
// Quantumult X JSON response handler for Bilibili ad removal and UI decluttering.
// Zero external dependencies, 64-bit integer safe, fail-open on unexpected payloads.
const LIMIT = 4 * 1024 * 1024;
const NUMBER_TAG = "\u0000qx-bili-num:";
const JSON_TOKENS = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

// Bottom tab allowlist (首页, 动态, 我的) - drops 发布(+) and 会员购
const BOTTOM_KEEP_IDS = new Set([177, 179, 181]);
const BOTTOM_KEEP_TAB_IDS = new Set(["home", "dynamic", "mine"]);

// Top tab allowlist (直播, 推荐, 热门, 追番, 影视)
const TOP_TAB_KEEP_IDS = new Set([39, 40, 41, 42, 43, 151, 181, 545]);
const TOP_TAB_KEEP_KEYS = new Set(["live", "recommend", "hottest", "bangumi", "cinema", "anime"]);

// Home top-right icon allowlist (消息 only) - drops 游戏中心, 活动, 会员购
const TOP_ICON_KEEP_IDS = new Set([176]);
const TOP_ICON_KEEP_KEYS = new Set(["message", "消息"]);

// "我的" page item allowlist: 离线缓存, 历史记录, 我的收藏, 稍后再看, 联系客服, 设置
const MINE_KEEP_IDS = new Set([396, 397, 398, 399, 407, 410]);
const MINE_KEEP_TITLES = new Set(["离线缓存", "历史记录", "我的收藏", "稍后再看", "联系客服", "设置"]);

function isAdObject(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (obj.is_ad === true || obj.is_ad === 1 || obj.is_ad === "1") return true;
  if (obj.ad_info && typeof obj.ad_info === "object" && Object.keys(obj.ad_info).length > 0) return true;
  if (obj.banner_item && Array.isArray(obj.banner_item) && obj.banner_item.length > 0) return true;
  const markers = [obj.card_goto, obj.goto, obj.card_type];
  return markers.some(
    (s) =>
      typeof s === "string" &&
      /^(?:ad(?:_|$)|cm(?:_|$)|vertical_ad(?:_|$)|banner(?:_|$))|_ad(?:_|$)/i.test(s)
  );
}

function parseSafeJson(text) {
  if (typeof text !== "string" || text.length === 0 || text.length > LIMIT) return null;
  const hasWide = /\d{16}|[eE][+-]?\d{3}/.test(text);
  if (hasWide && /\\u0000/i.test(text)) return null;
  const safeText = hasWide
    ? text.replace(JSON_TOKENS, (token) =>
        token[0] !== '"' && (token.length >= 16 || /e/i.test(token))
          ? JSON.stringify(NUMBER_TAG + token)
          : token
      )
    : text;
  const doc = JSON.parse(safeText);
  return { doc, hasWide };
}

function stringifySafeJson(doc, hasWide) {
  let body = JSON.stringify(doc);
  if (hasWide) {
    body = body.replace(JSON_TOKENS, (token) =>
      token.startsWith('"' + "\\u0000qx-bili-num:")
        ? token.slice(('"' + "\\u0000qx-bili-num:").length, -1)
        : token
    );
  }
  return body;
}

function handleSplashList(doc) {
  const data = doc.data;
  if (!data || typeof data !== "object") return false;
  let changed = false;
  if (data.max_time !== 0) { data.max_time = 0; changed = true; }
  if (data.min_interval !== 31536000) { data.min_interval = 31536000; changed = true; }
  if (data.pull_interval !== 31536000) { data.pull_interval = 31536000; changed = true; }
  if (Array.isArray(data.show) && data.show.length > 0) { data.show = []; changed = true; }
  if (Array.isArray(data.list)) {
    for (const item of data.list) {
      if (!item || typeof item !== "object") continue;
      if (item.duration !== 0 || item.begin_time !== 2240150400 || item.end_time !== 2240150400) {
        item.duration = 0;
        item.begin_time = 2240150400;
        item.end_time = 2240150400;
        changed = true;
      }
    }
  }
  return changed;
}

function handleFeedIndex(doc) {
  const data = doc.data;
  if (!data || !Array.isArray(data.items)) return false;
  const kept = data.items.filter((item) => !isAdObject(item));
  if (kept.length === data.items.length) return false;
  data.items = kept;
  return true;
}

function handleShowTab(doc) {
  const data = doc.data;
  if (!data || typeof data !== "object") return false;
  let changed = false;

  if (Array.isArray(data.tab) && data.tab.length > 0) {
    const kept = data.tab.filter((t) => {
      if (!t || typeof t !== "object") return false;
      const key = String(t.tab_id || "").toLowerCase();
      return TOP_TAB_KEEP_IDS.has(Number(t.id)) || TOP_TAB_KEEP_KEYS.has(key);
    });
    if (kept.length > 0 && kept.length !== data.tab.length) {
      data.tab = kept;
      changed = true;
    }
  }

  if (Array.isArray(data.bottom) && data.bottom.length > 0) {
    const kept = data.bottom.filter((b) => {
      if (!b || typeof b !== "object") return false;
      const key = String(b.tab_id || "").toLowerCase();
      const uri = String(b.uri || "").toLowerCase();
      return (
        BOTTOM_KEEP_IDS.has(Number(b.id)) ||
        BOTTOM_KEEP_TAB_IDS.has(key) ||
        uri.includes("bilibili://main/home") ||
        uri.includes("bilibili://following/home") ||
        uri.includes("bilibili://user_center/mine")
      );
    });
    if (kept.length >= 2 && kept.length !== data.bottom.length) {
      data.bottom = kept;
      changed = true;
    }
  }

  if (Array.isArray(data.top) && data.top.length > 0) {
    const kept = data.top.filter((t) => {
      if (!t || typeof t !== "object") return false;
      const key = String(t.tab_id || "").toLowerCase();
      const name = String(t.name || "");
      return TOP_ICON_KEEP_IDS.has(Number(t.id)) || TOP_ICON_KEEP_KEYS.has(key) || TOP_ICON_KEEP_KEYS.has(name);
    });
    if (kept.length !== data.top.length) {
      data.top = kept;
      changed = true;
    }
  }

  if (data.top_left && typeof data.top_left === "object" && data.top_left.story_foreground_image) {
    delete data.top_left.story_foreground_image;
    changed = true;
  }

  return changed;
}

function handleTopActivity(doc) {
  if (!doc.data || typeof doc.data !== "object") return false;
  if (Object.keys(doc.data).length === 0) return false;
  doc.data = {};
  return true;
}

function handleAccountMine(doc) {
  const data = doc.data;
  if (!data || typeof data !== "object") return false;
  let changed = false;

  for (const key of ["vip_section_v2", "vip_section", "modular_vip_section", "live_tip", "answer"]) {
    if (data[key] && typeof data[key] === "object" && Object.keys(data[key]).length > 0) {
      data[key] = {};
      changed = true;
    }
  }

  if (Array.isArray(data.sections_v2)) {
    const keptSections = [];
    for (const sec of data.sections_v2) {
      if (!sec || typeof sec !== "object") continue;
      if (!Array.isArray(sec.items)) continue;
      const keptItems = sec.items.filter(
        (it) => it && (MINE_KEEP_IDS.has(Number(it.id)) || MINE_KEEP_TITLES.has(String(it.title || "")))
      );
      if (keptItems.length === 0) {
        changed = true;
        continue;
      }
      if (keptItems.length !== sec.items.length) changed = true;
      const nextSec = { ...sec, items: keptItems };
      if (nextSec.button && Object.keys(nextSec.button).length > 0) {
        nextSec.button = {};
        changed = true;
      }
      if (nextSec.up_title) {
        delete nextSec.up_title;
        changed = true;
      }
      keptSections.push(nextSec);
    }
    if (keptSections.length > 0 && (changed || keptSections.length !== data.sections_v2.length)) {
      data.sections_v2 = keptSections;
      changed = true;
    }
  }

  return changed;
}

function handleAccountMyInfo(doc) {
  const data = doc.data;
  if (!data || typeof data !== "object") return false;
  let changed = false;
  for (const key of ["live_tip", "vip_section", "vip_section_v2", "answer", "ad_info"]) {
    if (data[key] != null) {
      delete data[key];
      changed = true;
    }
  }
  return changed;
}

function handleSearchSquare(doc) {
  if (!Array.isArray(doc.data)) return false;
  const kept = doc.data.filter((m) => m && m.type === "history");
  if (kept.length === doc.data.length) return false;
  doc.data = kept;
  return true;
}

function handleSearchDefaultWords(doc) {
  const data = doc.data;
  if (!data || typeof data !== "object") return false;
  let changed = false;
  for (const key of ["show", "name", "goto", "url", "param"]) {
    if (data[key]) {
      data[key] = "";
      changed = true;
    }
  }
  return changed;
}

function handlePgcRecommend(doc) {
  const container = doc.result || doc.data;
  if (!container || typeof container !== "object") return false;
  let changed = false;
  for (const key of ["cards", "season", "items"]) {
    if (!Array.isArray(container[key])) continue;
    const kept = container[key].filter((c) => !(c && (c.type === 2 || isAdObject(c))));
    if (kept.length !== container[key].length) {
      container[key] = kept;
      changed = true;
    }
  }
  return changed;
}

function selectHandler(url) {
  const path = String(url || "").split("?")[0];
  if (/\/x\/v2\/splash\/list\/?$/i.test(path)) return handleSplashList;
  if (/\/x\/v2\/feed\/index(?:\/story)?\/?$/i.test(path)) return handleFeedIndex;
  if (/\/x\/resource\/show\/tab(?:\/v2)?\/?$/i.test(path)) return handleShowTab;
  if (/\/x\/resource\/top\/activity\/?$/i.test(path)) return handleTopActivity;
  if (/\/x\/v2\/account\/mine\/?$/i.test(path)) return handleAccountMine;
  if (/\/x\/v2\/account\/myinfo\/?$/i.test(path)) return handleAccountMyInfo;
  if (/\/x\/v2\/search\/square\/?$/i.test(path)) return handleSearchSquare;
  if (/\/x\/v2\/search\/defaultwords\/?$/i.test(path)) return handleSearchDefaultWords;
  if (/\/pgc\/season\/app\/related\/recommend\/?$/i.test(path)) return handlePgcRecommend;
  return null;
}

function transform(url, bodyText) {
  const handler = selectHandler(url);
  if (!handler) return { changed: false, body: bodyText };
  let parsed;
  try {
    parsed = parseSafeJson(bodyText);
  } catch (_) {
    return { changed: false, body: bodyText };
  }
  if (!parsed || !parsed.doc || (parsed.doc.code !== undefined && parsed.doc.code !== 0)) {
    return { changed: false, body: bodyText };
  }
  const changed = handler(parsed.doc);
  if (!changed) return { changed: false, body: bodyText };
  return { changed: true, body: stringifySafeJson(parsed.doc, parsed.hasWide) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { transform, selectHandler, isAdObject };
  return;
}

let result = {};
try {
  if (!$response.statusCode || Number($response.statusCode) === 200) {
    const out = transform($request.url, $response.body);
    if (out.changed) result = { body: out.body };
  }
} catch (_) {
  result = {};
}
$done(result);
})();
