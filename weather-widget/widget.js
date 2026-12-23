// 天気ウィジェット（公開用の見本は東京）。場所を変えるときは PLACE の 3 つの値だけを書き換える。
const PLACE = { name: "東京", lat: 35.68, lon: 139.76 }, ZONE = "Asia/Tokyo", HOUR = 3600000;
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically, TNUM = { fontFeatureSettings: "tnum" };
const PHOTOS = "https://raw.githubusercontent.com/AtsushiTamashiro/AtsushiTamashiro/2bc108e180dd7c19b68a3091d5ba0233ec32e9e6/weather-widget/photos/", RATIO = 1000 / 780;   // ミニチュアの写真。背景色は下の ground と同じ
const DAY = { ink: "#14242E", soft: "#2C4654", accent: "#9C2A12", onAccent: "#FFFFFF" }, NIGHT = { ink: "#F4F1EA", soft: "#B9C3D6", accent: "#FFC48A", onAccent: "#1C2740", ground: "#1C2740", box: "#2A3757", track: "#465679" };
const LOOKS = { clear: { ...DAY, ground: "#CFE3EE", box: "#E6F1F7", track: "#B3CAD7" }, partly: { ...DAY, ground: "#CFE3EE", box: "#E6F1F7", track: "#B3CAD7" }, cloudy: { ...DAY, ground: "#D3DADF", box: "#E8ECEF", track: "#B8C2C9" }, rain: { ...DAY, ground: "#C3CDD5", box: "#DCE3E8", track: "#A7B5C0" }, snow: { ...DAY, ground: "#DAE4EB", box: "#EDF3F7", track: "#B9C8D3" } };

const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '\u2E7F' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const hero = (K, value, room, m = M, most = 34) => say(value, heroSize(value, room, most), Bold, K.ink, m, { maxLines: 2 });
const well = (K, m, ...kids) => Column(m.background(K.box, RoundedCornerShape(16)).padding({ horizontal: 14, vertical: 10 }), ...kids);
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const line = (width = 2, dash, cap = StrokeCap.Round) => ({ style: Stroke({ width, cap, ...(dash ? { pathEffect: PathEffect.dashPathEffect(dash) } : {}) }) });
const SKY_GLYPHS = { low: "M5 17.4C3.3 17.4 2 16.1 2 14.4C2 12.9 3.1 11.6 4.6 11.4C5.3 9.6 7 8.4 9 8.4C11.4 8.4 13.3 10.1 13.7 12.4C14.9 12.7 15.8 13.7 15.8 14.9C15.8 16.3 14.7 17.4 13.3 17.4Z", mid: "M5.6 15.6C3.7 15.6 2.2 14.1 2.2 12.2C2.2 10.5 3.5 9 5.2 8.8C6 6.4 7.9 4.6 10.2 4.6C12.9 4.6 15.1 6.8 15.5 9.6C16.9 9.9 17.8 11.2 17.8 12.6C17.8 14.3 16.6 15.6 15 15.6Z", high: "M5.6 12.4C3.7 12.4 2.2 10.9 2.2 9C2.2 7.3 3.5 5.8 5.2 5.6C6 3.6 7.9 2.2 10.2 2.2C12.9 2.2 15.1 4.2 15.5 6.8C16.9 7.1 17.8 8.2 17.8 9.6C17.8 11.2 16.6 12.4 15 12.4Z",
  sun: "M9.4 6.8C9.9 5.2 11.4 4.2 13 4.2C15.1 4.2 16.8 5.9 16.8 8C16.8 9.1 16.3 10.1 15.6 10.8C15.3 10.7 15.1 10.6 14.9 10.6C14 8.4 11.9 6.9 9.4 6.8Z", rays: "M13 1L13 2.2M17.9 3.1L17.1 3.9M20 8L18.8 8M8.1 3.1L8.9 3.9", moon: "M10.4 6.9C10.5 4.6 11.9 2.7 13.9 2C13.5 4.9 15.6 7.6 18.6 7.7C18.1 9.3 16.9 10.5 15.4 11C15.2 10.9 15.1 10.8 14.9 10.7C14.1 8.7 12.4 7.3 10.4 6.9Z",
  rain: "M6.4 14.6L5.4 17.8M10.4 14.6L9.4 17.8M14.4 14.6L13.4 17.8", drizzle: "M6 14.8L5.7 15.8M10 16.6L9.7 17.6M14 14.8L13.7 15.8", snow: "M6 15.2L6 15.3M10 15.2L10 15.3M14 15.2L14 15.3M8 17.8L8 17.9M12 17.8L12 17.9", fog: "M4 14.9L14 14.9M6 17.6L16 17.6", storm: "M10.8 13.2L7.6 16.6L9.8 16.6L9 19.4L12.6 15.6L10.2 15.6Z" };
