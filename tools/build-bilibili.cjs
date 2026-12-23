'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const base = 'https://raw.githubusercontent.com/wenxiaoa/QuantumultX/master';
const videoScript = base + '/Bilibili/video-page-v1.js';
const appJsonScript = base + '/Bilibili/app-json-v1.js';

const lines = [
  '# 哔哩哔哩净化 | v1.1.0 | Quantumult X',
  '# 添加到重写资源并关闭资源解析器。',
  '# 说明：grpc.biliapi.net / grpc.bilibili.com 不加入 hostname，避免 QX MITM 破坏原生 gRPC 评论流导致评论加载失败或卡顿。',
  '',
  'hostname = app.bilibili.com, app.biliapi.net, app.biliapi.com, api.bilibili.com, api.bilibili.net, api.biliapi.com, api.biliapi.net',
  '',
  '# ---- 播放页去广告（自研 video-page-v1.js）----',
  `^https?://(?:app\\.bilibili\\.com|app\\.biliapi\\.(?:com|net)|grpc\\.biliapi\\.net|grpc\\.bilibili\\.com)(?::443)?/bilibili\\.app\\.(?:view\\.v1\\.View/(?:View|TFInfo|RelatesFeed|PlayerRelates|ContinuousPlay|ViewProgress)|viewunite\\.v1\\.View/(?:View|RelatesFeed|AIRelateAsync|ViewProgress|PlayPause|ViewEndPage)|playerunite\\.v1\\.Player/PlayViewUnite)(?:\\?|$) url script-response-body ${videoScript}`,
  `^https?://(?:app\\.bilibili\\.com|app\\.biliapi\\.(?:com|net))(?::443)?/x/v2/(?:view|feed/index/relate/story)/?(?:\\?|$) url script-response-body ${videoScript}`,
  `^https?://api\\.(?:bilibili\\.com|biliapi\\.net)(?::443)?/x/web-interface/(?:archive/related|view/detail)/?(?:\\?|$) url script-response-body ${videoScript}`,
  '',
  '# ---- 开屏 / 首页 / 导航栏 / 我的 / 搜索 / 番剧推荐（自研 app-json-v1.js）----',
  '^https?://app\\.bilibili\\.com/x/v2/splash/show(?:\\?|$) url reject-200',
  `^https?://app\\.bilibili\\.com/x/v2/splash/list(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/v2/feed/index(?:/story)?(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/resource/show/tab(?:/v2)?(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/resource/top/activity(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/v2/account/mine(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/v2/account/myinfo(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://app\\.bilibili\\.com/x/v2/search/(?:square|defaultwords)(?:\\?|$) url script-response-body ${appJsonScript}`,
  `^https?://api\\.bili(?:api|bili)\\.(?:net|com)/pgc/season/app/related/recommend(?:\\?|$) url script-response-body ${appJsonScript}`,
  '',
];

fs.writeFileSync(path.join(root, 'BilibiliAds.conf'), lines.join('\n'), 'utf8');
console.log('Built BilibiliAds.conf (v1.1.0) with self-hosted Bilibili/video-page-v1.js and Bilibili/app-json-v1.js.');
