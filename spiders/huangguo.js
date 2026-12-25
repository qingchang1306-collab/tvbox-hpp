const __meta = {
  id: 'huangguo',
  name: '黄果短剧',
  version: '1.0.0',
  protocol: 1,
  description: '黄果短剧站点源：首页、分类、搜索、详情、HLS 播放与图文。封面走站点公开的 AES-CBC 图片协议。',
  author: 'community',
  kind: 'source',
  mature: true,
  linkDomains: ['huangguoai.com', 'www.huangguoai.com', 'huangguoai.ai'],
  defaultHeaders: {
    Referer: 'https://huangguoai.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
  settings: [
    { key: 'preferHevc', type: 'switch', label: '优先 HEVC 线路', default: false },
  ],
};

const FALLBACK_ORIGIN = 'https://huangguoai.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const COVER_KEY_B64 = 'ZjVkOTY1ZGY3NTMzNjI3MA==';
const COVER_IV_B64 = 'OTdiNjAzOTRhYmMyZmJlMQ==';
const IMG_HOSTS = {
  'pic.drleao.cn': true,
  'pic.eanfog.cn': true,
  'pic.zdmhyg.cn': true,
  'pic.tuafjz.cn': true,
};
const STATIC_CATES = [
  { id: '24', label: 'AI短剧', route: 'ai-duanju' },
  { id: '25', label: 'AI漫剧', route: 'ai-manju' },
  { id: '26', label: 'AI换脸', route: 'ai-huanlian' },
  { id: '27', label: 'AI魔改', route: 'ai-mogai' },
];
const RANK_CATES = [
  { id: 'rank:hot', label: '热播榜', rank: 'hot' },
  { id: 'rank:recommend', label: '推荐榜', rank: 'recommend' },
  { id: 'rank:potential', label: '潜力榜', rank: 'potential' },
];
const SORTS = [
  { id: 'latest', label: '最新更新' },
  { id: 'hot', label: '当前热播' },
  { id: 'original', label: '独家原创' },
  { id: 'random', label: '随机推荐' },
];

const __factory = function (hg) {
  const preferHevc = hg.settings.get('preferHevc') === true;
  let cateCache = null;

  function origin() {
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return FALLBACK_ORIGIN;
  }

  function headers() {
    const o = origin();
    return {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': UA,
      Referer: o + '/',
      Origin: o,
    };
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function asData(res, label) {
    if (!res.ok) fail('UPSTREAM_ERROR', label + '暂时不可用（HTTP ' + res.status + '）');
    const body = res.data;
    if (!body || typeof body !== 'object') fail('UPSTREAM_CHANGED', label + '返回结构已变化');
    if (body.status === 0) fail('UPSTREAM_ERROR', body.msg || label + '失败');
    if (body.data !== undefined) return body.data;
    return body;
  }

  async function getJson(path, query, ctx, label) {
    const res = await hg.http.fetch({
      url: origin() + path,
      query,
      headers: headers(),
      responseType: 'json',
      timeoutMs: 15000,
      retry: 1,
      signal: ctx && ctx.signal,
    });
    return asData(res, label || path);
  }

  async function postJson(path, json, ctx, label) {
    const res = await hg.http.fetch({
      url: origin() + path,
      method: 'POST',
      headers: headers(),
      body: { json: json || {} },
      responseType: 'json',
      timeoutMs: 20000,
      signal: ctx && ctx.signal,
    });
    return asData(res, label || path);
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function nextCursor(pagination, page, itemCount) {
    if (pagination && typeof pagination === 'object') {
      const pages = Number(pagination.pages) || 0;
      const total = Number(pagination.total) || 0;
      const size = Number(pagination.size) || itemCount || 20;
      if (pages > 0) return page < pages ? String(page + 1) : null;
      if (total > 0) return page * size < total ? String(page + 1) : null;
    }
    if (itemCount >= 20) return String(page + 1);
    return null;
  }

  function parseTime(value) {
    if (value == null || value === '') return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value > 1e12 ? value : Math.floor(value * 1000);
    }
    const s = String(value).trim().replace(' ', 'T');
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : undefined;
  }

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }

  function coverRef(url) {
    if (!url) return undefined;
    const href = String(url);
    let host = '';
    try { host = new URL(href).hostname; } catch (_) { return href; }
    if (!IMG_HOSTS[host]) return href;
    return {
      url: href,
      transform: { type: 'aes-cbc', key: COVER_KEY_B64, iv: COVER_IV_B64, padding: 'none' },
    };
  }

  function tagList(tags) {
    if (!Array.isArray(tags)) return undefined;
    const out = [];
    for (let i = 0; i < tags.length && out.length < 20; i++) {
      const t = tags[i];
      const name = typeof t === 'string' ? t : (t && t.name);
      if (name) out.push(String(name));
    }
    return out.length ? out : undefined;
  }

  function authorOf(raw) {
    if (!raw || typeof raw !== 'object') return undefined;
    const id = raw.id != null ? String(raw.id) : '';
    const name = raw.name ? String(raw.name) : '';
    if (!id && !name) return undefined;
    const a = { id: id || name, name: name || id };
    const avatar = coverRef(raw.avatar);
    if (avatar) a.avatar = avatar;
    if (num(raw.followers) != null) a.followers = num(raw.followers);
    return a;
  }

  function videoItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = raw.id != null ? String(raw.id) : (raw.video_id != null ? String(raw.video_id) : '');
    if (!id) return null;
    const title = String(raw.title || '').trim();
    if (!title) return null;
    const episodeCount = num(raw.episode_count);
    const totalEpisodes = num(raw.total_episodes);
    const item = {
      id,
      title,
      type: 'short',
      entryEpisodeId: '1',
    };
    const cover = coverRef(raw.cover);
    if (cover) item.cover = cover;
    const desc = raw.description || raw.synopsis;
    if (desc) item.description = String(desc);
    const tags = tagList(raw.tags);
    if (tags) item.tags = tags;
    const score = num(raw.score);
    if (score != null) item.score = score;
    const publishedAt = parseTime(raw.created_at);
    if (publishedAt != null) {
      item.publishedAt = publishedAt;
      item.year = new Date(publishedAt).getFullYear();
    }
    if (raw.is_finished === true) item.status = 'finished';
    else if (raw.is_finished === false) item.status = 'ongoing';
    if (episodeCount != null) item.episodeCount = episodeCount;
    if (totalEpisodes != null && totalEpisodes > 0) item.totalEpisodes = totalEpisodes;
    const durationSec = num(raw.duration);
    if (durationSec != null) item.durationSec = durationSec;
    const likes = num(raw.like_count) || num(raw.metrics && raw.metrics.like);
    const favorites = num(raw.collect_count) || num(raw.metrics && raw.metrics.collect);
    const comments = num(raw.comment_count) || num(raw.metrics && raw.metrics.comment);
    const plays = num(raw.hot) || num(raw.metrics && raw.metrics.play);
    const stats = {};
    if (plays != null) stats.plays = plays;
    if (plays != null) stats.hot = plays;
    if (likes != null) stats.likes = likes;
    if (favorites != null) stats.favorites = favorites;
    if (comments != null) stats.comments = comments;
    if (Object.keys(stats).length) item.stats = stats;
    const author = authorOf(raw.author);
    if (author) item.author = author;
    if (raw.is_original) item.badge = '原创';
    else if (raw.is_hot) item.badge = '热播';
    else if (raw.rank != null) item.badge = '#' + raw.rank;
    return item;
  }

  function itemsOf(data) {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.list)) return data.list;
    if (Array.isArray(data.videos)) return data.videos;
    return [];
  }

  function mapVideos(data) {
    const out = [];
    const seen = {};
    const rows = itemsOf(data);
    for (let i = 0; i < rows.length; i++) {
      const item = videoItem(rows[i]);
      if (!item || seen[item.id]) continue;
      seen[item.id] = true;
      out.push(item);
    }
    return out;
  }

  function pageResult(data, cursor) {
    const page = pageOf(cursor);
    const items = mapVideos(data);
    const pagination = data && data.pagination;
    return {
      items,
      next: nextCursor(pagination, page, items.length),
      total: pagination && num(pagination.total),
    };
  }

  async function loadCates(ctx) {
    if (cateCache) return cateCache;
    try {
      const data = await getJson('/api/site/categories/video', undefined, ctx, '分类');
      const rows = itemsOf(data);
      const cats = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.id == null) continue;
        cats.push({
          id: String(row.id),
          label: String(row.name || row.title || row.id),
          route: row.route ? String(row.route) : undefined,
        });
      }
      if (cats.length) {
        cateCache = cats;
        return cats;
      }
    } catch (_) {}
    cateCache = STATIC_CATES.map(function (c) { return { id: c.id, label: c.label, route: c.route }; });
    return cateCache;
  }

  function routeOf(categoryId, cats) {
    for (let i = 0; i < cats.length; i++) {
      if (cats[i].id === categoryId) return cats[i].route;
    }
    for (let j = 0; j < STATIC_CATES.length; j++) {
      if (STATIC_CATES[j].id === categoryId) return STATIC_CATES[j].route;
    }
    return undefined;
  }

  function episodesFrom(detail) {
    const raw = detail && Array.isArray(detail.episodes) ? detail.episodes : [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const ep = raw[i];
      if (!ep || typeof ep !== 'object') continue;
      const no = num(ep.ep_num);
      if (no == null || no <= 0) continue;
      const e = {
        id: String(no),
        index: no,
        episodeNumber: no,
        label: String(no),
      };
      if (ep.title) e.title = String(ep.title);
      const dur = num(ep.duration);
      if (dur != null) e.durationSec = dur;
      if (ep.status === 0) {
        e.locked = true;
        e.lockReason = '暂不可播';
      }
      out.push(e);
    }
    out.sort(function (a, b) { return a.index - b.index; });
    if (out.length) return out;
    const count = num(detail && detail.episode_count) || 1;
    const fallback = [];
    for (let n = 1; n <= count; n++) {
      fallback.push({ id: String(n), index: n, episodeNumber: n, label: String(n) });
    }
    return fallback;
  }

  function streamEntry(url, opts) {
    const s = {
      url,
      kind: 'media',
      format: 'hls',
      headers: {
        Referer: origin() + '/',
        'User-Agent': UA,
      },
    };
    if (opts.codec) s.codec = opts.codec;
    if (opts.label) s.label = opts.label;
    if (opts.cdnKey && opts.cdnValue) s.headers[opts.cdnKey] = opts.cdnValue;
    return s;
  }

  async function listVideos(query, cursor, ctx, label) {
    const page = pageOf(cursor);
    const q = Object.assign({ page: page }, query || {});
    const data = await getJson('/api/videos', q, ctx, label || '列表');
    return pageResult(data, cursor);
  }

  return {
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站', url: FALLBACK_ORIGIN },
        ];
      },
    },

    home: {
      async getSections(params, ctx) {
        const cats = await loadCates(ctx);
        const latest = await listVideos(undefined, '1', ctx, '首页');
        let hotItems = [];
        try {
          const ranks = await getJson('/api/ranks/hot', undefined, ctx, '热播榜');
          hotItems = mapVideos(ranks).slice(0, 20);
        } catch (_) {}
        const bannerItems = latest.items.slice(0, 6).map(function (it) {
          const copy = Object.assign({}, it);
          if (!copy.backdrop && copy.cover) copy.backdrop = copy.cover;
          return copy;
        });
        const sections = [];
        if (bannerItems.length) {
          sections.push({ id: 'banner', title: '精选', layout: 'banner', imageAspect: 'portrait', items: bannerItems });
        }
        if (hotItems.length) {
          sections.push({ id: 'rank-hot', title: '热播榜', layout: 'row', imageAspect: 'portrait', items: hotItems });
        }
        sections.push({
          id: 'latest',
          title: '全部短剧',
          layout: 'grid',
          imageAspect: 'portrait',
          items: latest.items,
          more: true,
        });
        for (let i = 0; i < cats.length; i++) {
          const cat = cats[i];
          try {
            const page = await listVideos({ cate_id: cat.id }, '1', ctx, cat.label);
            if (page.items.length) {
              sections.push({
                id: 'cate-' + cat.id,
                title: cat.label,
                layout: 'row',
                imageAspect: 'portrait',
                items: page.items,
                more: true,
              });
            }
          } catch (_) {}
        }
        return { items: sections, next: null };
      },

      async listSection(params, ctx) {
        const id = String(params.sectionId || '');
        if (id === 'latest') return listVideos(undefined, params.cursor, ctx, '全部短剧');
        if (id.indexOf('cate-') === 0) {
          return listVideos({ cate_id: id.slice(5) }, params.cursor, ctx, '分类');
        }
        if (id.indexOf('rank-') === 0) {
          const type = id.slice(5) || 'hot';
          const data = await getJson('/api/ranks/' + type, undefined, ctx, '榜单');
          return { items: mapVideos(data), next: null };
        }
        return { items: [], next: null };
      },
    },

    feed: {
      async list(params, ctx) {
        return listVideos(undefined, params.cursor, ctx, '信息流');
      },
    },

    catalog: {
      async getCategories(params, ctx) {
        const cats = await loadCates(ctx);
        const tree = [{ id: 'all', label: '全部' }];
        for (let i = 0; i < cats.length; i++) {
          tree.push({
            id: cats[i].id,
            label: cats[i].label,
            sorts: SORTS,
          });
        }
        tree.push({
          id: 'ranks',
          label: '排行榜',
          children: RANK_CATES.map(function (c) { return { id: c.id, label: c.label }; }),
        });
        return tree;
      },

      getFilters(params) {
        const id = String(params.categoryId || '');
        if (id === 'all' || /^\d+$/.test(id)) return { sorts: SORTS };
        return {};
      },

      async list(params, ctx) {
        const id = String(params.categoryId || 'all');
        const sort = params.sort || 'latest';
        if (id === 'ranks' || id.indexOf('rank:') === 0) {
          const type = id === 'ranks' ? 'hot' : id.slice(5);
          const data = await getJson('/api/ranks/' + (type || 'hot'), undefined, ctx, '榜单');
          return { items: mapVideos(data), next: null };
        }
        if (id === 'all' && (!sort || sort === 'latest')) {
          return listVideos(undefined, params.cursor, ctx, '全部');
        }
        const cats = await loadCates(ctx);
        const route = routeOf(id, cats);
        if (route && sort && sort !== 'latest') {
          const page = pageOf(params.cursor);
          const data = await getJson(
            '/api/videos/category/' + route,
            { page, size: 20, sort },
            ctx,
            '分类',
          );
          return pageResult(data, params.cursor);
        }
        const query = {};
        if (id !== 'all') query.cate_id = id;
        return listVideos(query, params.cursor, ctx, '分类');
      },
    },

    search: {
      async search(params, ctx) {
        const query = String(params.query || '').trim();
        if (!query) return { items: [], next: null };
        const page = pageOf(params.cursor);
        const data = await getJson('/api/search', { q: query, page, size: 20 }, ctx, '搜索');
        return pageResult(data, params.cursor);
      },

      async trending(params, ctx) {
        try {
          const data = await getJson('/api/search/hot', undefined, ctx, '热搜');
          const rows = itemsOf(data);
          const words = [];
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const word = typeof row === 'string' ? row : (row && (row.word || row.name || row.keyword || row.tag));
            if (word) words.push(String(word));
          }
          return words;
        } catch (_) {
          return [];
        }
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = String(params.id || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const data = await getJson('/api/videos/' + encodeURIComponent(id), undefined, ctx, '详情');
        if (!data || typeof data !== 'object') fail('UPSTREAM_CHANGED', '详情结构已变化');
        const item = videoItem(Object.assign({ id }, data));
        if (!item) fail('NOT_FOUND', '内容不存在');
        const counts = data.counts && typeof data.counts === 'object' ? data.counts : null;
        if (counts) {
          item.stats = item.stats || {};
          if (num(counts.like) != null) item.stats.likes = num(counts.like);
          if (num(counts.collect) != null) item.stats.favorites = num(counts.collect);
          if (num(counts.comment) != null) item.stats.comments = num(counts.comment);
          if (num(counts.hot) != null) {
            item.stats.hot = num(counts.hot);
            item.stats.plays = num(counts.hot);
          }
        }
        const interaction = data.interaction;
        if (interaction && typeof interaction === 'object') {
          item.interaction = {
            liked: !!interaction.liked,
            favorited: !!interaction.collected,
          };
        }
        const people = [];
        if (Array.isArray(data.actors)) {
          for (let i = 0; i < data.actors.length; i++) {
            const a = data.actors[i];
            const name = typeof a === 'string' ? a : (a && a.name);
            if (name) people.push({ name: String(name), role: '演员' });
          }
        }
        const eps = episodesFrom(data);
        const detail = Object.assign({}, item, {
          playlists: [{ id: 'main', label: '正片', kind: 'main', episodes: eps }],
        });
        if (people.length) detail.people = people;
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const mediaId = String(params.mediaId || '').trim();
        const episodeId = String(params.episodeId || '1').trim();
        if (!mediaId) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const ep = parseInt(episodeId, 10);
        if (!Number.isFinite(ep) || ep <= 0) fail('INVALID_ARGUMENT', '分集无效');
        const data = await postJson(
          '/api/videos/' + encodeURIComponent(mediaId) + '/episodes/' + ep + '/playback',
          {},
          ctx,
          '播放',
        );
        const streamsRaw = data && data.streams;
        if (!streamsRaw || typeof streamsRaw !== 'object') fail('UPSTREAM_CHANGED', '播放结构已变化');
        const cdn = data.cdn && typeof data.cdn === 'object' ? data.cdn : {};
        const cdnKey = cdn.authKey ? String(cdn.authKey) : '';
        const cdnValue = cdn.authValue ? String(cdn.authValue) : '';
        const codecs = Array.isArray(params.codecs) ? params.codecs : [];
        const wantHevc = preferHevc || codecs[0] === 'hevc';
        const order = wantHevc ? ['hevc', 'main', 'preview'] : ['main', 'hevc', 'preview'];
        const seen = {};
        const streams = [];
        for (let i = 0; i < order.length; i++) {
          const key = order[i];
          const url = streamsRaw[key];
          if (typeof url !== 'string' || !url || seen[url]) continue;
          seen[url] = true;
          streams.push(streamEntry(url, {
            codec: key === 'hevc' ? 'hevc' : 'h264',
            label: key === 'hevc' ? 'HEVC' : (key === 'preview' ? '预览' : '主线'),
            cdnKey,
            cdnValue,
          }));
        }
        if (!streams.length) fail('CONTENT_LOCKED', '未拿到播放地址');
        return {
          streams,
          expiresAt: Date.now() + 8 * 60 * 1000,
        };
      },

      matchUrl(params) {
        const raw = String(params.url || '');
        let u;
        try { u = new URL(raw); } catch (_) { return null; }
        const host = u.hostname.replace(/^www\./, '');
        if (host !== 'huangguoai.com' && host !== 'huangguoai.ai') return null;
        const path = u.pathname;
        let m = path.match(/\/(?:detail|video|play)\/(\d+)/);
        if (!m) m = path.match(/\/(\d+)\/?$/);
        const id = (m && m[1]) || u.searchParams.get('v') || u.searchParams.get('id');
        if (!id) return null;
        const ep = u.searchParams.get('ep') || (path.match(/ep-(\d+)/) || [])[1];
        const out = { mediaId: String(id) };
        if (ep) out.episodeId = String(ep);
        return out;
      },
    },

    articles: {
      async list(params, ctx) {
        const page = pageOf(params.cursor);
        const data = await getJson('/api/posts', { page, size: 20 }, ctx, '图文');
        const rows = itemsOf(data);
        const items = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.id == null) continue;
          const it = {
            id: String(row.id),
            title: String(row.title || row.content || '帖子'),
          };
          const cover = coverRef(row.cover);
          if (cover) it.cover = cover;
          const summary = row.content || row.text || row.description || row.desc;
          if (summary) it.summary = String(summary).slice(0, 500);
          const tags = tagList(row.tags);
          if (tags) it.tags = tags;
          const author = authorOf(row.author) || (row.author_name ? { id: String(row.author_name), name: String(row.author_name) } : undefined);
          if (author) it.author = author;
          const publishedAt = parseTime(row.created_at || row.published_at);
          if (publishedAt != null) it.publishedAt = publishedAt;
          const likes = num(row.like_count);
          const comments = num(row.comment_count);
          if (likes != null || comments != null) {
            it.stats = {};
            if (likes != null) it.stats.likes = likes;
            if (comments != null) it.stats.comments = comments;
          }
          if (row.video_id != null) it.mediaId = String(row.video_id);
          items.push(it);
        }
        return {
          items,
          next: nextCursor(data && data.pagination, page, items.length),
          total: data && data.pagination && num(data.pagination.total),
        };
      },

      async getDetail(params, ctx) {
        const id = String(params.id || '').trim();
        if (!id) fail('INVALID_ARGUMENT', '缺少图文 ID');
        const data = await getJson('/api/posts/' + encodeURIComponent(id), undefined, ctx, '图文详情');
        if (!data || typeof data !== 'object') fail('NOT_FOUND', '图文不存在');
        const title = String(data.title || '帖子');
        const detail = { id, title };
        const cover = coverRef(data.cover);
        if (cover) detail.cover = cover;
        const html = data.content_html || data.content || data.html;
        const text = data.content_text || data.desc || data.text || data.content;
        if (typeof html === 'string' && /<[a-z][\s\S]*>/i.test(html)) detail.contentHtml = html;
        else if (text) detail.contentText = String(text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const tags = tagList(data.tags);
        if (tags) detail.tags = tags;
        const author = authorOf(data.author);
        if (author) detail.author = author;
        const publishedAt = parseTime(data.created_at || data.published_at);
        if (publishedAt != null) detail.publishedAt = publishedAt;
        if (data.video_id != null) detail.mediaId = String(data.video_id);
        try {
          const play = await postJson('/api/posts/' + encodeURIComponent(id) + '/playback', {}, ctx, '图文播放');
          const videos = play && Array.isArray(play.videos) ? play.videos : [];
          const streams = [];
          for (let i = 0; i < videos.length; i++) {
            const v = videos[i];
            const url = typeof v === 'string' ? v : (v && v.url);
            if (typeof url !== 'string' || !url) continue;
            const isMp4 = /\.mp4(\?|$)/i.test(url);
            streams.push({
              url,
              kind: 'media',
              format: isMp4 ? 'progressive' : 'hls',
              label: '第' + (i + 1) + '段',
              headers: { Referer: origin() + '/', 'User-Agent': UA },
            });
          }
          if (streams.length) detail.streams = streams;
        } catch (_) {}
        return detail;
      },
    },

    comments: {
      async list(params, ctx) {
        const target = params.target || {};
        if (target.kind === 'replies') fail('UNSUPPORTED', '暂不支持评论回复列表');
        if (target.kind !== 'media') fail('UNSUPPORTED', '仅支持作品评论');
        const mediaId = String(target.mediaId || '').trim();
        if (!mediaId) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const page = pageOf(params.cursor);
        const query = { page };
        if (target.episodeId) query.ep = target.episodeId;
        const data = await getJson(
          '/api/videos/' + encodeURIComponent(mediaId) + '/comments',
          query,
          ctx,
          '评论',
        );
        const rows = itemsOf(data);
        const items = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.id == null) continue;
          const c = {
            id: String(row.id),
            author: {
              id: row.user_id != null ? String(row.user_id) : undefined,
              name: String(row.nickname || row.author || '用户'),
            },
            text: String(row.text || row.content || ''),
          };
          const avatar = coverRef(row.avatar);
          if (avatar) c.author.avatar = avatar;
          const createdAt = parseTime(row.created_at);
          if (createdAt != null) c.createdAt = createdAt;
          if (num(row.like_count) != null) c.likes = num(row.like_count);
          if (row.liked != null) c.liked = !!row.liked;
          if (num(row.reply_count) != null) c.replyCount = num(row.reply_count);
          if (row.is_pinned) c.pinned = true;
          if (row.ip_region) c.region = String(row.ip_region);
          if (Array.isArray(row.reply_list) && row.reply_list.length) {
            c.replies = row.reply_list.slice(0, 5).map(function (r) {
              return {
                id: String(r.id),
                author: { name: String(r.nickname || '用户') },
                text: String(r.text || r.content || ''),
              };
            });
          }
          items.push(c);
        }
        return {
          items,
          next: nextCursor(data && data.pagination, page, items.length),
        };
      },

      async send(params, ctx) {
        const target = params.target || {};
        if (target.kind !== 'media') fail('UNSUPPORTED', '仅支持作品评论');
        const mediaId = String(target.mediaId || '').trim();
        const text = String(params.text || '').trim();
        if (!mediaId || !text) fail('INVALID_ARGUMENT', '评论内容为空');
        try {
          const data = await postJson(
            '/api/videos/' + encodeURIComponent(mediaId) + '/comments',
            { content: text },
            ctx,
            '发表评论',
          );
          if (data && data.id != null) {
            return {
              id: String(data.id),
              author: { name: String(data.nickname || '我') },
              text: String(data.text || data.content || text),
            };
          }
        } catch (err) {
          if (err && (err.code === 'UPSTREAM_ERROR' || err.code === 'AUTH_REQUIRED')) {
            fail('AUTH_REQUIRED', '发表评论需要登录上游账号');
          }
          throw err;
        }
      },
    },
  };
}