const skyGlyph = (kind, s, color, night, says) => kind === "clear" ? Icon(night ? "moonFilled" : "sunFilled", M.size(s), { tint: color, contentDescription: says }) : Canvas(M.size(s).semantics({ contentDescription: says }), { viewport: [20, 20] }, d => {
  const fill = k => d.drawPath({ path: Path(SKY_GLYPHS[k]), color }), rule = (k, w = 13) => d.drawPath({ path: Path(SKY_GLYPHS[k]), color, ...line(s / w) });
  if (kind === "partly") { fill("low"); fill(night ? "moon" : "sun"); if (!night) rule("rays", 16); } else if (kind === "cloud") fill("mid"); else { fill("high"); if (kind === "storm") fill(kind); else rule(kind, kind === "snow" ? 11 : 13); } });

// WMO の天気コード
const white = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
const word = c => (c === 0 ? "快晴" : c === 1 ? "晴れ" : c === 2 ? "薄曇り" : c === 3 ? "くもり" : c <= 48 ? "霧" : [56, 57, 66, 67].includes(c) ? "凍る雨" : c <= 57 ? "霧雨" : c <= 67 ? "雨" : c <= 77 ? "雪" : c <= 82 ? "にわか雨" : c <= 86 ? "にわか雪" : "雷雨");
const skyOf = (K, c, day, lit) => skyGlyph(c <= 1 ? "clear" : c === 2 ? "partly" : c === 3 ? "cloud" : c <= 48 ? "fog" : c <= 57 ? "drizzle" : white(c) ? "snow" : c >= 95 ? "storm" : "rain", 20, lit ? K.accent : K.soft, !day, word(c));
const isF = ctx => (ctx.state.unit ?? ctx.units.temperature) === "fahrenheit";
const hourOf = ms => new Date(ms + 9 * HOUR).getUTCHours(), dayStart = ms => Math.floor((ms + 9 * HOUR) / (24 * HOUR)) * 24 * HOUR - 9 * HOUR;   // 日本時間

