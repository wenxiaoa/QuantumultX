'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../../Bilibili/app-json-v1.js');

// 1. Splash list
{
  const input = {
    code: 0,
    data: {
      max_time: 5,
      min_interval: 300,
      pull_interval: 900,
      show: [{ id: 1 }],
      list: [{ id: 101, duration: 3, begin_time: 1700000000, end_time: 1800000000 }],
    },
  };
  const out = api.transform('/x/v2/splash/list?build=1', JSON.stringify(input));
  assert.equal(out.changed, true);
  const doc = JSON.parse(out.body);
  assert.equal(doc.data.max_time, 0);
  assert.deepEqual(doc.data.show, []);
  assert.equal(doc.data.list[0].duration, 0);
  assert.equal(doc.data.list[0].begin_time, 2240150400);
}

// 2. Feed index + 64-bit integer preservation
{
  const raw =
    '{"code":0,"data":{"items":[' +
    '{"idx":1766400000123456789,"card_goto":"av","title":"Normal Video"},' +
    '{"idx":1766400000123456790,"card_goto":"ad_web_s","ad_info":{"creative_id":1}},' +
    '{"idx":1766400000123456791,"card_goto":"banner","banner_item":[{"id":9}]}' +
    ']}}';
  const out = api.transform('/x/v2/feed/index?idx=0', raw);
  assert.equal(out.changed, true);
  assert(out.body.includes('1766400000123456789'), 'must preserve exact 64-bit integer');
  const doc = JSON.parse(out.body);
  assert.equal(doc.data.items.length, 1);
  assert.equal(doc.data.items[0].title, 'Normal Video');
}

// 3. Show tab (top / bottom / top-right)
{
  const input = {
    code: 0,
    data: {
      tab: [
        { id: 39, tab_id: 'live', name: '直播' },
        { id: 40, tab_id: 'recommend', name: '推荐' },
        { id: 999, tab_id: 'promo_event', name: '双十二活动' },
      ],
      bottom: [
        { id: 177, tab_id: 'home', name: '首页' },
        { id: 178, tab_id: 'publish', name: '发布' },
        { id: 179, tab_id: 'dynamic', name: '动态' },
        { id: 180, tab_id: 'mall', name: '会员购' },
        { id: 181, tab_id: 'mine', name: '我的' },
      ],
      top: [
        { id: 176, tab_id: 'message', name: '消息' },
        { id: 175, tab_id: 'game', name: '游戏中心' },
      ],
    },
  };
  const out = api.transform('/x/resource/show/tab/v2?build=1', JSON.stringify(input));
  assert.equal(out.changed, true);
  const doc = JSON.parse(out.body);
  assert.deepEqual(doc.data.tab.map((x) => x.tab_id), ['live', 'recommend']);
  assert.deepEqual(doc.data.bottom.map((x) => x.tab_id), ['home', 'dynamic', 'mine']);
  assert.deepEqual(doc.data.top.map((x) => x.tab_id), ['message']);
}

// 4. Account mine
{
  const input = {
    code: 0,
    data: {
      vip_section_v2: { title: '大会员促销' },
      live_tip: { text: '直播中' },
      sections_v2: [
        {
          items: [
            { id: 396, title: '离线缓存' },
            { id: 397, title: '历史记录' },
            { id: 398, title: '我的收藏' },
            { id: 399, title: '稍后再看' },
          ],
        },
        {
          title: '创作中心',
          button: { text: '发布' },
          items: [{ id: 500, title: '创作首页' }],
        },
        {
          title: '更多服务',
          items: [
            { id: 407, title: '联系客服' },
            { id: 410, title: '设置' },
            { id: 600, title: '免流量服务' },
          ],
        },
      ],
    },
  };
  const out = api.transform('/x/v2/account/mine?build=1', JSON.stringify(input));
  assert.equal(out.changed, true);
  const doc = JSON.parse(out.body);
  assert.deepEqual(doc.data.vip_section_v2, {});
  assert.equal(doc.data.sections_v2.length, 2);
  assert.deepEqual(doc.data.sections_v2[1].items.map((x) => x.id), [407, 410]);
}

// 5. Search square & defaultwords
{
  const sq = api.transform(
    '/x/v2/search/square?limit=10',
    JSON.stringify({ code: 0, data: [{ type: 'history' }, { type: 'trending' }, { type: 'recommend' }] })
  );
  assert.equal(sq.changed, true);
  assert.deepEqual(JSON.parse(sq.body).data, [{ type: 'history' }]);

  const dw = api.transform(
    '/x/v2/search/defaultwords?build=1',
    JSON.stringify({ code: 0, data: { show: '推广词', name: '推广词', goto: 'av', url: 'bilibili://video/1' } })
  );
  assert.equal(dw.changed, true);
  assert.equal(JSON.parse(dw.body).data.show, '');
}

// 6. Top activity & PGC recommend
{
  const act = api.transform(
    '/x/resource/top/activity?build=1',
    JSON.stringify({ code: 0, data: { online: { icon: 'promo' } } })
  );
  assert.equal(act.changed, true);
  assert.deepEqual(JSON.parse(act.body).data, {});

  const pgc = api.transform(
    '/pgc/season/app/related/recommend?season_id=1',
    JSON.stringify({ code: 0, result: { cards: [{ type: 1, title: '番剧' }, { type: 2, title: '广告' }] } })
  );
  assert.equal(pgc.changed, true);
  assert.equal(JSON.parse(pgc.body).result.cards.length, 1);
}

// 7. Fail-open checks
for (const [url, body] of [
  ['/x/v2/feed/index', 'not json'],
  ['/x/v2/feed/index', '{"code":-400,"data":{"items":[]}}'],
  ['/x/v2/unknown', '{"code":0,"data":{}}'],
]) {
  const out = api.transform(url, body);
  assert.equal(out.changed, false);
  assert.equal(out.body, body);
}

// 8. Config integrity checks
const conf = fs.readFileSync(path.join(__dirname, '../../BilibiliAds.conf'), 'utf8');
assert(!conf.includes('ddgksf2013'), 'BilibiliAds.conf should not depend on external ddgksf2013 scripts');
const hostnameLine = conf.split('\n').find((l) => l.trim().startsWith('hostname'));
assert(hostnameLine && !hostnameLine.includes('grpc.bili'), 'hostname must not MITM grpc.biliapi.net');
assert(conf.includes('Bilibili/app-json-v1.js'), 'BilibiliAds.conf must reference Bilibili/app-json-v1.js');
assert(conf.includes('Bilibili/video-page-v1.js'), 'BilibiliAds.conf must reference Bilibili/video-page-v1.js');

console.log('Passed all 8 Bilibili app-json-v1 test suites and BilibiliAds.conf checks.');