// ===== HPP -> XPTV adapter (for TVBox clients with XPTV script support, e.g. xiugou-tv) =====
function __PluginError(code, message, opts){ var e=new Error(message||code); e.code=code; if(opts) for(var k in opts) e[k]=opts[k]; return e; }
var __store = {};
function __utf8enc(s){ s=String(s); var b=[]; for(var i=0;i<s.length;i++){ var c=s.charCodeAt(i); if(c<128) b.push(c); else if(c<2048){b.push(192|(c>>6),128|(c&63));} else if(c>=55296&&c<56320&&i+1<s.length){ var c2=s.charCodeAt(++i); var cp=65536+((c-55296)*1024)+(c2-56320); b.push(240|(cp>>18),128|((cp>>12)&63),128|((cp>>6)&63),128|(cp&63)); } else b.push(224|(c>>12),128|((c>>6)&63),128|(c&63)); } return new Uint8Array(b); }
function __utf8dec(b){ var s=''; for(var i=0;i<b.length;){ var c=b[i++]; if(c<128) s+=String.fromCharCode(c); else if(c<224) s+=String.fromCharCode(((c&31)<<6)|(b[i++]&63)); else if(c<240) s+=String.fromCharCode(((c&15)<<12)|((b[i++]&63)<<6)|(b[i++]&63)); else { var cp=((c&7)<<18)|((b[i++]&63)<<12)|((b[i++]&63)<<6)|(b[i++]&63); cp-=65536; s+=String.fromCharCode(55296+(cp>>10),56320+(cp&1023)); } } return s; }
function __bytes(x){ return typeof x==='string' ? __utf8enc(x) : (x instanceof Uint8Array ? x : new Uint8Array(x)); }
var __B64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function __b64enc(x){ var b=__bytes(x),s=''; for(var i=0;i<b.length;i+=3){ var a=b[i],c=i+1<b.length?b[i+1]:0,d=i+2<b.length?b[i+2]:0; s+=__B64[a>>2]+__B64[((a&3)<<4)|(c>>4)]+(i+1<b.length?__B64[((c&15)<<2)|(d>>6)]:'=')+(i+2<b.length?__B64[d&63]:'='); } return s; }
function __b64dec(t){ t=String(t).replace(/-/g,'+').replace(/_/g,'/').replace(/[^A-Za-z0-9+/]/g,''); var b=[]; for(var i=0;i<t.length;i+=4){ var a=__B64.indexOf(t[i]),c=__B64.indexOf(t[i+1]||'A'),d=__B64.indexOf(t[i+2]||'A'),e=__B64.indexOf(t[i+3]||'A'); b.push((a<<2)|(c>>4)); if(t[i+2]) b.push(((c&15)<<4)|(d>>2)); if(t[i+3]) b.push(((d&3)<<6)|e); } return new Uint8Array(b); }
var __hg = {
  PluginError: __PluginError,
  env: { protocol: 1, platform: 'tvbox-xptv', app: { name: 'TVBox', version: 'adapter' }, features: [], media: { codecs: ['h264','hevc'] } },
  endpoint: { current: null, url: function(p){ return p; } },
  settings: { get: function(k){ var s=(__meta.settings||[]).filter(function(x){return x.key===k;})[0]; return s ? s.default : undefined; }, getAll: function(){ return {}; } },
  log: { debug:function(){}, info:function(){}, warn:function(){}, error:function(){} },
  storage: {
    get: function(k){ return Promise.resolve(__store[k]); },
    set: function(k,v){ __store[k]=v; return Promise.resolve(); },
    delete: function(k){ delete __store[k]; return Promise.resolve(); },
    keys: function(p){ return Promise.resolve(Object.keys(__store).filter(function(k){return !p||k.indexOf(p)===0;})); },
    clear: function(){ __store={}; return Promise.resolve(); }
  },
  cookies: { get:function(){return Promise.resolve([]);}, set:function(){return Promise.resolve();}, clear:function(){return Promise.resolve();} },
  codec: {
    base64Encode: __b64enc, base64Decode: __b64dec,
    hexEncode: function(x){ return Array.prototype.map.call(__bytes(x),function(b){return ('0'+b.toString(16)).slice(-2);}).join(''); },
    hexDecode: function(t){ var b=new Uint8Array(t.length/2); for(var i=0;i<b.length;i++) b[i]=parseInt(t.substr(i*2,2),16); return b; },
    utf8Encode: __utf8enc, utf8Decode: __utf8dec,
    decodeText: function(b){ return __utf8dec(b); }
  },
  crypto: {
    digest: function(){ throw __PluginError('UNSUPPORTED','sync digest not available in adapter'); },
    hmac: function(){ throw __PluginError('UNSUPPORTED','hmac not available in adapter'); },
    aesEncrypt: function(){ throw __PluginError('UNSUPPORTED','aes not available in adapter'); },
    aesDecrypt: function(){ throw __PluginError('UNSUPPORTED','aes not available in adapter'); },
    randomBytes: function(n){ var b=new Uint8Array(n); for(var i=0;i<n;i++) b[i]=Math.floor(Math.random()*256); return b; },
    randomUUID: function(){ return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=Math.random()*16|0;return (c=='x'?r:(r&0x3|0x8)).toString(16);}); }
  },
  html: { parse: function(){ throw __PluginError('UNSUPPORTED','html.parse not available in adapter'); } },
  webview: { open: function(){ return Promise.reject(__PluginError('UNSUPPORTED','webview not available')); } },
  http: {
    fetch: function(r){
      var url=r.url;
      if (r.query) { var qs=Object.keys(r.query).filter(function(k){return r.query[k]!==undefined;}).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(r.query[k]);}).join('&'); if(qs) url+=(url.indexOf('?')>=0?'&':'?')+qs; }
      var headers={}; var dh=__meta.defaultHeaders||{}; for(var k in dh) headers[k]=dh[k]; var rh=r.headers||{}; for(var k2 in rh) headers[k2]=rh[k2];
      var body;
      if (r.body!==undefined) {
        if (typeof r.body==='string') body=r.body;
        else if (r.body.json!==undefined) { body=JSON.stringify(r.body.json); if(!headers['Content-Type']) headers['Content-Type']='application/json'; }
        else if (r.body.form) { body=Object.keys(r.body.form).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(r.body.form[k]);}).join('&'); if(!headers['Content-Type']) headers['Content-Type']='application/x-www-form-urlencoded'; }
      }
      var method=(r.method||'GET').toLowerCase();
      var p = method==='get' ? $fetch.get(url,{headers:headers}) : $fetch[method](url,body,{headers:headers});
      return p.then(function(res){
        var text = typeof res.data==='string' ? res.data : JSON.stringify(res.data);
        var data=text;
        if (r.responseType==='json') { try { data=JSON.parse(text); } catch(e){ throw __PluginError('UPSTREAM_CHANGED','response is not JSON'); } }
        else if (r.responseType==='bytes') data=__utf8enc(text);
        return { status: res.status, ok: res.status>=200&&res.status<300, url: res.url||url, headers: res.headers||{}, setCookies: [], data: data, fromCache: false };
      });
    }
  }
};
var __plugin=null;
function __getPlugin(){ if(__plugin) return Promise.resolve(__plugin); return Promise.resolve(__factory(__hg)).then(function(p){ __plugin=p; return p; }); }
var __ctx={ signal: undefined };
function __card(it){ return { vod_id: String(it.id), vod_name: it.title||'', vod_pic: (it.cover&&(it.cover.url||it.cover))||'', vod_remarks: it.badge||(it.episodeCount?('共'+it.episodeCount+'集'):'')||'', ext: { id: String(it.id) } }; }
async function getConfig(){
  var tabs=[{name:'全部',ext:{id:'all'}},{name:'AI短剧',ext:{id:'24'}},{name:'AI漫剧',ext:{id:'25'}},{name:'AI换脸',ext:{id:'26'}},{name:'AI魔改',ext:{id:'27'}}];
  try {
    var p=await __getPlugin();
    if (p.catalog&&p.catalog.getCategories) { var cats=await p.catalog.getCategories({},__ctx); if(cats&&cats.length) tabs=cats.map(function(c){ return { name: c.label||c.name||String(c.id), ext: { id: String(c.id) } }; }); }
  } catch(e) { tabs=[{name:'错误:'+String(e&&e.message||e),ext:{id:'all'}}]; }
  return JSON.stringify({ tabs: tabs });
}
async function getCards(ext){
  var a=typeof ext==='string'?JSON.parse(ext):(ext||{});
  var p=await __getPlugin();
  try {
    var r=await p.catalog.list({ categoryId: String(a.id), cursor: String(a.page||1) },__ctx);
    return JSON.stringify({ list: (r.items||[]).map(__card) });
  } catch(e) {
    return JSON.stringify({ list: [{ vod_id:'err', vod_name:'加载失败: '+String(e&&e.message||e), vod_pic:'', vod_remarks:'', ext:{id:'all'} }] });
  }
}
async function getTracks(ext){
  var a=typeof ext==='string'?JSON.parse(ext):(ext||{});
  var p=await __getPlugin();
  var d=await p.media.getDetail({ id: String(a.id) },__ctx);
  var list=(d.playlists||[]).map(function(pl){
    return { title: pl.title||pl.label||'播放', tracks: (pl.episodes||[]).map(function(ep){
      return { name: ep.label||ep.title||String(ep.id), ext: { mediaId: String(a.id), episodeId: String(ep.id), playlistId: pl.id } };
    }) };
  });
  return JSON.stringify({ list: list });
}
async function getPlayinfo(ext){
  var a=typeof ext==='string'?JSON.parse(ext):(ext||{});
  var p=await __getPlugin();
  var r=await p.media.resolvePlayback({ mediaId:a.mediaId, episodeId:a.episodeId, playlistId:a.playlistId, reason:'play', codecs:['h264','hevc'] },__ctx);
  var s=(r.streams||[]).filter(function(x){return x.kind==='media';})[0]||(r.streams||[])[0]||{};
  return JSON.stringify({ urls: s.url?[s.url]:[], headers: s.headers?[s.headers]:[] });
}
async function search(ext){
  var a=typeof ext==='string'?JSON.parse(ext):(ext||{});
  var p=await __getPlugin();
  if(!p.search||!p.search.search) return JSON.stringify({ list: [] });
  var r=await p.search.search({ query: a.text||a.wd||'', cursor: String(a.page||1) },__ctx);
  return JSON.stringify({ list: (r.items||[]).map(__card) });
}