async function fromOpenMeteo(now) {
  const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + PLACE.lat + "&longitude=" + PLACE.lon
    + "&current=temperature_2m,weather_code&hourly=temperature_2m,weather_code,is_day,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&forecast_days=7&timezone=Asia%2FTokyo&timeformat=unixtime");
  if (!r.ok) throw new Error("HTTP " + r.status);
  const d = await r.json(), h = d.hourly, y = d.daily;
  return { got: now, temp: d.current.temperature_2m, code: d.current.weather_code,
    hours: h.time.map((t, i) => ({ at: t * 1000, temp: h.temperature_2m[i], code: h.weather_code[i], day: h.is_day[i] === 1, rain: h.precipitation_probability[i + 1] ?? null })).filter(x => x.at > now - HOUR).slice(0, 48),   // 降水確率は「直前 1 時間」の値なので 1 つ先を読む
    days: y.time.map((t, i) => ({ at: t * 1000, hi: y.temperature_2m_max[i], lo: y.temperature_2m_min[i], code: y.weather_code[i], rain: y.precipitation_probability_max[i] })) };
}
// 予備: ノルウェー気象局。降水確率は無い。
const codeOf = s => (/thunder/.test(s) ? 95 : /snow/.test(s) ? (/showers/.test(s) ? 85 : 73) : /sleet/.test(s) ? 67 : /rain/.test(s) ? (/showers/.test(s) ? 80 : 63) : /fog/.test(s) ? 45 : /partly/.test(s) ? 2 : /fair/.test(s) ? 1 : /clear/.test(s) ? 0 : 3);
async function fromMetNo(now) {
  const r = await fetch("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=" + PLACE.lat + "&lon=" + PLACE.lon);
  if (!r.ok) throw new Error("HTTP " + r.status);
  const all = (await r.json()).properties.timeseries.map(t => { const at = Date.parse(t.time), n = hourOf(at); return { at, temp: t.data.instant.details.air_temperature, code: codeOf((t.data.next_1_hours ?? t.data.next_6_hours)?.summary.symbol_code ?? ""), day: n >= 6 && n < 18, rain: null }; });
  const days = [...new Set(all.map(x => dayStart(x.at)))].slice(0, 7).map(at => { const own = all.filter(x => dayStart(x.at) === at), t = own.map(x => x.temp); return { at, hi: Math.max(...t), lo: Math.min(...t), code: (own.find(x => hourOf(x.at) >= 12) ?? own[0]).code, rain: null }; });
  return { got: now, temp: all[0].temp, code: all[0].code, hours: all.filter(x => x.at > now - HOUR).slice(0, 48), days };
}

