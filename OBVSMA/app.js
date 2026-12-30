const $ = (id) => document.getElementById(id);
const state = {
	data: [],
	period: 20
};

function demoData() {
	const rows = [];
	let price = 180,
	obv = 0;
	for (let i = 0; i < 126; i++) {
		const date = new Date(Date.now() - (125 - i) * 86400000);
		if ([0, 6].includes(date.getDay()))
			continue;
		const open = price;
		price += (Math.random() - .45) * 4;
		const close = price;
		const high = Math.max(open, close) + Math.random() * 2;
		const low = Math.min(open, close) - Math.random() * 2;
		const volume = 35e6 + Math.random() * 28e6;
		obv += close > open ? volume : close < open ? -volume : 0;
		rows.push({
			date,
			open,
			high,
			low,
			close,
			volume
		});
	}
	return rows;
}
function calculate(rows, period) {
	let obv = 0;
	const obvValues = rows.map((row, i) => {
		if (i) obv += row.close > rows[i - 1].close ? row.volume : row.close < rows[i - 1].close ? -row.volume : 0;
		return obv;
	});
	return rows.map((row, i) => {
		const start = Math.max(0, i - period + 1);
		const window = obvValues.slice(start, i + 1);
		return { ...row, obv: obvValues[i], sma: window.reduce((sum, value) => sum + value, 0) / window.length };
	});
}
function aggregate(rows, hours) { if (hours === 1) return rows; const bucketMs = hours * 3600000, grouped = []; rows.forEach(row => { const bucket = Math.floor(row.date.getTime() / bucketMs) * bucketMs; let item = grouped.at(-1); if (!item || item.bucket !== bucket) grouped.push(item = { bucket, date: new Date(bucket), open: row.open, high: row.high, low: row.low, close: row.close, volume: row.volume }); else { item.high = Math.max(item.high, row.high); item.low = Math.min(item.low, row.low); item.close = row.close; item.volume += row.volume; } }); return grouped; }
async function fetchData(ticker, timeframe) {
	const end = Math.floor(Date.now() / 1000),
	start = end - (timeframe === '1d' ? 180 : 30) * 86400;
	const interval = timeframe === '1d' ? '1d' : timeframe === '30m' ? '30m' : '1h';
	const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${start}&period2=${end}&interval=${interval}&events=history`;
	const res = await fetch(url);
	if (!res.ok)
		throw Error('Market data unavailable');
	const json = await res.json();
	const q = json.chart.result?.[0];
	if (!q)
		throw Error('Ticker not found');
	const {
		timestamp,
		indicators
	} = q;
	const quote = indicators.quote[0];
	const rows = timestamp.map((t, i) => ({
			date: new Date(t * 1000),
			open: quote.open[i],
			high: quote.high[i],
			low: quote.low[i],
			close: quote.close[i],
			volume: quote.volume[i]
		})).filter(r => r.close != null && r.volume != null);
	return timeframe === '1d' ? rows : aggregate(rows, timeframe === '30m' ? 0.5 : Number(timeframe.replace('h', '')));
}
function draw(canvas, data, lines, isPrice) {
	const dpr = devicePixelRatio || 1,
	w = canvas.clientWidth,
	h = canvas.clientHeight;
	canvas.width = w * dpr;
	canvas.height = h * dpr;
	const c = canvas.getContext('2d');
	c.scale(dpr, dpr);
	const pad = {
		l: 8,
		r: 64,
		t: 18,
		b: 24
	};
	const vals = lines.flatMap(x => data.map(d => d[x])).filter(Number.isFinite);
	let min = Math.min(...vals),
	max = Math.max(...vals);
	const spread = max - min || 1;
	min -= spread * .08;
	max += spread * .08;
	const x = i => pad.l + i * (w - pad.l - pad.r) / (data.length - 1);
	const y = v => pad.t + (max - v) * (h - pad.t - pad.b) / (max - min);
	c.strokeStyle = '#25303b';
	c.lineWidth = 1;
	for (let n = 0; n < 5; n++) {
		const yy = pad.t + n * (h - pad.t - pad.b) / 4;
		c.beginPath();
		c.moveTo(pad.l, yy);
		c.lineTo(w - pad.r, yy);
		c.stroke();
		c.fillStyle = '#758291';
		c.font = '10px DM Mono';
		c.fillText(isPrice ? (max - n * (max - min) / 4).toFixed(2) : formatVol(max - n * (max - min) / 4), w - pad.r + 8, yy + 3);
	}
	lines.forEach((key, idx) => {
		c.strokeStyle = idx ? '#76a9ff' : '#5eead4';
		c.lineWidth = idx ? 1.5 : 2;
		c.beginPath();
		data.forEach((d, i) => {
			const yy = y(d[key]);
			i ? c.lineTo(x(i), yy) : c.moveTo(x(i), yy)
		});
		c.stroke();
	});
	c.fillStyle = '#758291';
	c.font = '10px DM Mono';
	[0, .25, .5, .75, 1].forEach(p => c.fillText(data[Math.floor((data.length - 1) * p)].date.toLocaleDateString(undefined, {
				month: 'short',
				day: 'numeric'
			}), x(Math.floor((data.length - 1) * p)) - 14, h - 7));
}
const formatVol = v => Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.round(v).toLocaleString();
function render() {
	const d = state.data;
	draw($('priceChart'), d, ['close'], true);
	draw($('obvChart'), d, ['obv', 'sma'], false);
	const last = d.at(-1),
	prev = d.at(-2),
	change = (last.close - prev.close) / prev.close * 100;
	$('symbol').textContent = $('ticker').value.toUpperCase();
	$('close').textContent = last.close.toFixed(2);
	$('change').textContent = `${change>=0?'+':''}${change.toFixed(2)}%`;
	$('change').className = change >= 0 ? 'positive' : 'negative';
	const trend = last.obv > last.sma ? 'Above SMA' : 'Below SMA';
	$('trend').textContent = trend;
	$('trend').className = last.obv > last.sma ? 'positive' : 'negative';
}
async function load() {
	const ticker = $('ticker').value.trim().toUpperCase();
	const timeframe = $('timeframe').value;
	state.period = Number($('period').value) || 20;
	$('periodLabel').textContent = state.period;
	$('range').textContent = `${$('timeframe').selectedOptions[0].text} · recent data`;
	$('status').textContent = 'Loading…';
	try {
		state.data = calculate(await fetchData(ticker, timeframe), state.period);
		$('status').textContent = 'Yahoo Finance · Daily';
	} catch (e) {
		state.data = calculate(demoData(), state.period);
		$('status').textContent = 'Demo data · API unavailable';
	}
	render();
}
$('controls').addEventListener('submit', e => {
	e.preventDefault();
	load();
});
window.addEventListener('resize', () => state.data.length && render());
load();