widget = {
  initialState: { w: null, unit: "celsius" },
  refreshMinutes: 30,
  leftOut: { small: ["refresh"] },
  actions: { async refresh(ctx) { await widget.load(ctx); }, unit(ctx) { ctx.state.unit = isF(ctx) ? "celsius" : "fahrenheit"; } },
  async load(ctx) { try { ctx.state.w = await fromOpenMeteo(ctx.now); } catch (e) { ctx.state.w = await fromMetNo(ctx.now); } },
  timeline(ctx) { const next = Math.ceil((ctx.now + 1000) / HOUR) * HOUR; return Array.from({ length: 6 }, (_, i) => ({ at: next + i * HOUR, state: {} })); },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.size, w = ctx.state.w, E = edge(ctx), fs = ctx.fontScale, F = isF(ctx), small = f === "small";
    const deg = c => (c == null ? "–" : Math.round(F ? c * 1.8 + 32 : c) + "°"), pct = n => (n == null ? "–" : n + "%");
    const at = w ? w.hours.filter(h => h.at <= ctx.now).pop() : null, fresh = at && ctx.now - at.at < HOUR && ctx.now - w.got > HOUR / 2;
    const code = fresh ? at.code : w ? w.code : 2, temp = fresh ? at.temp : w ? w.temp : 0, day = at ? at.day : hourOf(ctx.now) >= 6 && hourOf(ctx.now) < 18;
    // 今の空と同じ天気のミニチュアの町
    const scene = code <= 1 ? "clear" : code === 2 ? "partly" : white(code) ? "snow" : code >= 51 ? "rain" : "cloudy", K = day ? LOOKS[scene] : NIGHT;
    const photo = (high, m = M) => Image(PHOTOS + scene + (day ? "-day" : "-night") + ".jpg", m.size(high * RATIO, high), { contentScale: ContentScale.Fit, contentDescription: word(code) + "のミニチュアの町" });
    const squat = f === "wide" && H >= 150 && H < 190, gap = squat ? 0 : 43;   // 更新ボタンは写真に重ねない
    const key = !small ? IconButton(M.align(squat ? Alignment.BottomEnd : Alignment.TopEnd).padding({ top: Math.max(8, E - 12), bottom: 8, end: Math.max(8, E - 12) }).size(44), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { bold: true, tint: K.accent, contentDescription: "更新" })) : null;
    const text = (t, size = 15, m = M) => say(t, size, Normal, K.soft, m);
    const old = w ? Math.floor((ctx.now - w.got) / HOUR) : 0, sky = old >= 1 ? old + "時間前" : word(code);
    const root = (...kids) => MaterialTheme({ colorScheme: { primary: K.accent, onPrimary: K.onAccent } }, Surface({ color: K.ground, contentColor: K.ink }, Box(M.fillMaxSize(), kids, key)));
    const tiny = W < 160, thin = f === "tall" && tiny, flat = f === "wide" && H < 150, z = tiny || flat ? 13 : 15, top = thin && w ? [text(PLACE.name, z), text(sky, z, M.padding({ top: 2 }))] : text(PLACE.name + (w ? " · " + sky : "の天気"), z);
    const beside = f === "wide" || f === "large", put = Alignment.BottomEnd;
    if (!w) return root(photo(beside ? Math.min(squat ? H - 16 : H - 54, (W - 136 - (squat ? 44 : 0)) / RATIO) : Math.min(W / RATIO, H - 84), M.align(put)), Column(M.padding({ start: 16, top: 16, end: f === "tall" ? 52 : 16 }), top, say(ctx.loadError ? "取得できません" : "取得中", tiny ? 15 : 17, Bold, K.ink, M.padding({ top: 4 }), { maxLines: 2 })));

    const today = w.days.filter(d => d.at <= ctx.now).pop() ?? w.days[0], next = w.hours.filter(h => h.at > ctx.now);
    const left = w.hours.filter(h => h.at > ctx.now - HOUR && dayStart(h.at) === dayStart(ctx.now) && h.rain != null).map(h => h.rain), rain = "降水 " + pct(left.length ? Math.max(...left) : today.rain);
    const hilo = "最高" + deg(today.hi) + " 最低" + deg(today.lo), short = deg(today.hi) + " / " + deg(today.lo);
    const unit = (m, value) => Row(m.heightIn({ min: 32 }).clickable(action("unit")).semantics({ contentDescription: F ? "摂氏で表示" : "華氏で表示" }), { verticalAlignment: middle }, value);
    const now = deg(temp) + (F ? "F" : "C");
    const strip = (n, icons) => Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween }, next.slice(0, Math.min(n, Math.floor((W - 32) / (44 * fs)))).map((h, i) => Column({ horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(4) },
      say(hourOf(h.at) + "時", 13, Normal, i ? K.soft : K.accent), icons ? skyOf(K, h.code, h.day, !i) : null, say(deg(h.temp), 15, SemiBold, i ? K.ink : K.accent, M, TNUM), H < 190 ? null : say(pct(h.rain), 13, Normal, i ? K.soft : K.accent, M, TNUM))));
    const lines = (two, m = 34) => [top, unit(M, hero(K, now, beside ? 104 : W - 32, M, flat ? 28 : m)), two ? [text(short, 13), text(rain, 13, M.padding({ top: 2 }))] : text(short + " · " + rain, 13)];
    // 小: 言葉の下に町
    if (small) { const two = W < 170, room = H - 20 - fs * (two ? 92 : 78); return root(photo(Math.min(W / RATIO, room), M.align(put)), Column(M.padding(16), lines(two))); }
    // 横長と大: 言葉の横に町
    const hours = f === "wide" ? H >= 190 : H >= 400, band = 60 * fs + (H >= 480 ? 24 : 0), side = f === "large" && W >= 500 && H < 400;
    const high = Math.min(f === "wide" ? H - (hours ? band + 20 : 6) : H * (H < 400 ? 0.4 : 0.37), (W - (flat ? 160 : 126) - gap) / RATIO), head = Math.max(high, 26 + fs * 100);
    if (f === "wide") return root(photo(high, M.align(Alignment.TopEnd).padding({ end: gap })), Column(M.fillMaxSize().padding(16), flat ? [Spacer(M.weight(1)), lines(false), Spacer(M.weight(1))] : lines(true, hours ? 48 : 34), hours ? [Spacer(M.weight(1)), strip(6, H >= 230)] : null));
    const pitch = H < 400 ? 30 : 34;
    const list = (all, room, row) => { const k = Math.min(all.length, fits(room, pitch, ctx));
      return well(K, M.fillMaxWidth().weight(1), LazyColumn(M.weight(1), items(all, { key: x => x.at }, x => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(W < 200 ? 6 : 8) }, row(x, x === all[0], f === "tall" && W < 200 ? 13 : 15))))); };
    const num = (t, width, lit, strong, z = 15) => say(t, z, strong ? SemiBold : Normal, lit ? K.accent : strong ? K.ink : K.soft, M.width(width * fs), { textAlign: TextAlign.End, ...TNUM });
    if (f === "tall") { const tall = Math.min((W - 8) / RATIO, H * 0.33), used = 22 + fs * (thin ? 109 : 92); return root(Column(M.fillMaxSize(), Column(M.padding({ start: 16, top: 16, end: 16, bottom: 6 }), lines(true)), photo(tall, M.align(Alignment.End)), Column(M.weight(1).padding({ horizontal: 12, bottom: 12, top: 4 }), list(next.slice(0, 24), H - used - tall - 36, (h, lit, z) => [
      say(hourOf(h.at) + "時", z, lit ? SemiBold : Normal, lit ? K.accent : K.ink, M.weight(1)), W < 200 ? null : skyOf(K, h.code, h.day, lit), W < 170 * fs ? null : num(pct(h.rain), 34, lit, false, z), say(deg(h.temp), z, SemiBold, lit ? K.accent : K.ink, M, TNUM)])))); }
    // 週間: 1 週間の気温の幅の中で、その日の最低から最高まで
    const days = w.days.filter(d => d.at >= today.at), low = Math.min(...days.map(d => d.lo)), span = Math.max(1, Math.max(...days.map(d => d.hi)) - low);
    const week = room => list(days, room, (d, lit) => [
      say(lit ? "今日" : new Intl.DateTimeFormat("ja-JP", { weekday: "short", timeZone: ZONE }).format(new Date(d.at + 12 * HOUR)), 15, lit ? SemiBold : Normal, lit ? K.accent : K.ink, W < 300 ? M.weight(1) : M.width(34 * fs)),
      W < 340 ? null : skyOf(K, d.code, true, lit), W < 230 * fs ? null : num(pct(d.rain), 40, lit, false), num(deg(d.lo), 34, false, false),
      W < 300 ? null : Row(M.weight(1).height(8).background(K.track, CircleShape), Spacer(M.weight(d.lo - low + 0.01)), Box(M.weight(Math.max(0.5, d.hi - d.lo)).fillMaxHeight().background(lit ? K.accent : K.soft, CircleShape)), Spacer(M.weight(low + span - d.hi + 0.01))),
      num(deg(d.hi), 34, lit, true)]);
    if (side) return root(Row(M.fillMaxSize().padding(16), { horizontalArrangement: Arrangement.spacedBy(16) }, Column(M.weight(1).fillMaxHeight(), lines(true), Spacer(M.weight(1)), photo(Math.min(H - 32 - fs * 100, (W / 2 - 30) / RATIO), M.align(Alignment.End))), Column(M.weight(1).fillMaxHeight(), text("7日間の予報"), Spacer(M.height(10)), week(H - 82))));
    return root(photo(high, M.align(Alignment.TopEnd).padding({ end: gap })), Column(M.fillMaxSize().padding(16), Column(M.height(head - 12), lines(true, 48)), hours ? [strip(6, H >= 480), Spacer(M.height(10))] : null, week(H - head - 40 - (hours ? band + 10 : 0))));
  },
};
